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
    });
    const res = upsertDailyPanelSnapshot(snap, { repoPath: tmpFile });
    assert.equal(res.saved, true);
    const loaded = loadDailyPanelArchive({ repoPath: tmpFile });
    assert.equal(loaded.length, 1);
    const sum = summarizeDailyPanelArchive(loaded);
    assert.equal(sum.total_archived_days, 1);
    assert.equal(sum.ministry_panel_days, 1);
    assert.equal(sum.province_panel_days, 1);
    assert.equal(sum.ministry_causal_panel_ready, false);
  } finally {
    rmSync(tmpFile, { force: true });
  }
});
