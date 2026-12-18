import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { rmSync } from 'node:fs';
import {
  fitRidgeRegression,
  runAdvancedRollingBacktest,
  parseGdeltZimbabweDailyCsv,
  buildGdeltUnrestForecastTarget,
  buildEpuMonthlyForecastTarget,
  buildZwgMacroForecastTargets,
  alignExogenousAnnualFeatures,
} from '../src/lib/predictive-engine.js';
import {
  loadForecastCalibrationLedger,
  recordProspectiveForecasts,
  reconcileForecastLedger,
  summarizeCalibrationLedger,
  saveForecastCalibrationLedger,
} from '../src/lib/forecast-calibration.js';
import {
  buildDailyPanelSnapshot,
  upsertDailyPanelSnapshot,
  loadDailyPanelArchive,
  summarizeDailyPanelArchive,
  buildUnboundedDailyForecastSeries,
} from '../src/lib/panel-archiver.js';

test('fitRidgeRegression fits linear exogenous relationship accurately without overfitting', () => {
  const X = [];
  const y = [];
  for (let i = 0; i < 40; i++) {
    const x1 = i * 0.5;
    const x2 = Math.sin(i * 0.4) * 3;
    X.push([x1, x2]);
    y.push(4 + 2 * x1 - 1.5 * x2);
  }
  const model = fitRidgeRegression(X, y, 0.01);
  assert.ok(model);
  const pred = model.predict([10, 0]);
  assert.ok(Math.abs(pred - 24) < 0.25, `Expected ~24, got ${pred}`);
});

test('runAdvancedRollingBacktest selects multivariate arx_ridge over persistence when exogenous predictor drives target', () => {
  const values = [];
  const featureRows = [];
  let prev = 5;
  for (let t = 0; t < 50; t++) {
    const exogSignal = Math.sin(t * 0.7) * 8 + Math.cos(t * 0.3) * 4;
    featureRows.push([exogSignal]);
    values.push(prev);
    prev = 2 + 0.25 * prev + 0.9 * exogSignal;
  }
  const bt = runAdvancedRollingBacktest({
    values,
    featureRows,
    methods: ['last_value', 'mean_5', 'damped_holt', 'ar1_ridge', 'arx_ridge'],
    horizon: 1,
    minTrain: 15,
    holdoutCount: 10,
    eventThreshold: 6,
  });
  assert.equal(bt.status, 'skill_over_naive');
  assert.equal(bt.beatsNaive, true);
  assert.ok(bt.holdoutMAE < bt.naiveHoldoutMAE);
  assert.ok(bt.skillVsNaive > 0.3);
  assert.ok(Number.isFinite(bt.empiricalCoverage80));
  assert.ok(Number.isFinite(bt.walkforwardBrierScore));
});

test('parseGdeltZimbabweDailyCsv extracts CAMEO 14 protests, CAMEO 17-19 coercion, and Goldstein intensity', () => {
  const makeRow = (a1, a2, root, goldstein, mentions, tone, geo) => {
    const cols = new Array(58).fill('');
    cols[7] = a1;
    cols[17] = a2;
    cols[28] = root;
    cols[30] = String(goldstein);
    cols[31] = String(mentions);
    cols[34] = String(tone);
    cols[51] = geo;
    return cols.join('\t');
  };
  const csv = [
    makeRow('ZWE', 'GOV', '14', -6.5, 12, -4.2, 'ZI'),
    makeRow('POL', 'ZWE', '17', -7.0, 8, -5.0, 'ZI'),
    makeRow('ZWE', 'OPP', '04', 2.0, 5, 1.5, 'ZI'),
    makeRow('USA', 'GBR', '14', -5.0, 20, -3.0, 'US'),
  ].join('\n');

  const parsed = parseGdeltZimbabweDailyCsv(csv, '2026-12-10');
  assert.equal(parsed.total_events, 3);
  assert.equal(parsed.protest_events, 1);
  assert.equal(parsed.coercion_events, 1);
  assert.equal(parsed.unrest_composite, 2);
  assert.equal(parsed.total_mentions, 25);
  assert.ok(Math.abs(parsed.avg_goldstein - (-3.833)) < 0.01);
});

