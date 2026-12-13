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
  buildSystemDynamicsDiagnosis,
  buildMinistryDeepDive,
  identifyAndNameProblems,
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

test('buildSystemDynamicsDiagnosis identifies WHO, WHERE, WHAT, WHEN and causal loops across modes', async () => {
  const mockRss = `
    <rss><channel>
      <item><title>Parliament passes Constitution Amendment Bill in Harare</title><link>https://example.org/1</link><pubDate>Fri, 04 Dec 2026 09:00:00 GMT</pubDate></item>
      <item><title>High Court reviews Parliamentary Legal Committee report</title><link>https://example.org/2</link><pubDate>Thu, 03 Dec 2026 08:00:00 GMT</pubDate></item>
      <item><title>Attorney-General gazettes judicial reform bill</title><link>https://example.org/3</link><pubDate>Wed, 02 Dec 2026 08:00:00 GMT</pubDate></item>
      <item><title>Justice Ministry constitutional consultations open in Bulawayo</title><link>https://example.org/4</link><pubDate>Tue, 01 Dec 2026 08:00:00 GMT</pubDate></item>
      <item><title>City of Harare urban council by-laws and devolution debate</title><link>https://example.org/5</link><pubDate>Fri, 04 Dec 2026 10:00:00 GMT</pubDate></item>
    </channel></rss>
  `;
  const mockFetch = async (url) => {
    if (url === GOOGLE_NEWS_STATUTORY_RSS_URL) {
      return { ok: true, status: 200, text: async () => mockRss };
    }
    throw new Error('timeout');
  };

  const collected = await collectComponent9Telemetry({
    fetchImpl: mockFetch,
    now: '2026-12-05T12:00:00.000Z',
  });

  const diag = buildSystemDynamicsDiagnosis(collected.records, {
    mode: 'full_4w',
    zThreshold: 1.5,
    stochasticStream: collected.stochastic_stream.cross_ministry_admin_friction,
  });

  assert.ok(diag.primaryProblem);
  assert.equal(diag.primaryProblem.who.ministry, 'Justice, Legal and Parliamentary Affairs');
  assert.ok(diag.primaryProblem.who.actors.length > 0);
  assert.ok(diag.primaryProblem.where.detectedLocations.includes('Harare'));
  assert.ok(diag.primaryProblem.what.problemStatement.includes('σ'));
  assert.ok(diag.primaryProblem.when.summary.includes('2026-12-04'));
  assert.equal(diag.primaryProblem.systemDynamics.loopCode, 'R1');
  assert.equal(diag.systemDynamics.clusterBreakdown.length, 4);

  // Blind spots mode isolates the 2 unreported Treasury/OAG fiscal anchors (D1 loop)
  const blindSpots = buildSystemDynamicsDiagnosis(collected.records, {
    mode: 'blind_spots',
    zThreshold: 1.5,
  });
  assert.equal(blindSpots.problems.length, 2);
  assert.ok(blindSpots.problems.every((p) => p.systemDynamics.loopCode === 'D1'));
});

