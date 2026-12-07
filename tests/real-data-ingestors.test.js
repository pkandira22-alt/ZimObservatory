import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  isSafeHttpsUrl,
  parseRssItems,
  parseExplicitUsdAmount,
  parseExplicitMineralMassKg,
  detectProvinceFromText,
  classifyCorruptionIncident,
  fetchLiveZimbabweMacro,
  fetchRealCorruptionIncidents,
  appendPersistedUserCorruptionReport,
  fetchFewsNetProvincialStress,
  fetchLiveMineralAndSpatialReports,
  buildEmpirical30DayTimeline,
  resetIngestorCaches
} from '../src/lib/real-data-ingestors.js';

function makeResponse(body, status = 200) {
  const txt = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() { return txt; },
    async json() { return JSON.parse(txt); }
  };
}

test('URL validation enforces https and allowlist', () => {
  assert.equal(isSafeHttpsUrl('https://www.imf.org/external/datamapper/api/v1/NGDP_RPCH/ZWE', { restrictToAllowlist: true }), true);
  assert.equal(isSafeHttpsUrl('http://www.imf.org/test', { restrictToAllowlist: true }), false);
  assert.equal(isSafeHttpsUrl('https://evil.example.com/ssrf', { restrictToAllowlist: true }), false);
  assert.equal(isSafeHttpsUrl('https://user:pass@www.imf.org/test', { restrictToAllowlist: true }), false);
  assert.equal(isSafeHttpsUrl('javascript:alert(1)'), false);
});

test('Explicit USD amount and mineral mass parsers never invent values', () => {
  assert.equal(parseExplicitUsdAmount('ZACC arrests director in US$4.7M land scandal'), 4700000);
  assert.equal(parseExplicitUsdAmount('Tender inflated by $650,000'), 650000);
  assert.equal(parseExplicitUsdAmount('ZACC arrests councillor over irregular promotions'), null);

  assert.deepEqual(parseExplicitMineralMassKg('Gold deliveries rise 20% to 36 tonnes')?.quantity, 36000);
  assert.deepEqual(parseExplicitMineralMassKg('Platinum output reached 3,807 kg in Q1')?.quantity, 3807);
  assert.equal(parseExplicitMineralMassKg('Mining sector holds policy workshop in Harare'), null);
});

