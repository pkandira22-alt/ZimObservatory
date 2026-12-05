import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MINISTRY_CATALOG,
  classifyMinistry,
  parseVeritasHtml,
  parseRssItems,
  buildSpatioTemporalDiagnostics,
  groupDiagnosticsByMinistry,
  summarizeDiagnostics,
  computeCrossMinistryFrictionScore,
  collectComponent9Telemetry,
  VERITAS_SI_URL,
  GOOGLE_NEWS_STATUTORY_RSS_URL,
} from '../component_9_server_integration.js';

test('classifyMinistry maps Zimbabwe ministry keywords accurately', () => {
  assert.equal(
    classifyMinistry('SI 14 of 2026: Public Health Cholera Control & NatPharm Supply Notice'),
    'Health and Child Care'
  );
  assert.equal(
    classifyMinistry('Treasury Finance Bill on ZiG Tax, IMTT and ZIMRA Customs'),
    'Finance, Economic Development and Investment Promotion'
  );
  assert.equal(
    classifyMinistry('City of Harare Urban Council By-Laws and Devolution Tariff Notice'),
    'Local Government, Public Works and National Housing'
  );
  assert.equal(
    classifyMinistry('Unrelated procedural adjournment notice'),
    'Cross-Ministry / Unspecified'
  );
});

test('parseVeritasHtml and parseRssItems decode entities and deduplicate items', () => {
  const html = `
    <html><body>
      <a href="/node/101">SI 12 of 2026 - Finance &amp; Treasury Customs Tariff Notice</a>
      <a href="/node/101">SI 12 of 2026 - Finance &amp; Treasury Customs Tariff Notice</a>
      <a href="/node/102">Short</a>
    </body></html>
  `;
  const parsedHtml = parseVeritasHtml(html, VERITAS_SI_URL, 'si', '2026-12-05T10:00:00Z');
  assert.equal(parsedHtml.length, 1);
  assert.equal(parsedHtml[0].ministry, 'Finance, Economic Development and Investment Promotion');
  assert.equal(parsedHtml[0].url, 'https://www.veritaszim.net/node/101');

  const rss = `
    <rss><channel>
      <item>
        <title><![CDATA[Zimbabwe Parliament Debates Constitution Amendment Bill]]></title>
        <link>https://example.org/bill-1</link>
        <pubDate>Fri, 04 Dec 2026 09:00:00 GMT</pubDate>
      </item>
      <item>
        <title>Zimbabwe Parliament Debates Constitution Amendment Bill</title>
        <link>https://example.org/bill-1-dup</link>
        <pubDate>Fri, 04 Dec 2026 09:05:00 GMT</pubDate>
      </item>
    </channel></rss>
  `;
  const parsedRss = parseRssItems(rss, 'statutory_news', 'Google News ZW', '2026-12-05T10:00:00Z');
  assert.equal(parsedRss.length, 1);
  assert.equal(parsedRss[0].ministry, 'Justice, Legal and Parliamentary Affairs');
});

test('buildSpatioTemporalDiagnostics computes deterministic z-scores, anomaly flags, and missing flags', () => {
  const sampleRecords = [
    { ministry: 'Health and Child Care', indicator: 'SI Count', locality: 'National', period: '2026-12', fetched_at: '2026-12-05T00:00:00Z', status: 'live', value: 1, unit: 'count' },
    { ministry: 'Defence', indicator: 'SI Count', locality: 'National', period: '2026-12', fetched_at: '2026-12-05T00:00:00Z', status: 'live', value: 1, unit: 'count' },
    { ministry: 'Tourism and Hospitality Industry', indicator: 'SI Count', locality: 'National', period: '2026-12', fetched_at: '2026-12-05T00:00:00Z', status: 'live', value: 1, unit: 'count' },
    { ministry: 'Finance, Economic Development and Investment Promotion', indicator: 'SI Count', locality: 'National', period: '2026-12', fetched_at: '2026-12-05T00:00:00Z', status: 'live', value: 15, unit: 'count' },
    { ministry: 'Local Government, Public Works and National Housing', indicator: 'OAG Audit', locality: 'Councils', period: '2026', fetched_at: '2026-12-05T00:00:00Z', status: 'no_reported_quantity', value: null, unit: 'pct' },
  ];

  const diag = buildSpatioTemporalDiagnostics(sampleRecords);
  const financeDiag = diag.find((d) => d.ministry.startsWith('Finance'));
  const oagDiag = diag.find((d) => d.indicator === 'OAG Audit');

  assert.equal(financeDiag.z_score, 1.73);
  assert.equal(financeDiag.anomaly_flag, true);
  assert.equal(financeDiag.missing_data_flag, false);

  assert.equal(oagDiag.z_score, null);
  assert.equal(oagDiag.anomaly_flag, false);
  assert.equal(oagDiag.missing_data_flag, true);
  assert.ok(oagDiag.space_time_key.includes('Local Government'));

  const grouped = groupDiagnosticsByMinistry(diag);
  assert.equal(grouped[0].ministry, 'Finance, Economic Development and Investment Promotion');
  assert.equal(grouped[0].anomalyCount, 1);
  assert.equal(grouped[0].signalCount, 15);

  const summary = summarizeDiagnostics(diag, '2026-12-05T00:00:00Z');
  assert.equal(summary.total_records, 5);
  assert.equal(summary.anomaly_count, 1);
  assert.equal(summary.missing_count, 1);
});