test('buildMinistryDeepDive drills from Ministry to Operating Units, Provinces, and Municipalities with bureaucracy profile', async () => {
  const mockRss = `
    <rss><channel>
      <item><title>City of Harare CBD vending by-laws enforcement intensifies</title><link>https://example.org/10</link><pubDate>Fri, 04 Dec 2026 09:00:00 GMT</pubDate></item>
      <item><title>City of Bulawayo council devolution grant delayed for sewer works</title><link>https://example.org/11</link><pubDate>Thu, 03 Dec 2026 08:00:00 GMT</pubDate></item>
      <item><title>Mutare housing stands regularisation under National Housing review</title><link>https://example.org/12</link><pubDate>Wed, 02 Dec 2026 08:00:00 GMT</pubDate></item>
    </channel></rss>
  `;
  const mockFetch = async (url) => {
    if (url === GOOGLE_NEWS_STATUTORY_RSS_URL) {
      return { ok: true, status: 200, text: async () => mockRss };
    }
    throw new Error('timeout');
  };

  const collected = await collectComponent9Telemetry({
    fetchImpl: mockFetch,
    now: '2026-12-05T12:00:00.000Z',
  });

  // Tier 2: Ministry level
  const ministryView = await buildMinistryDeepDive(collected.records, {
    ministry: 'Local Government, Public Works and National Housing',
    skipLiveFetch: true,
  });
  assert.equal(ministryView.bureaucracyProfile.scopeLevel, 'ministry');
  assert.ok(ministryView.bureaucracyProfile.mandateChain.length >= 3);
  assert.equal(ministryView.bureaucracyProfile.scrutinyChecks.length, 4);
  assert.ok(ministryView.units.some((u) => u.name.includes('Urban & Rural Local Authorities') && u.signalCount >= 1));
  assert.ok(ministryView.municipalities.some((m) => m.name === 'City of Harare' && m.signalCount === 1));
  assert.ok(ministryView.municipalities.some((m) => m.name === 'City of Bulawayo' && m.signalCount === 1));
  assert.equal(ministryView.missingAnchors.length, 1); // OAG Local Authorities Audit anchor

  // Tier 3: Operating Unit level
  const unitView = await buildMinistryDeepDive(collected.records, {
    ministry: 'Local Government, Public Works and National Housing',
    unit: 'Intergovernmental Devolution Unit',
    skipLiveFetch: true,
  });
  assert.equal(unitView.bureaucracyProfile.scopeLevel, 'unit');
  assert.ok(unitView.bureaucracyProfile.tierLabel.includes('Tier 3'));
  assert.equal(unitView.evidence.length, 1);
  assert.ok(unitView.evidence[0].title.includes('Bulawayo'));

  // Tier 5: Municipality level (City of Harare)
  const muniView = await buildMinistryDeepDive(collected.records, {
    ministry: 'Local Government, Public Works and National Housing',
    province: 'Harare Metropolitan',
    municipality: 'City of Harare',
    skipLiveFetch: true,
  });
  assert.equal(muniView.bureaucracyProfile.scopeLevel, 'municipality');
  assert.ok(muniView.bureaucracyProfile.tierLabel.includes('Tier 5'));
  assert.ok(muniView.scoped4W.who.includes('City of Harare'));
  assert.ok(muniView.scoped4W.where.includes('Harare Metropolitan'));
  assert.equal(muniView.evidence.length, 1);

  // Honest zero reporting on an unmentioned municipality
  const quietMuni = await buildMinistryDeepDive(collected.records, {
    ministry: 'Local Government, Public Works and National Housing',
    municipality: 'Lupane Local Board',
    skipLiveFetch: true,
  });
  assert.equal(quietMuni.evidence.length, 0);
  assert.ok(quietMuni.scoped4W.what.includes('0 direct mentions'));
});

test('classifyMinistry routes Customs and Excise Tariff SIs to Finance rather than Local Government', () => {
  assert.equal(
    classifyMinistry('SI 2026-159 Customs and Excise (Tariff) (Amendment) Notice, 2026 (No. 16)'),
    'Finance, Economic Development and Investment Promotion'
  );
});

