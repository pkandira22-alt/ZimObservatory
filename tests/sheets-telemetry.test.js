import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTelemetryGroups, publishTelemetrySnapshot } from '../src/lib/sheets-telemetry.js';

const model = count => ({
  available: true,
  parameters: { E: { value: 8.6 }, AL: { value: 3.3 } },
  frictionVector: { P: { value: 7 } },
  derived: { phi: 19.4, praxis: 1.3, regimeState: 'Model state' },
  praxisInputs: { source: 'field_survey' },
  survey: { responseCount: count, whistleblowerReports: [{ text: 'PRIVATE_DOSSIER' }] },
});

test('model values are withheld below five responses and private survey data is never published', () => {
  const below = buildTelemetryGroups({ model: model(4) }, '2026-01-01');
  for (const tab of ['Telemetry_Executive_Summary', 'Telemetry_Regime_Durability', 'Telemetry_Phi_Praxis']) {
    assert.ok(below[tab].every(row => row[3] === null && row[6] === 'withheld_or_unavailable'));
  }
  const enough = buildTelemetryGroups({ model: model(5) }, '2026-01-02');
  assert.equal(enough.Telemetry_Phi_Praxis.find(row => row[2] === 'praxis')[3], 1.3);
  assert.equal(enough.Telemetry_Executive_Summary.find(row => row[2] === 'E')[3], 8.6);
  assert.ok(!JSON.stringify(enough).includes('PRIVATE_DOSSIER'));
  assert.equal(enough.Telemetry_Phi_Praxis[0][0], below.Telemetry_Phi_Praxis[0][0]);
  const unavailable = buildTelemetryGroups({}, '2026-01-03');
  assert.ok(unavailable.Telemetry_Phi_Praxis.every(row => row[3] === null));
});

test('durability telemetry publishes the complete calculation and component lineage', () => {
  const input = model(5);
  Object.assign(input.derived, {
    basePhi: 80, deltaDamp: 0.8, coerciveIntensity: 1, adjustedPhi: 64, lambda: 0.25,
    intensityComponents: { raw: { CL: 10 }, normalized: { CL: 1 } }
  });
  input.durability = { ...input.derived, available: true };
  const groups = buildTelemetryGroups({ model: input, timeline: { timeline: [{
    date: '2026-12-01', regime_durability: input.derived
  }] } });
  const rows = groups.Telemetry_Regime_Durability;
  for (const [label, expected] of [['basePhi (Φ_base)', 80], ['deltaDamp (δ_damp)', 0.8],
    ['coerciveIntensity (C_t)', 1], ['adjustedPhi (Φ_adj)', 64], ['raw CL', 10], ['normalized CL', 1]]) {
    assert.equal(rows.find(row => row[2] === label)[3], expected);
  }
  for (const key of ['basePhi', 'deltaDamp', 'coerciveIntensity', 'adjustedPhi']) {
    assert.equal(groups.Telemetry_Dual_Engine.find(row => row[2] === key)[3], input.derived[key]);
  }
  input.survey.responseCount = 4;
  const belowGate = buildTelemetryGroups({ model: input });
  assert.equal(belowGate.Telemetry_Regime_Durability.find(row => row[2] === 'adjustedPhi (Φ_adj)')[3], 64);
  assert.equal(belowGate.Telemetry_Phi_Praxis.find(row => row[2] === 'praxis')[3], null);
});