test('buildGdeltUnrestForecastTarget evaluates 30-day GDELT archive with spike probability and Brier score', () => {
  const series = [];
  for (let i = 0; i < 30; i++) {
    const d = new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10);
    const protest = (i % 5 === 0) ? 4 : 1;
    const coercion = 12 + (i % 4) * 3;
    series.push({
      date: d,
      total_events: 100 + i,
      protest_events: protest,
      coercion_events: coercion,
      unrest_composite: protest + coercion,
      avg_goldstein: -2.5,
    });
  }
  const target = buildGdeltUnrestForecastTarget(series);
  assert.equal(target.id, 'gdelt_unrest');
  assert.equal(target.observedDays, 30);
  assert.ok(target.forecast && Number.isFinite(target.forecast.value));
  assert.ok(Array.isArray(target.forecast.interval80));
  assert.ok(Number.isFinite(target.spikeProbability));
  assert.ok(Number.isFinite(target.backtest.walkforwardBrierScore));
});

test('alignExogenousAnnualFeatures strictly forward-fills without future leakage', () => {
  const years = [2020, 2021, 2022, 2023];
  const m = new Map([[2021, 10.5], [2023, 14.0]]);
  const aligned = alignExogenousAnnualFeatures(years, { debt: m });
  assert.deepEqual(aligned.rows, [[0], [10.5], [10.5], [14.0]]);
});

test('Forecast Calibration Ledger logs prospective forecasts and reconciles realized MAE & Markov Brier score', () => {
  const tmpFile = path.join(os.tmpdir(), `kuvhura_cal_test_${Date.now()}.json`);
  try {
    const ledger0 = loadForecastCalibrationLedger({ repoPath: tmpFile });
    const report = {
      targets: [
        {
          id: 'gdelt_unrest',
          label: 'GDELT Unrest',
          unit: 'events/day',
          status: 'validated_candidate',
          latestObserved: { period: '2026-12-09', value: 20 },
          spikeThreshold: 25,
          spikeProbability: 0.7,
          forecast: { period: '2026-12-10', value: 26, method: 'arx_ridge', interval80: [20, 32] },
        },
      ],
    };
    const rec = recordProspectiveForecasts(ledger0, {
      forecastReport: report,
      latestTimelineEntry: { date: '2026-12-09', phi: 45, markov_crisis_prob: 20 },
      nowIso: '2026-12-09T12:00:00Z',
    });
    assert.equal(rec.added, 2);

    const recon = reconcileForecastLedger(rec.ledger, {
      gdelt_unrest: new Map([['2026-12-10', 28]]),
      phi: new Map([['2026-12-10', 60]]),
    });
    assert.equal(recon.resolvedNow, 2);
    saveForecastCalibrationLedger(recon.ledger, { repoPath: tmpFile });

    const reloaded = loadForecastCalibrationLedger({ repoPath: tmpFile });
    const summary = summarizeCalibrationLedger(reloaded, report);
    assert.equal(summary.prospective_summary.resolved, 2);
    const gdeltBucket = summary.prospective_by_target.find(b => b.target_id === 'gdelt_unrest');
    assert.equal(gdeltBucket.prospective_mae, 2);
    assert.equal(gdeltBucket.prospective_interval80_coverage, 1);
    const markovBucket = summary.prospective_by_target.find(b => b.target_id === 'markov_crisis_prob');
    assert.equal(markovBucket.prospective_brier_score, 0.04);
  } finally {
    rmSync(tmpFile, { force: true });
  }
});