test('collectComponent9Telemetry and buildMinistryDeepDive stay resilient when Google News returns HTTP 503', async () => {
  const allAfricaRss = `
    <rss><channel>
      <item><title>Harare City Council faces Commission of Inquiry over devolution and housing</title><link>https://allafrica.com/1</link></item>
      <item><title>Treasury adjusts 2027 Budget as Finance Bill passes Parliament</title><link>https://allafrica.com/2</link></item>
    </channel></rss>
  `;
  const bingDeepDiveRss = `
    <rss><channel>
      <item><title>City of Bulawayo council devolution water tariff hearings open</title><link>https://bing.com/news/1</link></item>
    </channel></rss>
  `;

  const mockFetch = async (url) => {
    if (url.includes('news.google.com')) {
      return { ok: false, status: 503, text: async () => 'Service Unavailable' };
    }
    if (url.includes('allafrica.com')) {
      return { ok: true, status: 200, text: async () => allAfricaRss };
    }
    if (url.includes('bing.com/news/search') && url.includes('Local')) {
      return { ok: true, status: 200, text: async () => bingDeepDiveRss };
    }
    return { ok: false, status: 503, text: async () => '' };
  };

  const collected = await collectComponent9Telemetry({
    fetchImpl: mockFetch,
    now: '2026-12-05T12:00:00.000Z',
  });
  assert.equal(collected.sources.google_news_statutory.ok, false);
  assert.equal(collected.sources.allafrica_zim.ok, true);
  assert.equal(collected.summary.total_tracked_instruments_and_bills, 2);

  const deepDive = await buildMinistryDeepDive(collected.records, {
    ministry: 'Local Government, Public Works and National Housing',
    fetchImpl: mockFetch,
  });
  assert.equal(deepDive.targetedSource.ok, true);
  assert.equal(deepDive.targetedSource.providers.google_news.ok, false);
  assert.equal(deepDive.targetedSource.providers.bing_news.ok, true);
  assert.ok(deepDive.municipalities.some((m) => m.name === 'City of Bulawayo' && m.signalCount >= 1));
  assert.ok(deepDive.municipalities.some((m) => m.name === 'City of Harare' && m.signalCount >= 1));
});

test('identifyAndNameProblems deterministically names problems from Front (Tier 1) down to Unit (Tier 3) and Municipality (Tier 5) without fabrication', async () => {
  const mockRss = `
    <rss><channel>
      <item><title>City of Harare CBD vending curfew and council by-laws dispute intensifies</title><link>https://example.org/p1</link><pubDate>Fri, 04 Dec 2026 09:00:00 GMT</pubDate></item>
      <item><title>City of Harare faces water and sewer reticulation breakdown across suburbs</title><link>https://example.org/p2</link><pubDate>Thu, 03 Dec 2026 08:00:00 GMT</pubDate></item>
      <item><title>Treasury Finance Bill introduces new ZIMRA customs and excise tariff schedule</title><link>https://example.org/p3</link><pubDate>Wed, 02 Dec 2026 08:00:00 GMT</pubDate></item>
      <item><title>RBZ ZiG monetary policy and Treasury budget fiscal review</title><link>https://example.org/p4</link><pubDate>Tue, 01 Dec 2026 08:00:00 GMT</pubDate></item>
    </channel></rss>
  `;
  const mockFetch = async (url) => {
    if (url === GOOGLE_NEWS_STATUTORY_RSS_URL) {
      return { ok: true, status: 200, text: async () => mockRss };
    }
    return { ok: false, status: 503, text: async () => '' };
  };

  const collected = await collectComponent9Telemetry({
    fetchImpl: mockFetch,
    now: '2026-12-05T12:00:00.000Z',
  });

  // Tier 1: National front-level problem naming
  const national = await identifyAndNameProblems(collected.records, { skipLiveFetch: true });
  assert.equal(national.method, 'deterministic_empirical_problem_naming_v1');
  assert.equal(national.scope.level, 'national');
  assert.ok(national.problems.length >= 3);
  assert.ok(national.problems.some((p) => p.code === 'BLIND_SPOT_DEVOLUTION'));
  assert.ok(national.problems.some((p) => p.code === 'FISCAL_TAX_TARIFF_CHURN' || p.themeCode === 'FISCAL_TAX_TARIFF_CHURN'));
  assert.ok(national.problems.some((p) => p.code === 'MUNICIPAL_BYLAW_VENDING_FRICTION' || p.themeCode === 'MUNICIPAL_BYLAW_VENDING_FRICTION'));
  assert.ok(national.problems.every((p) => typeof p.name === 'string' && p.name.length > 5 && typeof p.diagnosis === 'string'));

  // Tier 3: Operating Unit level (ZIMRA inside Finance)
  const zimraUnit = await identifyAndNameProblems(collected.records, {
    ministry: 'Finance, Economic Development and Investment Promotion',
    unit: 'ZIMRA (Revenue & Customs Authority)',
    skipLiveFetch: true,
  });
  assert.equal(zimraUnit.scope.level, 'unit');
  assert.ok(zimraUnit.scope.tierLabel.includes('Tier 3'));
  assert.ok(zimraUnit.problems.some((p) => p.code === 'FISCAL_TAX_TARIFF_CHURN' && p.name.includes('ZIMRA')));

  // Tier 5: Municipality level (City of Harare)
  const harareMuni = await identifyAndNameProblems(collected.records, {
    ministry: 'Local Government, Public Works and National Housing',
    province: 'Harare Metropolitan',
    municipality: 'City of Harare',
    skipLiveFetch: true,
  });
  assert.equal(harareMuni.scope.level, 'municipality');
  assert.ok(harareMuni.scope.tierLabel.includes('Tier 5'));
  assert.ok(harareMuni.problems.some((p) => p.name.includes('City of Harare') && p.evidenceCount >= 1));

  // Honest zero-problem reporting on a quiet municipality inside a ministry with zero missing anchors
  const quiet = await identifyAndNameProblems(collected.records, {
    ministry: 'Tourism and Hospitality Industry',
    municipality: 'Lupane Local Board',
    skipLiveFetch: true,
  });
  assert.equal(quiet.problems.length, 0);
  assert.ok(quiet.honestSummary.includes('0'));
});