test('fetchLiveZimbabweMacro integrates IMF DataMapper, World Bank remittances, RBZ policy rate, and ZWG rate', async () => {
  resetIngestorCaches();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kuvhura-macro-'));
  try {
    const mockFetch = async (url) => {
      if (url.includes('imf.org')) {
        return makeResponse({
          values: {
            NGDP_RPCH: { ZWE: { '2025': 8.3, '2026': 5.0 } },
            PCPIPCH: { ZWE: { '2025': 81.4, '2026': 4.0 } },
            GGXCNL_NGDP: { ZWE: { '2025': 0.1, '2026': 2.0 } },
            GGXWDG_NGDP: { ZWE: { '2025': 38.0, '2026': 33.5 } }
          }
        });
      }
      if (url.includes('BX.TRF.PWKR.CD.DT')) {
        return makeResponse([{}, [{ date: '2024', value: 3509895073.35 }]]);
      }
      if (url.includes('DT.DOD.DECT.GN.ZS')) {
        return makeResponse([{}, [{ date: '2024', value: 36.4 }]]);
      }
      if (url.includes('zimpricecheck.com')) {
        return makeResponse([
          { date: '2026-09-29T10:00:00', title: { rendered: 'The RBZ cut its rate to 27.5%.' }, excerpt: { rendered: 'Policy update' } }
        ]);
      }
      if (url.includes('open.er-api.com')) {
        return makeResponse({ rates: { ZWG: 26.85 }, time_last_update_utc: 'Mon, 07 Dec 2026 00:00:00 +0000' });
      }
      return makeResponse([{}, []]);
    };

    const macro = await fetchLiveZimbabweMacro({ fetchImpl: mockFetch, storageDir: tmpDir, forceRefresh: true });
    assert.equal(macro.source, 'imf_worldbank_live');
    assert.equal(macro.GDP_Growth, 5.0);
    assert.equal(macro.Inflation, 4.0);
    assert.equal(macro.Fiscal_Balance_GDP, 2.0);
    assert.equal(macro.Remittances_USD_M, 3509.9);
    assert.equal(macro.RBZ_Policy_Rate_Pct, 27.5);
    assert.equal(macro.Official_ZWG_Per_USD, 26.85);
    assert.equal(macro.Debt_GNI, 36.4);
    assert.ok(fs.existsSync(path.join(tmpDir, 'live_macro_cache.json')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('fetchRealCorruptionIncidents parses real RSS cases without inventing amounts and persists user submissions', async () => {
  resetIngestorCaches();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kuvhura-cor-'));
  try {
    const sampleRss = `<?xml version="1.0" encoding="UTF-8"?><rss><channel>
      <item>
        <title>ZACC: Gapare Arrested in US$4.7M Harare Land Scandal - Wansom AI</title>
        <link>https://news.google.com/rss/articles/test-1</link>
        <pubDate>Thu, 24 Sep 2026 07:00:00 GMT</pubDate>
        <description>ZACC arrests official over illegal land allocation in Harare.</description>
      </item>
      <item>
        <title>ZACC arrests Chiredzi Council Chairperson over irregular promotions - ZBC NEWS</title>
        <link>https://news.google.com/rss/articles/test-2</link>
        <pubDate>Thu, 23 Jul 2026 07:00:00 GMT</pubDate>
        <description>Chiredzi council chairperson remanded in custody.</description>
      </item>
    </channel></rss>`;

    const userSubmission = {
      id: 'SUB-TEST01',
      period: '2026-12-07',
      locality: 'Bulawayo',
      entity: 'Local Licensing Office',
      category: 'Municipal',
      typology: 'Bribery',
      narrative: 'Field submission test record',
      evidence: 'Receipt',
      amount: 150,
      praxisLink: 'Power Asymmetry (P)',
      status: 'User Submitted',
      created_at: '2026-12-07T08:00:00.000Z'
    };
    assert.equal(appendPersistedUserCorruptionReport(tmpDir, userSubmission), true);

    const mockFetch = async () => makeResponse(sampleRss);
    const incidents = await fetchRealCorruptionIncidents({ fetchImpl: mockFetch, storageDir: tmpDir, forceRefresh: true });

    assert.equal(incidents.length, 3);
    const landCase = incidents.find(i => i.narrative.includes('Land Scandal'));
    assert.ok(landCase);
    assert.equal(landCase.amount, 4700000);
    assert.equal(landCase.provinceId, 'harare');
    assert.equal(landCase.status, 'Court / Arrest Record');

    const chiredziCase = incidents.find(i => i.narrative.includes('Chiredzi'));
    assert.ok(chiredziCase);
    assert.equal(chiredziCase.amount, null);
    assert.equal(chiredziCase.provinceId, 'masvingo');
    assert.equal(chiredziCase.category, 'Municipal');

    const userCase = incidents.find(i => i.id === 'SUB-TEST01');
    assert.ok(userCase);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('fetchFewsNetProvincialStress and fetchLiveMineralAndSpatialReports ground provinces and extraction reports', async () => {
  resetIngestorCaches();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kuvhura-spatial-'));
  try {
    const fewsMock = {
      results: [
        { geographic_unit_name: 'Binga', geographic_unit_full_name: 'Agrofisheries, Binga, Matabeleland North, Zimbabwe', value: 3, reporting_date: '2026-10-01' },
        { geographic_unit_name: 'Hwange Rural', geographic_unit_full_name: 'Agrofisheries, Hwange Rural, Matabeleland North, Zimbabwe', value: 2, reporting_date: '2026-10-01' },
        { geographic_unit_name: 'Gutu', geographic_unit_full_name: 'Semi-Arid, Gutu, Masvingo, Zimbabwe', value: 2, reporting_date: '2026-10-01' }
      ]
    };
    const miningRss = `<?xml version="1.0"?><rss><channel>
      <item>
        <title>Gold deliveries rise 20% to 36 tonnes - ZBC NEWS</title>
        <link>https://news.google.com/rss/articles/gold-1</link>
        <pubDate>Thu, 15 Oct 2026 07:00:00 GMT</pubDate>
        <description>Fidelity Gold Refinery deliveries surge in Midlands and Kwekwe.</description>
      </item>
    </channel></rss>`;

    const mockFetch = async (url) => {
      if (url.includes('fdw.fews.net')) return makeResponse(fewsMock);
      if (url.includes('news.google.com')) return makeResponse(miningRss);
      return makeResponse({});
    };

    const fews = await fetchFewsNetProvincialStress({ fetchImpl: mockFetch, storageDir: tmpDir, forceRefresh: true });
    assert.equal(fews.available, true);
    assert.equal(fews.provinces['matabeleland-north'].meanIpcPhase, 2.5);
    assert.equal(fews.provinces['masvingo'].meanIpcPhase, 2);

    const spatial = await fetchLiveMineralAndSpatialReports({
      fetchImpl: mockFetch,
      storageDir: tmpDir,
      fewsData: fews,
      archivedBaselineReports: [],
      forceRefresh: true
    });
    assert.equal(spatial.source, 'live_multi_feed');
    assert.equal(spatial.extraction_reports.length, 1);
    assert.equal(spatial.extraction_reports[0].quantity, 36000);
    assert.ok(spatial.spatial_reports.some(r => r.id === 'live-fews-ipc-masvingo'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('buildEmpirical30DayTimeline reconstructs 30 days from real daily news signals + persisted snapshots without synthetic ramp', async () => {
  resetIngestorCaches();
  const refDate = new Date('2026-12-07T00:00:00Z');
  const rss = `<?xml version="1.0"?><rss><channel>
    <item>
      <title>Zimbabwe inflation and ZiG currency pressure rises - Chronicle</title>
      <link>https://news.google.com/rss/articles/n1</link>
      <pubDate>Sat, 05 Dec 2026 08:00:00 GMT</pubDate>
    </item>
    <item>
      <title>ZACC arrests official over procurement crisis - NewsDay</title>
      <link>https://news.google.com/rss/articles/n2</link>
      <pubDate>Sat, 05 Dec 2026 12:00:00 GMT</pubDate>
    </item>
  </channel></rss>`;

  const timeline = await buildEmpirical30DayTimeline({
    fetchImpl: async () => makeResponse(rss),
    referenceDate: refDate,
    persistedSnapshots: [
      { date: '2026-12-06', phi: 48.2, markov_crisis_prob: 22.1, social_volume: 42, data_mode: 'live', telemetry_source: 'Bluesky + Mastodon' }
    ],
    liveMacro: { GDP_Growth: 5.0, Inflation: 4.0, Debt_GNI: 33.5 },
    windowDays: 30
  });

  assert.equal(timeline.length, 30);
  const dec05 = timeline.find(e => e.date === '2026-12-05');
  assert.equal(dec05.data_mode, 'live_reconstructed');
  assert.equal(dec05.empirical_articles, 2);
  assert.equal(dec05.stress_articles, 2);

  const dec06 = timeline.find(e => e.date === '2026-12-06');
  assert.equal(dec06.persisted, true);
  assert.equal(dec06.phi, 48.2);
});

test('buildEmpirical30DayTimeline retroactively recalibrates legacy 5.0/25% floor-locked snapshots from recorded inputs', async () => {
  resetIngestorCaches();
  const { computeCalibratedBayesianPosterior, computeCalibratedMarkovProjection } = await import('../src/lib/model-calibration.js');
  const refDate = new Date('2026-12-07T00:00:00Z');

  const legacySnapshots = [
    {
      date: '2026-12-04',
      phi: 5.0,
      markov_crisis_prob: 25.13,
      social_volume: 920,
      engagement_score_proxy: 480,
      sampled_platforms: ['Bluesky', 'Mastodon', 'Reddit', 'X', 'YouTube'],
      macro_volatility_proxy: 34.5,
      hansard_friction: 51.2,
      treasury_friction: 51.4,
      data_mode: 'live',
      telemetry_source: 'Node social telemetry'
    },
    {
      date: '2026-12-05',
      phi: 5.0,
      markov_crisis_prob: 25.08,
      social_volume: 1050,
      engagement_score_proxy: 510,
      sampled_platforms: ['Bluesky', 'Mastodon', 'Reddit', 'X', 'YouTube'],
      macro_volatility_proxy: 36.2,
      hansard_friction: 51.2,
      treasury_friction: 51.4,
      data_mode: 'live',
      telemetry_source: 'Node social telemetry'
    }
  ];

  const timeline = await buildEmpirical30DayTimeline({
    fetchImpl: async () => makeResponse('<?xml version="1.0"?><rss><channel></channel></rss>'),
    referenceDate: refDate,
    persistedSnapshots: legacySnapshots,
    liveMacro: { GDP_Growth: 5.0, Inflation: 4.0, Debt_GNI: 31.6, RBZ_Policy_Rate_Pct: 27.5 },
    computeBayesianPosteriorFn: computeCalibratedBayesianPosterior,
    computeMarkovPathProjectionFn: computeCalibratedMarkovProjection,
    windowDays: 10
  });

  const dec04 = timeline.find(e => e.date === '2026-12-04');
  const dec05 = timeline.find(e => e.date === '2026-12-05');
  assert.ok(dec04.phi > 20, `expected legacy 5.0 floor-locked snapshot to recalibrate above 20, got ${dec04.phi}`);
  assert.ok(dec05.phi > 20, `expected legacy 5.0 floor-locked snapshot to recalibrate above 20, got ${dec05.phi}`);
  assert.equal(dec04.recalibrated_from_legacy, true);
  assert.equal(dec04.calibration_version, 'v2_2026_12_07');
  assert.equal(dec04.social_volume, 920);
  assert.equal(dec04.hansard_friction, 51.2);
});