test('Daily Panel Archiver persists multi-domain snapshots and computes causal panel readiness', () => {
  const tmpFile = path.join(os.tmpdir(), `kuvhura_panel_test_${Date.now()}.json`);
  try {
    const snap = buildDailyPanelSnapshot({
      date: '2026-12-11',
      timelineEntry: { phi: 62.76, fsi: 31.38, markov_crisis_prob: 24.53, social_volume: 1005 },
      epuPayload: { latest: { index: 112.5, total_articles: 45 } },
      policyAdminData: { ministries: Array.from({ length: 12 }, (_, i) => ({ ministry: `M${i}`, value: 50 + i })) },
      provincialData: Array.from({ length: 10 }, (_, i) => ({ province: `P${i}`, iefr: 1.5, fews_ipc_phase: 2 })),
      durability: { basePhi: 80, deltaDamp: 0.8, coerciveIntensity: 1, adjustedPhi: 64 },
    });
    const res = upsertDailyPanelSnapshot(snap, { repoPath: tmpFile });
    assert.equal(res.saved, true);
    const loaded = loadDailyPanelArchive({ repoPath: tmpFile });
    assert.equal(loaded.length, 1);
    assert.deepEqual(loaded[0].regime_durability, { basePhi: 80, deltaDamp: 0.8, coerciveIntensity: 1, adjustedPhi: 64 });
    const sum = summarizeDailyPanelArchive(loaded);
    assert.equal(sum.total_archived_days, 1);
    assert.equal(sum.ministry_panel_days, 1);
    assert.equal(sum.province_panel_days, 1);
    assert.equal(sum.ministry_causal_panel_ready, false);
  } finally {
    rmSync(tmpFile, { force: true });
  }
});

test('winsor_log_ar1 with log_mae selection resists extreme hyperinflation regime shock and beats persistence on unmodified holdout', () => {
  // Mean-reverting inflation process punctuated by a 2008-style hyperinflation regime break
  const values = [
    18, 42, 24, 31, 19, 36, 22, 48, 25, 52, 30, 88, 35, 110, 42, 160,
    24411, 231150888, 6.2, 18.0, 4.5, 22.0, 5.1, 26.0, 4.8, 30.0,
    12, 180, 35, 240, 48, 210, 52, 195, 45, 160
  ];
  const bt = runAdvancedRollingBacktest({
    values,
    methods: ['last_value', 'mean_5', 'damped_holt', 'ar1_ridge', 'huber_ewma', 'winsor_log_ar1'],
    horizon: 1,
    minTrain: 15,
    holdoutCount: 10,
    selectionMetric: 'log_mae',
  });
  assert.equal(bt.selectionMetric, 'log_mae');
  assert.ok(['winsor_log_ar1', 'huber_ewma'].includes(bt.selectedMethod));
  assert.equal(bt.beatsNaive, true);
  assert.ok(bt.holdoutMAE < bt.naiveHoldoutMAE);
  assert.ok(bt.candidateComparison.winsor_log_ar1.holdoutMAE < bt.naiveHoldoutMAE);
  assert.ok(bt.holdoutLogMAE < bt.naiveHoldoutLogMAE);
});

test('buildGdeltUnrestForecastTarget learns weekday/weekend seasonality via log_arx_ridge over 90+ days', () => {
  const series = [];
  for (let i = 0; i < 95; i++) {
    const dt = new Date(Date.UTC(2026, 7, 1 + i));
    const dow = dt.getUTCDay();
    const isWeekend = dow === 0 || dow === 6;
    const unrest = isWeekend ? 14 + (i % 3) : 44 + (i % 5);
    series.push({
      date: dt.toISOString().slice(0, 10),
      total_events: isWeekend ? 80 : 210,
      protest_events: Math.floor(unrest * 0.25),
      coercion_events: Math.ceil(unrest * 0.75),
      unrest_composite: unrest,
      avg_goldstein: isWeekend ? -1.5 : -3.8,
    });
  }
  const target = buildGdeltUnrestForecastTarget(series);
  assert.equal(target.id, 'gdelt_unrest');
  assert.equal(target.status, 'validated_candidate');
  assert.equal(target.backtest.beatsNaive, true);
  assert.ok(target.exogenousPredictors.includes('next_day_weekend'));
  assert.ok(target.backtest.holdoutForecasts >= 30);
});

