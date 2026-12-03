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