test('collectComponent9Telemetry ingests empirical RSS feeds cleanly when Veritas is unavailable', async () => {
  const mockRss = `
    <rss><channel>
      <item><title>Treasury Finance Bill introduces new ZIMRA tax schedule</title><link>https://example.org/1</link></item>
      <item><title>RBZ ZiG monetary policy and budget review</title><link>https://example.org/2</link></item>
      <item><title>Ministry of Finance procurement reforms via PRAZ</title><link>https://example.org/3</link></item>
      <item><title>ZIMRA customs tariff amendment gazetted</title><link>https://example.org/4</link></item>
      <item><title>City of Harare urban council by-laws update</title><link>https://example.org/5</link></item>
      <item><title>Ministry of Health cholera clinic readiness report</title><link>https://example.org/6</link></item>
    </channel></rss>
  `;

  const mockFetch = async (url) => {
    if (url === GOOGLE_NEWS_STATUTORY_RSS_URL) {
      return { ok: true, status: 200, text: async () => mockRss };
    }
    throw new Error('timeout');
  };

  const result = await collectComponent9Telemetry({
    fetchImpl: mockFetch,
    now: '2026-12-05T12:00:00.000Z',
  });

  // 22 catalog ministries + 1 Cross-Ministry + 2 fiscal/audit anchors + 1 friction score
  assert.equal(result.records.length, MINISTRY_CATALOG.length + 4);
  assert.equal(result.summary.total_tracked_instruments_and_bills, 6);
  assert.equal(result.summary.ministries_with_active_signals, 3);
  assert.equal(result.sources.veritas_si.ok, false);
  assert.equal(result.sources.google_news_statutory.ok, true);

  // Finance has 4 signals vs 0/1 across others -> deterministic high z-score anomaly
  assert.ok(result.anomalies.some((a) => a.ministry.startsWith('Finance') && a.z_score >= 1.5));

  // Periodic anchors remain strictly null / no_reported_quantity (never fabricated)
  const missingRecords = result.diagnostics.filter((d) => d.missing_data_flag);
  assert.equal(missingRecords.length, 2);
  assert.ok(missingRecords.every((r) => r.value === null && r.status === 'no_reported_quantity'));
});

test('collectComponent9Telemetry never fabricates values when all feeds fail', async () => {
  const failingFetch = async () => {
    throw new Error('network down');
  };

  const result = await collectComponent9Telemetry({
    fetchImpl: failingFetch,
    now: '2026-12-05T12:00:00.000Z',
  });

  assert.equal(result.summary.total_tracked_instruments_and_bills, 0);
  const perMinistryRecords = result.diagnostics.filter((d) => d.unit === 'count');
  assert.equal(perMinistryRecords.length, MINISTRY_CATALOG.length + 1);
  assert.ok(perMinistryRecords.every((r) => r.value === null && r.status === 'source_unavailable'));
  assert.ok(perMinistryRecords.every((r) => r.missing_data_flag === true && r.anomaly_flag === false));
  assert.equal(result.anomalies.length, 0);
  assert.equal(
    computeCrossMinistryFrictionScore({ totalInstrumentSignals: 0, activeMinistriesCount: 0 }),
    25
  );
});