test('EPU sample, audit, health and sourced depth records keep values and status', () => {
  const groups = buildTelemetryGroups({
    epu: {
      series: [{ period: '2026-11', epu_value: 120, epu_3m_ma: null, regime: 'ELEVATED_UNCERTAINTY',
        alert_flag: 'HIGH_UNCERTAINTY', counts: { NewsDay: { epu: 1, total: 3 } } }],
      audit_summary: [{ period: '2026-11', source: 'NewsDay', scoring_scope: 'title_and_snippet',
        origin_type: 'direct_rss', is_epu: true, count: 1 }],
      pipeline_health: { last_run_at: '2026-12-01', records_ingested: 1, unavailable_feed_count: 0,
        unavailable_feeds: [], duration_sec: 1, sheet_sync_ok: true },
    },
    depth: { depth_records: [{ id: 'gold', label: 'Gold', value: 0, unit: 'kg', period: 'Q1 2026',
      status: 'cached', lineage: 'Measured Directly', source_title: 'ZIMSTAT' }] },
    zimstat: { source: 'verified_baseline', spatial_reports: [{
      id: 'gutu', location_name: 'Gutu North', commodity: 'livelihoods', quantity: null,
      period: '2025–2026', lineage: 'Proxy / Estimate', source_title: 'ZimLAC',
    }] },
    macro: { Inflation: 5.2, years: { Inflation: '2023' }, source: 'fallback_baseline' },
  }, '2026-12-01');
  assert.equal(groups.Telemetry_EPU_Sample.find(row => row[2] === 'NewsDay total')[3], 3);
  assert.equal(groups.Telemetry_Audit_Log[0][3], 1);
  assert.equal(groups.Telemetry_Pipeline_Health.find(row => row[2] === 'sheet_sync_ok')[3], true);
  assert.deepEqual(groups.Telemetry_Depth[0].slice(2), ['Gold', 0, 'kg', 'Q1 2026', 'cached', 'Measured Directly', 'ZIMSTAT']);
  assert.equal(groups.Telemetry_ZIMSTAT_Spatial[0][3], null);
  assert.equal(groups.Telemetry_ZIMSTAT_Spatial[0][6], 'no_reported_quantity');
  const inflation = groups.Telemetry_Macro.find(row => row[2] === 'Inflation');
  assert.equal(inflation[5], '2023');
  assert.equal(inflation[6], 'fallback_baseline');
});

test('publisher reports source errors and requires an exact bridge acknowledgement', async () => {
  let request;
  const providers = { model: async () => model(5), depth: async () => { throw new Error('offline'); } };
  const fetchImpl = async (_url, options) => {
    request = JSON.parse(options.body);
    const count = Object.values(request.groups).reduce((sum, rows) => sum + rows.length, 0);
    return { ok: true, json: async () => ({ status: 'success', rowsWritten: count }) };
  };
  const result = await publishTelemetrySnapshot({ providers, url: 'https://script.google.com/macros/s/test/exec', token: 'test', fetchImpl });
  assert.deepEqual(result.failedSources, ['depth']);
  assert.equal(request.type, 'telemetry_snapshot_v1');
  assert.ok(!JSON.stringify(request).includes('PRIVATE_DOSSIER'));
  await assert.rejects(publishTelemetrySnapshot({
    providers, url: 'https://script.google.com/macros/s/test/exec', token: 'test',
    fetchImpl: async () => ({ ok: true, json: async () => ({ status: 'success', rowsWritten: 0 }) }),
  }), /did not confirm/);
});

test('publisher follows only the safe Apps Script response redirect without resending the token', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    if (calls.length === 1) return {
      status: 302, headers: { get: () => 'https://script.googleusercontent.com/macros/echo?key=abc' },
    };
    const body = JSON.parse(calls[0].options.body);
    return { ok: true, json: async () => ({
      status: 'success', rowsWritten: Object.values(body.groups).reduce((sum, rows) => sum + rows.length, 0),
    }) };
  };
  await publishTelemetrySnapshot({ providers: {}, url: 'https://script.google.com/macros/s/test/exec',
    token: 'secret', fetchImpl });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].options.body, undefined);
  await assert.rejects(publishTelemetrySnapshot({
    providers: {}, url: 'https://script.google.com/macros/s/test/exec', token: 'secret',
    fetchImpl: async () => ({ status: 302, headers: { get: () => 'https://example.test/steal' } }),
  }), /unexpected redirect/);
  await assert.rejects(publishTelemetrySnapshot({
    providers: {}, url: 'https://example.test', token: 'secret', fetchImpl,
  }), /Apps Script URL/);
});

