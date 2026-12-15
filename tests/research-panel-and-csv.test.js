import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  readEpuMacroPanel,
  formatEpuMacroPanelCsv,
  clearEpuMacroPanelCache,
  parseZimPriceCheckSnapshot,
  parseZimstatMonthlyCpi
} from '../src/lib/epu-macro-panel.js';
import {
  runBivariateOls,
  runLeadLagOls,
  studentTTwoTailedPValue
} from '../src/lib/epu-econometrics.js';
import {
  formatForecastsCsv,
  formatD1EliteFrictionCsv,
  formatMinistryStressCsv,
  formatProvincialStressCsv,
  escapeResearchCsvCell
} from '../src/lib/research-csv-exporter.js';

function createTempEpuDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kuvhura-macro-panel-'));
  const dbPath = path.join(dir, 'epu_articles.sqlite3');
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE articles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT,
      period TEXT,
      title TEXT,
      url TEXT,
      text TEXT,
      text_kind TEXT,
      is_epu INTEGER,
      captured_at TEXT
    );
  `);
  const insert = db.prepare(
    'INSERT INTO articles (source, period, title, url, text, text_kind, is_epu, captured_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const periods = ['2025-07', '2025-08', '2025-09', '2025-10', '2025-11'];
  const polCounts = [2, 6, 4, 8, 3];
  periods.forEach((p, idx) => {
    for (let i = 0; i < 25; i++) {
      const isPol = i < polCounts[idx];
      const text = isPol
        ? 'Zimbabwe economy faces election political tension cabinet reshuffle policy uncertainty and ZiG exchange rate volatility'
        : 'Zimbabwe sports weather community notice local school schedule';
      insert.run('The Herald', p, `Article ${i}`, `https://example.zw/${p}/${i}`, text, 'full', isPol ? 1 : 0, `${p}-15T10:00:00Z`);
    }
  });
  db.close();
  return { dir, dbPath };
}