test('buildEpuMonthlyForecastTarget validates monthly BBD-inspired EPU series and rolls Dec -> Jan cleanly', () => {
  const series = [];
  let yr = 2021;
  let mo = 3;
  for (let i = 0; i < 70; i++) {
    const val = 100 + 35 * Math.sin(i * 0.9) + ((i % 2 === 0) ? 18 : -18);
    series.push({
      period: `${yr}-${String(mo).padStart(2, '0')}`,
      epu_value: +Math.max(10, val).toFixed(2),
      total_articles: 400 + i * 3,
    });
    mo++;
    if (mo > 12) {
      mo = 1;
      yr++;
    }
  }
  const target = buildEpuMonthlyForecastTarget({ series });
  assert.equal(target.id, 'epu');
  assert.equal(target.observedMonths, 70);
  assert.equal(target.observedThrough, '2026-12');
  assert.equal(target.forecast.period, '2027-01');
  assert.equal(target.status, 'validated_candidate');
  assert.equal(target.backtest.beatsNaive, true);
  assert.ok(Number.isFinite(target.elevatedProbability));
  assert.ok(Number.isFinite(target.backtest.walkforwardBrierScore));
});

test('buildZwgMacroForecastTargets produces walk-forward ARX forecasts for ZWG/USD and ZWG MoM % with conformal intervals and handles short history gracefully', () => {
  // 1. Short history returns honest collecting_history status
  const [shortUsd, shortMom] = buildZwgMacroForecastTargets({
    epuMacroPanel: {
      monthly: [
        { period: '2026-10', is_measured: true, epu_indices: { overall: 100 }, macro: { zwg_per_usd: 26.2, zwg_mom_pct: 0.4 } },
        { period: '2026-11', is_measured: true, epu_indices: { overall: 110 }, macro: { zwg_per_usd: 26.5, zwg_mom_pct: 1.1 } },
      ]
    }
  });
  assert.equal(shortUsd.id, 'zwg_usd');
  assert.equal(shortUsd.status, 'collecting_history');
  assert.equal(shortMom.id, 'zwg_mom');
  assert.equal(shortMom.status, 'collecting_history');

  // 2. Full 30-month panel with lagged EPU + D1 signal driving ZWG MoM %
  const monthly = [];
  const d1Series = [];
  let yr = 2024;
  let mo = 7;
  let zwg = 14.0;
  let prevZwg = null;
  for (let i = 0; i < 30; i++) {
    const period = `${yr}-${String(mo).padStart(2, '0')}`;
    const polEpu = 90 + 35 * Math.sin(i * 0.8);
    const fxEpu = 95 + 25 * Math.cos(i * 0.6);
    const d1 = 3.0 + 1.5 * Math.sin(i * 0.5);
    const prevPol = i > 0 ? (90 + 35 * Math.sin((i - 1) * 0.8)) : polEpu;
    // Lagged relationship: higher prior-month political uncertainty -> higher ZWG MoM %
    const momPct = i === 0 ? null : +((prevPol - 90) * 0.04 + ((i % 2 === 0) ? 0.5 : -0.3)).toFixed(3);
    if (momPct !== null && prevZwg !== null) {
      zwg = +(prevZwg * (1 + momPct / 100)).toFixed(4);
    }
    prevZwg = zwg;
    monthly.push({
      period,
      is_measured: true,
      epu_indices: {
        overall: +(0.5 * polEpu + 0.5 * fxEpu).toFixed(2),
        political: +polEpu.toFixed(2),
        exchange_rate: +fxEpu.toFixed(2),
        monetary: 100 + (i % 5) * 4,
      },
      macro: {
        zwg_per_usd: zwg,
        zwg_mom_pct: momPct,
        gold_usd_oz: 2500 + i * 35,
        brent_usd_bbl: 78 + Math.sin(i * 0.4) * 5,
        zar_per_usd: 18.0 + Math.cos(i * 0.3) * 0.4,
      }
    });
    d1Series.push({ period, friction_rate_per_1000: +d1.toFixed(2), factional_rate_per_1000: +(d1 * 0.6).toFixed(2) });
    mo++;
    if (mo > 12) {
      mo = 1;
      yr++;
    }
  }

  const [usdTarget, momTarget] = buildZwgMacroForecastTargets({
    epuMacroPanel: { monthly },
    eliteReport: { monthlyEliteFriction: { series: d1Series } }
  });

  assert.equal(usdTarget.id, 'zwg_usd');
  assert.equal(usdTarget.observedMonths, 30);
  assert.equal(usdTarget.forecast.period, '2027-01');
  assert.equal(usdTarget.forecast.interval80.length, 2);
  assert.ok(usdTarget.forecast.interval80[0] >= 1);
  assert.ok(usdTarget.exogenousPredictors.includes('lagged_political_epu'));
  assert.ok(usdTarget.exogenousPredictors.includes('lagged_d1_elite_friction'));
  assert.ok(Number.isFinite(usdTarget.backtest.holdoutMAE));
  assert.ok(Number.isFinite(usdTarget.backtest.naiveHoldoutMAE));

  assert.equal(momTarget.id, 'zwg_mom');
  assert.equal(momTarget.observedMonths, 29);
  assert.equal(momTarget.forecast.period, '2027-01');
  assert.equal(momTarget.forecast.interval80.length, 2);
  assert.ok(Number.isFinite(momTarget.spikeProbability));
  assert.ok(Number.isFinite(momTarget.backtest.walkforwardBrierScore));
  assert.ok(Number.isFinite(momTarget.backtest.holdoutMAE));
});