test('Policy Administration & 4W System Dynamics records populate dedicated Sheets tabs', () => {
  const groups = buildTelemetryGroups({
    policyAdmin: {
      available: true,
      updatedAt: '2026-12-05T10:00:00Z',
      summary: {
        status: 'healthy',
        trackedSignals: 42,
        activeMinistries: 11,
        ministryCount: 22,
        anomalyCount: 2,
        missingDataCount: 1,
        frictionScore: 6.8,
        frictionRegime: 'ELEVATED',
      },
      diagnostics: [
        {
          space_time_key: 'Local Government|Harare|2026-12|policy_activity',
          ministry: 'Local Government, Public Works and National Housing',
          locality: 'Harare',
          period: '2026-12',
          indicator: 'policy_activity',
          value: 14,
          unit: 'signals',
          z_score: 2.35,
          anomaly_flag: true,
          missing_data_flag: false,
          status: 'reported',
          lineage: 'Proxy / Estimate',
          source_title: 'Google News ZW RSS',
        },
      ],
      diagnosis: {
        status: 'ok',
        generated_at: '2026-12-05T10:00:00Z',
        summary: { problems_identified: 1 },
        cluster_stress: [
          { cluster: 'Social Services & Local Governance', stress_score: 7.4, severity: 'high', anomalies: 1, blind_spots: 1 },
        ],
        problems: [
          {
            id: 'prob-lg-1',
            severity: 'high',
            who: { ministry: 'Local Government, Public Works and National Housing', summary: 'City of Harare & Ministry' },
            where: { locality: 'Harare', summary: 'Harare Metropolitan' },
            what: { problem_type: 'anomaly_surge', indicator: 'policy_activity', z_score: 2.35, observed_value: 14, unit: 'signals', summary: '+2.35 sigma surge' },
            when: { period: '2026-12', summary: '2026-12' },
            system_dynamics: { loop_id: 'R1', loop_name: 'R1 Statutory Escalation Loop' },
          },
        ],
      },
    },
  }, '2026-12-05T10:00:00Z');

  assert.equal(groups.Telemetry_Policy_Admin.find(r => r[2] === 'Policy Admin trackedSignals')[3], 42);
  assert.equal(groups.Telemetry_Policy_Admin.find(r => r[2].includes('z-score'))[3], 2.35);
  assert.equal(groups.Telemetry_Policy_4W_Diagnosis.find(r => r[2] === 'System Dynamics problems identified')[3], 1);
  assert.equal(groups.Telemetry_Policy_4W_Diagnosis.find(r => r[2].startsWith('Cluster Stress'))[3], 7.4);
  const probRow = groups.Telemetry_Policy_4W_Diagnosis.find(r => r[2].includes('anomaly_surge'));
  assert.ok(probRow);
  assert.equal(probRow[3], 2.35);
  assert.ok(probRow[7].includes('WHO:') && probRow[7].includes('WHERE:') && probRow[7].includes('WHAT:') && probRow[7].includes('WHEN:'));
});