test('problem naming rejects polysemous/substring false positives and scopes unit blind spots cleanly', async () => {
  const trickyRss = `
    <rss><channel>
      <item><title>Zimbabwe MPs pass bill extending President Mnangagwa time in power - BBC</title><link>https://example.org/t1</link></item>
      <item><title>Zimbabwe Turns Tide On HIV - Although A Few People Still Refuse Treatment - Health Policy Watch</title><link>https://example.org/t2</link></item>
      <item><title>Lupane Local Board gets new fire tender - ZBC NEWS</title><link>https://example.org/t3</link></item>
      <item><title>Invasion of the wetland on Ettington Road Greystone Park Harare - Change.org</title><link>https://example.org/t4</link></item>
      <item><title>Treasury Finance Bill introduces ZIMRA customs tariff changes - Wansom AI</title><link>https://example.org/t5</link></item>
    </channel></rss>
  `;
  const mockFetch = async (url) => {
    if (url === GOOGLE_NEWS_STATUTORY_RSS_URL) {
      return { ok: true, status: 200, text: async () => trickyRss };
    }
    return { ok: false, status: 503, text: async () => '' };
  };

  const collected = await collectComponent9Telemetry({
    fetchImpl: mockFetch,
    now: '2026-12-05T12:00:00.000Z',
  });

  const national = await identifyAndNameProblems(collected.records, { skipLiveFetch: true });
  const codes = national.problems.map((p) => p.code);
  assert.ok(!codes.includes('POWER_ENERGY_SUPPLY_STRESS'));
  assert.ok(!codes.includes('WATER_SEWER_SANITATION_DEFICIT'));
  assert.ok(!codes.includes('PUBLIC_PROCUREMENT_AUDIT_GAP'));
  assert.ok(!codes.includes('DIGITAL_TELECOM_AI_REGULATION'));
  assert.ok(codes.includes('ENVIRONMENT_CLIMATE_ENFORCEMENT'));
  assert.ok(!codes.includes('TRANSPORT_ROAD_INFRASTRUCTURE_BACKLOG'));

  const zimraShort = await identifyAndNameProblems(collected.records, {
    ministry: 'Finance, Economic Development and Investment Promotion',
    unit: 'ZIMRA',
    skipLiveFetch: true,
  });
  assert.ok(zimraShort.problems.some((p) => p.code === 'FISCAL_TAX_TARIFF_CHURN'));
  assert.ok(!zimraShort.problems.some((p) => p.code === 'BLIND_SPOT_DEVOLUTION'));
});