test('buildUnboundedDailyForecastSeries preserves >30 days across panel archive, persisted snapshots, and live timeline while excluding synthetic seeds', () => {
  const panelArchiveRows = [];
  for (let i = 0; i < 45; i++) {
    const dt = new Date(Date.UTC(2026, 9, 1 + i)); // Oct 1 .. Nov 14 (45 days older than 30d window)
    panelArchiveRows.push({
      date: dt.toISOString().slice(0, 10),
      recorded_at: dt.toISOString(),
      systemic_risk: { phi: 50 + (i % 5), fsi: 34 + (i % 3), markov_crisis_prob: 25 },
      social_5_platforms: { total_posts: 800, platforms: { Bluesky: { count: 400, status: 'live' }, X: { count: 400, status: 'live' } } }
    });
  }
  const liveTimeline = [
    { date: '2026-11-15', phi: 48, fsi: 38, markov_crisis_prob: 30, data_mode: 'seed' }, // MUST be excluded
    { date: '2026-11-16', phi: 52.1, fsi: 35.2, markov_crisis_prob: 27, data_mode: 'live_reconstructed' },
    { date: '2026-11-17', phi: 53.0, fsi: 34.8, markov_crisis_prob: 26, social_volume: 900, active_feeds_count: 4, data_mode: 'live' }
  ];
  const persistedSnapshots = [
    { date: '2026-11-14', phi: 59.9, fsi: 31.1, markov_crisis_prob: 21, social_volume: 1000, active_feeds_count: 5, social_volume_per_feed: 200, data_mode: 'live' }
  ];

  const merged = buildUnboundedDailyForecastSeries({ panelArchiveRows, persistedSnapshots, liveTimeline });
  assert.equal(merged.length, 47); // 45 archive days + 2 empirical timeline days (seed day excluded)
  assert.equal(merged[0].date, '2026-10-01');
  assert.equal(merged[merged.length - 1].date, '2026-11-17');
  assert.equal(merged.some(r => r.date === '2026-11-15'), false);
  // Persisted live snapshot takes precedence over archive row on overlapping date 2026-11-14
  const overlap = merged.find(r => r.date === '2026-11-14');
  assert.equal(overlap.phi, 59.9);
  assert.equal(overlap.data_mode, 'live');
  assert.equal(overlap.social_volume_per_feed, 200);
});