test('Policy Administration camelCase live 4W diagnosis output populates Telemetry_Policy_4W_Diagnosis', () => {
  const groups = buildTelemetryGroups({
    policyAdmin: {
      available: true,
      updatedAt: '2026-12-05T10:00:00Z',
      summary: { status: 'healthy', trackedSignals: 88, activeMinistries: 18 },
      diagnostics: [
        {
          space_time_key: 'Finance|National|2026-12',
          ministry: 'Finance, Economic Development and Investment Promotion',
          locality: 'National',
          period: '2026-12',
          indicator: 'Tracked Statutory Instruments, Bills & Policy Signals',
          value: 12,
          unit: 'count',
          z_score: 2.1,
          anomaly_flag: true,
          missing_data_flag: false,
          status: 'live',
          lineage: 'Measured Directly',
          source_name: 'Veritas Zimbabwe + Zimbabwe Policy RSS Network',
        },
      ],
      diagnosis: {
        mode: 'full_4w',
        generatedAt: '2026-12-05T10:00:00Z',
        counts: { problemsIdentified: 3 },
        systemDynamics: {
          clusterBreakdown: [
            { cluster: 'Fiscal & Economic', stressScore: 68, status: 'CRITICAL', anomalyCount: 2, missingCount: 1 },
          ],
        },
        problems: [
          {
            id: 'pol_admin_abc',
            severity: 'CRITICAL',
            category: 'anomaly_surge',
            who: { ministry: 'Finance, Economic Development and Investment Promotion', summary: 'Treasury & ZIMRA' },
            where: { locality: 'National', summary: 'Harare' },
            what: { indicator: 'SI Count', value: 12, unit: 'count', zScore: 2.1, problemStatement: 'Statistical surge (+2.10σ)' },
            when: { period: '2026-12', summary: '2026-12-05' },
            systemDynamics: { loopCode: 'R1', loopName: 'Statutory & Legislative Escalation Loop' },
          },
        ],
      },
    },
  }, '2026-12-05T10:00:00Z');

  assert.equal(groups.Telemetry_Policy_4W_Diagnosis.find(r => r[2] === 'System Dynamics problems identified')[3], 3);
  assert.equal(groups.Telemetry_Policy_4W_Diagnosis.find(r => r[2] === 'Cluster Stress — Fiscal & Economic')[3], 68);
  const probRow = groups.Telemetry_Policy_4W_Diagnosis.find(r => r[2].includes('R1'));
  assert.ok(probRow);
  assert.equal(probRow[3], 2.1);
  assert.ok(probRow[7].includes('WHAT: Statistical surge (+2.10σ)'));
  assert.equal(groups.Telemetry_Policy_Admin.find(r => r[2].includes('Tracked Statutory'))[8], 'Veritas Zimbabwe + Zimbabwe Policy RSS Network');
});