test('readEpuMacroPanel joins real FX, commodities, live street rate & CPI, computes OLS lead-lag, and exports CSV', async () => {
  clearEpuMacroPanelCache();
  const { dir, dbPath } = createTempEpuDb();
  const cachePath = path.join(dir, 'macro_panel_cache.json');

  const fxByDate = {
    '2025-07-15': { usd: { zwg: 26.5, zar: 18.0 } },
    '2025-08-15': { usd: { zwg: 27.1, zar: 18.3 } },
    '2025-09-15': { usd: { zwg: 26.9, zar: 17.9 } },
    '2025-10-15': { usd: { zwg: 27.8, zar: 18.5 } },
    '2025-11-15': { usd: { zwg: 27.0, zar: 18.1 } }
  };

  const mockFetch = async (url) => {
    if (url.includes('finance.yahoo.com')) {
      let closes = [3300, 3400, 3450, 3550, 3500];
      if (url.includes('PL%3DF')) closes = [1010, 1040, 1080, 1120, 1095];
      if (url.includes('BZ%3DF')) closes = [72.5, 74.0, 71.2, 75.8, 73.1];
      return {
        ok: true,
        json: async () => ({
          chart: {
            result: [{
              timestamp: [
                Date.UTC(2025, 6, 1) / 1000,
                Date.UTC(2025, 7, 1) / 1000,
                Date.UTC(2025, 8, 1) / 1000,
                Date.UTC(2025, 9, 1) / 1000,
                Date.UTC(2025, 10, 1) / 1000
              ],
              indicators: { quote: [{ close: closes }] }
            }]
          }
        })
      };
    }
    if (url.includes('zimpricecheck.com')) {
      return {
        ok: true,
        text: async () => '<p>ZiG exchange rates on 15 November 2025: lowest informal-sector rate ZiG 30.00, highest informal-sector rate ZiG 34.00, official rate ZiG 27.00.</p>'
      };
    }
    if (url.includes('zimstat.co.zw')) {
      return {
        ok: true,
        text: async () => '<div>Inflation Rate (M-o-M) 0.5% Percent Inflation (ZiG) in November 2025</div>'
      };
    }
    const m = url.match(/@(\d{4}-\d{2}-\d{2})\//);
    if (m && fxByDate[m[1]]) {
      return { ok: true, json: async () => fxByDate[m[1]] };
    }
    return { ok: false, status: 404, json: async () => null, text: async () => '' };
  };

  try {
    const panel = await readEpuMacroPanel({
      dbPath,
      cachePath,
      epuCategory: 'political',
      outcomeId: 'zwg_per_usd',
      forceRefresh: true,
      fetchImpl: mockFetch,
      nowDate: new Date('2025-12-15T12:00:00Z')
    });

    assert.equal(panel.available, true);
    assert.equal(panel.measuredMonths, 5);
    assert.equal(panel.monthly[0].macro.zwg_per_usd, 26.5);
    assert.equal(panel.monthly[0].macro.zwg_mom_pct, null);
    assert.ok(panel.monthly[1].macro.zwg_mom_pct > 2.0, 'Aug ZWG MoM depreciation should be ~+2.26%');
    assert.equal(panel.monthly[3].macro.gold_usd_oz, 3550);
    assert.equal(panel.monthly[3].macro.platinum_usd_oz, 1120);
    assert.equal(panel.monthly[3].macro.brent_usd_bbl, 75.8);
    assert.equal(panel.monthly[4].macro.parallel_zwg_per_usd, 32);
    assert.ok(Math.abs(panel.monthly[4].macro.parallel_premium_pct - 18.519) < 0.05);
    assert.equal(panel.monthly[4].macro.zimstat_cpi_mom_pct, 0.5);
    assert.equal(panel.monthly[0].macro.parallel_zwg_per_usd, null, 'Historical parallel rates must never be fabricated');
    assert.equal(panel.comparison.sameMonthObservations, 5);
    assert.ok(panel.comparison.sameMonthCorrelation > 0.7, 'Political EPU and ZWG/USD should strongly co-move in fixture');

    assert.ok(panel.econometrics, 'Panel must return OLS lead-lag econometrics');
    assert.equal(panel.econometrics.isSmallSample, true);
    const sameMonthOls = panel.econometrics.horizons.find(h => h.lag === 0);
    assert.equal(sameMonthOls.n, 5);
    assert.ok(sameMonthOls.beta > 0 && sameMonthOls.rSquared > 0.5);
    assert.ok(sameMonthOls.pValue > 0 && sameMonthOls.pValue < 0.2);

    const csv = formatEpuMacroPanelCsv(panel, { includeAllEpu: true });
    const lines = csv.trim().split('\n');
    assert.equal(lines.length, 6);
    assert.ok(lines[0].includes('political_epu_index'));
    assert.ok(
      lines[0].includes('zwg_per_usd,zwg_mom_pct,parallel_zwg_per_usd,parallel_premium_pct,zimstat_cpi_mom_pct,gold_usd_oz,platinum_usd_oz,brent_usd_bbl,zar_per_usd')
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('econometric OLS engine computes exact Student-t p-values, slopes, and lead-lag horizons', () => {
  // Exact textbook Student-t two-tailed critical values:
  // df = 10, t = 2.2281 -> p = 0.05; df = 20, t = 2.0860 -> p = 0.05; t = 0 -> p = 1
  assert.ok(Math.abs(studentTTwoTailedPValue(2.22813885, 10) - 0.05) < 1e-4);
  assert.ok(Math.abs(studentTTwoTailedPValue(2.08596345, 20) - 0.05) < 1e-4);
  assert.equal(studentTTwoTailedPValue(0, 15), 1);

  // Exact linear relationship with slight noise: y = 10 + 0.5 * x + e
  const xs = [10, 20, 30, 40, 50, 60, 70, 80];
  const ys = [15.1, 19.8, 25.2, 29.9, 35.1, 40.0, 44.8, 50.1];
  const ols = runBivariateOls(xs, ys);
  assert.equal(ols.n, 8);
  assert.equal(ols.df, 6);
  assert.ok(Math.abs(ols.beta - 0.5) < 0.01);
  assert.ok(Math.abs(ols.betaPer10 - 5.0) < 0.1);
  assert.ok(Number.isFinite(ols.betaPerSd) && ols.betaPerSd > 10);
  assert.ok(Number.isFinite(ols.betaStd) && ols.betaStd > 0.99);
  assert.ok(ols.rSquared > 0.999);
  assert.ok(ols.pValue < 0.0001);
  assert.equal(ols.smallSampleWarning, true);

  // Lead-lag detection: Y_{t+1} directly tracks X_t
  const rows = [
    { x: 100, y: 20 },
    { x: 140, y: 25 },
    { x: 80,  y: 35 },
    { x: 160, y: 20 },
    { x: 90,  y: 40 },
    { x: 150, y: 22 },
    { x: 110, y: 38 },
    { x: 130, y: 28 }
  ];
  const ll = runLeadLagOls(rows, r => r.x, r => r.y);
  assert.equal(ll.horizons.length, 5);
  assert.equal(ll.strongestForwardLag.lag, 1, 'Strongest forward horizon should identify lag +1');
  assert.ok(ll.strongestForwardLag.rSquared > 0.95);

  const bi = runLeadLagOls(rows, r => r.x, r => r.y, { lags: [-3, -2, -1, 0, 1, 2, 3] });
  assert.equal(bi.horizons.length, 7);
  assert.equal(bi.horizons[0].lag, -3);
  assert.equal(bi.horizons[6].lag, 3);
});

test('ZimPriceCheck and ZIMSTAT live HTML parsers extract exact values without inventing missing dates', () => {
  const zpc = parseZimPriceCheckSnapshot(
    '<html><body>ZiG exchange rates on 14 December 2026: lowest informal-sector rate ZiG 30.00, highest informal-sector rate ZiG 33.00, official ZiG 26.9417</body></html>',
    '2026-12'
  );
  assert.deepEqual(zpc, {
    period: '2026-12',
    parallel_zwg_per_usd: 31.5,
    official_zpc: 26.9417
  });

  const cpi = parseZimstatMonthlyCpi(
    '<div>Inflation Rate (M-o-M) 0.5% Percent Inflation, (ZiG) in November 2026</div>'
  );
  assert.deepEqual(cpi, {
    period: '2026-11',
    zimstat_cpi_mom_pct: 0.5
  });

  assert.equal(parseZimstatMonthlyCpi('<div>No inflation release published</div>'), null);
});

test('research CSV exporters format flat tables and neutralize spreadsheet formulas', () => {
  assert.equal(escapeResearchCsvCell('=CMD()'), "'=CMD()");
  assert.equal(escapeResearchCsvCell(-12.5), '-12.5');

  const fcCsv = formatForecastsCsv({
    targets: [{
      id: 'gdp',
      label: 'Zimbabwe GDP growth',
      status: 'validated_candidate',
      latestObservation: { period: '2025', value: 4.5 },
      forecast: { targetPeriod: '2026', point: 5.1, lower80: 3.2, upper80: 6.9 },
      backtest: { selectedMethod: 'arx_ridge', beatsBaseline: true, candidateComparison: { arx_ridge: { holdoutMAE: 0.85 }, persistence: { holdoutMAE: 1.4 } } }
    }]
  });
  assert.ok(fcCsv.includes('gdp,Zimbabwe GDP growth,validated_candidate,arx_ridge,2025,4.5,2026,5.1,3.2,6.9,0.85,1.4,true'));

  const d1Csv = formatD1EliteFrictionCsv({
    monthlyEliteFriction: {
      series: [{ period: '2026-12', total_articles: 1059, turnover_articles: 2, factional_articles: 5, combined_articles: 6, friction_rate_per_1000: 5.666, turnover_rate_per_1000: 1.889, factional_rate_per_1000: 4.721 }]
    }
  });
  assert.ok(d1Csv.includes('2026-12,1059,2,5,6,5.666,1.889,4.721'));

  const minCsv = formatMinistryStressCsv({
    diagnostics: [{ ministry: '=Finance', indicator: 'Statutory Signals', period: '2026-12', value: 36, unit: 'count', anomaly: { peer_mean: 14.2, z_score: 1.8, is_anomaly: true }, status: 'live', source: 'RSS' }]
  });
  assert.ok(minCsv.includes("'=Finance,Statutory Signals,2026-12,36,count,14.2,1.8,true,live,RSS"));

  const provCsv = formatProvincialStressCsv({
    provinces: [{ name: 'Harare Metropolitan', iefr: 3.73, rsr: 1.56, clp: 0.94, fewsIpcMean: 2, fewsIpcMax: 2, signalCount: 21, socialMentions: 18, corruptionCasesCount: 2, miningReportsCount: 0, status: 'Critical' }]
  });
  assert.ok(provCsv.includes('Harare Metropolitan,3.73,1.56,0.94,2,2,21,18,2,0,Critical'));
});