test('Cross-Ministry catch-all bucket is preserved for visibility but excluded from single-ministry peer z-scores, and Veritas nav noise is filtered', () => {
  const veritasHtml = `
    <html><body>
      <a href="/bills">Bill Tracker</a>
      <a href="/statutoryinst">Statutory Instruments 2026</a>
      <a href="/node/201">SI 2026-129 Energy Regulatory (Designation of Energy Source) Notice, 2026</a>
      <a href="/node/202">SI 2026-148 Public Holidays and Prohibition of Business (Declaration of Public Holiday) Notice, 2026</a>
    </body></html>
  `;
  const parsedSi = parseVeritasHtml(veritasHtml, VERITAS_SI_URL, 'si', '2026-12-13T10:00:00Z');
  assert.equal(parsedSi.length, 2);
  assert.equal(parsedSi[0].ministry, 'Energy and Power Development');
  assert.equal(parsedSi[1].ministry, 'Home Affairs and Cultural Heritage');

  const sampleRecords = [
    { ministry: 'Cross-Ministry / Unspecified', indicator: 'SI Count', locality: 'National', period: '2026-12', fetched_at: '2026-12-13T00:00:00Z', status: 'live', value: 159, unit: 'count' },
    { ministry: 'Finance, Economic Development and Investment Promotion', indicator: 'SI Count', locality: 'National', period: '2026-12', fetched_at: '2026-12-13T00:00:00Z', status: 'live', value: 36, unit: 'count' },
    { ministry: 'Health and Child Care', indicator: 'SI Count', locality: 'National', period: '2026-12', fetched_at: '2026-12-13T00:00:00Z', status: 'live', value: 2, unit: 'count' },
    { ministry: 'Defence', indicator: 'SI Count', locality: 'National', period: '2026-12', fetched_at: '2026-12-13T00:00:00Z', status: 'live', value: 1, unit: 'count' },
    { ministry: 'Tourism and Hospitality Industry', indicator: 'SI Count', locality: 'National', period: '2026-12', fetched_at: '2026-12-13T00:00:00Z', status: 'live', value: 1, unit: 'count' },
  ];

  const diag = buildSpatioTemporalDiagnostics(sampleRecords, 1.5);
  const catchAll = diag.find((d) => d.ministry === 'Cross-Ministry / Unspecified');
  const finance = diag.find((d) => d.ministry.startsWith('Finance'));

  assert.equal(catchAll.value, 159);
  assert.equal(catchAll.z_score, null);
  assert.equal(catchAll.peer_mean, null);
  assert.equal(catchAll.anomaly_flag, false);
  assert.equal(catchAll.excluded_from_peer_zscore, true);

  assert.equal(finance.peer_mean, 10);
  assert.equal(finance.anomaly_flag, true);
  assert.ok(finance.z_score >= 1.5);

  const sysDiag = buildSystemDynamicsDiagnosis(sampleRecords, { mode: 'full_4w', zThreshold: 1.5 });
  assert.equal(sysDiag.primaryProblem.who.ministry, 'Finance, Economic Development and Investment Promotion');
  // Cross-Ministry / Unspecified must not inflate Governance, Law & Security cluster totalSignals
  const govCluster = sysDiag.systemDynamics.clusterBreakdown.find((c) => c.cluster === 'Governance, Law & Security');
  assert.equal(govCluster.totalSignals, 1); // Only Defence (1), excluding Cross-Ministry (159)

  // Friction Stock scales dynamically across real volume/breadth/anomaly ranges without flat-capping at 14 signals
  const lowFriction = computeCrossMinistryFrictionScore({ totalInstrumentSignals: 20, activeMinistriesCount: 6, anomalyCount: 0, maxMinistryZScore: 1.0 });
  const midFriction = computeCrossMinistryFrictionScore({ totalInstrumentSignals: 150, activeMinistriesCount: 15, anomalyCount: 1, maxMinistryZScore: 2.5 });
  const highFriction = computeCrossMinistryFrictionScore({ totalInstrumentSignals: 380, activeMinistriesCount: 21, anomalyCount: 2, maxMinistryZScore: 4.0 });
  assert.ok(lowFriction > 25 && lowFriction < midFriction && midFriction < highFriction && highFriction <= 100);
});