test('Master Codebook tabs and Telemetry_Policy_Named_Problems define all elements, units, ministries, councils and problem rules', () => {
  const groups = buildTelemetryGroups({
    policyAdmin: {
      available: true,
      updatedAt: '2026-12-05T12:00:00Z',
      summary: { status: 'healthy', trackedSignals: 187, activeMinistries: 17, anomalyCount: 1, missingDataCount: 2 },
      diagnostics: [],
      diagnosis: null,
      namedProblems: {
        national: {
          method: 'deterministic_empirical_problem_naming_v1',
          generatedAt: '2026-12-05T12:00:00Z',
          honestSummary: 'Identified 2 empirically grounded problems.',
          counts: { problemsNamed: 2 },
          problems: [
            {
              rank: 1,
              code: 'FISCAL_TAX_TARIFF_CHURN',
              name: 'Finance — Tax, Customs & Fiscal Policy Churn',
              severity: 'CRITICAL',
              priorityScore: 98,
              loopCode: 'R1',
              evidenceCount: 11,
              sharePct: 18.5,
              who: 'Finance, Economic Development and Investment Promotion',
              where: 'National',
              when: '2026-12-01 to 2026-12-05',
              diagnosis: '11 empirical signals point to tax, customs & fiscal policy churn.',
              lineage: 'Proxy / Estimate (Live Policy RSS)',
              evidence: [{ title: 'Three Suspect Issues Hiding Inside The 2027 Budget' }],
            },
          ],
        },
        byMinistry: [
          {
            ministry: 'Local Government, Public Works and National Housing',
            problems: [
              {
                rank: 1,
                code: 'BLIND_SPOT_OAG_AUDIT',
                name: 'Local Government — Unreported OAG Local Authorities Audit Compliance Share',
                severity: 'HIGH',
                priorityScore: 86,
                loopCode: 'D1',
                evidenceCount: 0,
                sharePct: 0,
                where: 'Provinces & 92 Local Authorities',
                when: '2026-12',
                diagnosis: 'OAG audit share unreported.',
                lineage: 'Reporting Blind Spot (Null Preserved)',
                evidence: [],
              },
            ],
          },
        ],
      },
    },
  }, '2026-12-05T12:00:00Z');

  assert.equal(Object.keys(groups).length, 24);
  // Verbatim alignment with Executive Summary & Framework Overview
  assert.ok(groups.Codebook_Elements_Units.some(r => r[2].includes('PILLAR IV')));
  assert.ok(groups.Codebook_Elements_Units.some(r => r[2].includes('IEFR — Informal Extraction Friction Ratio') && r[4] === 'Ratio'));
  assert.ok(groups.Codebook_Elements_Units.some(r => r[2].includes('RSR — Resource Securitization Ratio')));
  assert.ok(groups.Codebook_Elements_Units.some(r => r[2].includes('CLP — Coercive Logistical Penetration')));
  assert.ok(groups.Codebook_Elements_Units.some(r => r[2].includes('Phi (Φ)') && r[7].includes('Φ_base / (1 + λ * C_t)')));
  assert.ok(groups.Codebook_Elements_Units.some(r => r[2].includes('Yp (praxis)') && r[7].includes('(R * A) / (P + I + C)')));
  assert.ok(groups.Codebook_Elements_Units.some(r => r[2].includes('[Workbook Tab] Telemetry_Policy_Named_Problems')));
  assert.ok(groups.Codebook_Elements_Units.some(r => r[2].includes('[Abbreviation] IEFR — Informal Extraction Friction Ratio')));
  assert.ok(groups.Codebook_Elements_Units.some(r => r[2].includes('[Abbreviation] ZIMRA — Zimbabwe Revenue Authority')));
  assert.ok(groups.Codebook_Elements_Units.some(r => r[2].includes('[Abbreviation] 4W — WHO · WHERE · WHAT · WHEN Diagnostic Framework')));
  assert.ok(groups.Codebook_Elements_Units.some(r => r[2].includes('[Abbreviation] BBD — Baker, Bloom, and Davis Methodology')));

  // Institutional hierarchy: 22 ministries, operating units, provinces, councils
  assert.ok(groups.Codebook_Ministries_Units.some(r => r[2].includes('[Tier 2 Ministry] Finance, Economic Development')));
  assert.ok(groups.Codebook_Ministries_Units.some(r => r[2].includes('ZIMRA (Revenue & Customs Authority)')));
  assert.ok(groups.Codebook_Ministries_Units.some(r => r[2].includes('[Tier 4 Province] Bulawayo Metropolitan')));
  assert.ok(groups.Codebook_Ministries_Units.some(r => r[2].includes('City of Harare')));

  // Problem taxonomy codebook (17 themes + 3 structural + 1 guard)
  assert.equal(groups.Codebook_Problem_Taxonomy.length, 21);
  assert.ok(groups.Codebook_Problem_Taxonomy.some(r => r[2].includes('BLIND_SPOT_DEVOLUTION')));
  assert.ok(groups.Codebook_Problem_Taxonomy.some(r => r[2].includes('Publisher-Suffix Stripping')));

  // Live named problems tab
  assert.equal(groups.Telemetry_Policy_Named_Problems.find(r => r[2].includes('Tier 1 National'))[3], 2);
  assert.ok(groups.Telemetry_Policy_Named_Problems.some(r => r[2].includes('Tax, Customs & Fiscal Policy Churn') && r[3] === 11));
  assert.ok(groups.Telemetry_Policy_Named_Problems.some(r => r[2].includes('Unreported OAG Local Authorities')));
});


