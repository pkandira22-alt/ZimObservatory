import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { readFileSync, rmSync } from 'node:fs';
import {
  getAcledConfigStatus,
  syncAcledZimbabweEvents,
  aggregateAcledEventsToDailySeries,
  buildAcledProtestsForecastTarget,
  resetAcledTokenCacheForTests,
} from '../src/lib/acled-ingestor.js';
import {
  validatePrimaryDisclosureUrl,
  parseD1PrimaryDisclosurePayload,
  fetchD1PrimaryDisclosureStatus,
} from '../src/lib/d1-primary-ingestor.js';

test('getAcledConfigStatus detects auth modes without exposing secret values', () => {
  assert.deepEqual(getAcledConfigStatus({}), { configured: false, authMode: 'unconfigured' });
  assert.deepEqual(
    getAcledConfigStatus({ ACLED_RESEARCH_EMAIL: 'researcher@uni.ac.zw', ACLED_RESEARCH_PASSWORD: 'secret' }),
    { configured: true, authMode: 'oauth_password' }
  );
  assert.deepEqual(
    getAcledConfigStatus({ ACLED_EMAIL: 'analyst@example.org', ACLED_PASSWORD: 'secret' }),
    { configured: true, authMode: 'oauth_password' }
  );
  assert.deepEqual(
    getAcledConfigStatus({ ACLED_ACCESS_TOKEN: 'tok_1234567890123' }),
    { configured: true, authMode: 'oauth_access_token' }
  );
  assert.deepEqual(
    getAcledConfigStatus({ ACLED_EMAIL: 'analyst@example.org', ACLED_API_KEY: 'legacy_key' }),
    { configured: true, authMode: 'legacy_api_key' }
  );
});

test('syncAcledZimbabweEvents returns credentials_required honestly when unconfigured', async () => {
  const tmpFile = path.join(os.tmpdir(), `acled_unconf_${Date.now()}.json`);
  try {
    const res = await syncAcledZimbabweEvents({ repoPath: tmpFile, env: {} });
    assert.equal(res.configured, false);
    assert.equal(res.status, 'credentials_required');
    assert.equal(res.series.length, 0);
  } finally {
    rmSync(tmpFile, { force: true });
  }
});

test('syncAcledZimbabweEvents executes OAuth 2.0 Bearer flow and never writes tokens to disk', async () => {
  resetAcledTokenCacheForTests();
  const tmpFile = path.join(os.tmpdir(), `acled_oauth_${Date.now()}.json`);
  const calls = [];
  const mockFetch = async (url, opts = {}) => {
    calls.push({ url: String(url), method: opts.method || 'GET', auth: opts.headers?.Authorization || null });
    if (String(url).includes('/oauth/token')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'secret_bearer_token_abc123', refresh_token: 'secret_refresh_xyz', expires_in: 86400 }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: [
          { event_date: '2026-12-09', event_type: 'Protests', admin1: 'Harare', fatalities: '0' },
          { event_date: '2026-12-10', event_type: 'Riots', admin1: 'Bulawayo', fatalities: '1' },
          { event_date: '2026-12-10', event_type: 'Violence against civilians', admin1: 'Harare', fatalities: '0' },
        ],
      }),
    };
  };

  try {
    const res = await syncAcledZimbabweEvents({
      repoPath: tmpFile,
      lookbackDays: 30,
      env: { ACLED_EMAIL: 'researcher@example.org', ACLED_PASSWORD: 'my-secret-password' },
      fetchImpl: mockFetch,
    });
    assert.equal(res.configured, true);
    assert.equal(res.authMode, 'oauth_password');
    assert.equal(res.status, 'live');
    assert.equal(res.fetchedCount, 3);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].method, 'POST');
    assert.equal(calls[1].auth, 'Bearer secret_bearer_token_abc123');

    const persistedRaw = readFileSync(tmpFile, 'utf8');
    assert.ok(!persistedRaw.includes('secret_bearer_token_abc123'));
    assert.ok(!persistedRaw.includes('my-secret-password'));
  } finally {
    rmSync(tmpFile, { force: true });
    resetAcledTokenCacheForTests();
  }
});

test('aggregateAcledEventsToDailySeries fills zero-event days continuously and buildAcledProtestsForecastTarget evaluates weekly rolling CV', () => {
  const events = [];
  for (let i = 0; i < 168; i++) {
    const dt = new Date(Date.UTC(2026, 5, 1 + i)).toISOString().slice(0, 10);
    const week = Math.floor(i / 7);
    const count = (week % 2 === 0) ? 2 : 5;
    for (let k = 0; k < count; k++) {
      events.push({
        event_date: dt,
        event_type: k === 0 ? 'Protests' : 'Riots',
        admin1: 'Harare',
        fatalities: 0,
      });
    }
  }
  const daily = aggregateAcledEventsToDailySeries(events);
  assert.equal(daily.length, 168);

  const target = buildAcledProtestsForecastTarget({
    configured: true,
    authMode: 'oauth_password',
    series: daily,
  });
  assert.equal(target.id, 'acled_protests');
  assert.equal(target.observedWeeks, 24);
  assert.ok(['validated_candidate', 'baseline_only'].includes(target.status));
  assert.ok(target.forecast && Number.isFinite(target.forecast.value));
  assert.ok(Array.isArray(target.forecast.interval80));
  assert.ok(Number.isFinite(target.spikeProbability));
});

test('validatePrimaryDisclosureUrl enforces HTTPS and blocks SSRF private/loopback/metadata addresses', () => {
  assert.equal(validatePrimaryDisclosureUrl('https://auditorgeneral.gov.zw/api/disclosures.json').valid, true);
  assert.equal(validatePrimaryDisclosureUrl('http://auditorgeneral.gov.zw/api/disclosures.json').valid, false);
  assert.equal(validatePrimaryDisclosureUrl('https://127.0.0.1/secret').valid, false);
  assert.equal(validatePrimaryDisclosureUrl('https://localhost:3000/api/health').valid, false);
  assert.equal(validatePrimaryDisclosureUrl('https://169.254.169.254/latest/meta-data/').valid, false);
  assert.equal(validatePrimaryDisclosureUrl('https://10.0.0.5/internal').valid, false);
  assert.equal(validatePrimaryDisclosureUrl('https://192.168.1.10/data.json').valid, false);
  assert.equal(validatePrimaryDisclosureUrl('https://172.16.4.2/data.json').valid, false);
  assert.equal(validatePrimaryDisclosureUrl('https://user:pass@example.org/data.json').valid, false);
});

test('fetchD1PrimaryDisclosureStatus preserves null when unconfigured and parses explicit primary ratios without imputing missing cells', async () => {
  const unconf = await fetchD1PrimaryDisclosureStatus({ env: {} });
  assert.equal(unconf.configured, false);
  assert.equal(unconf.status, 'null_preserved_unconfigured');
  assert.equal(unconf.d1_columns.devolution_transfer_ratio, null);
  assert.equal(unconf.d1_columns.oag_audit_compliance_share, null);

  const parsed = parseD1PrimaryDisclosurePayload({
    records: [
      { period: '2026-Q1', entity: 'Harare', devolution_transfer_ratio: 62, oag_audit_compliance_share: null },
      { period: '2026-Q2', entity: 'Bulawayo', devolution_transfer_ratio: 0.78, oag_audit_compliance_share: 0.45 },
    ],
  });
  assert.equal(parsed.record_count, 2);
  assert.equal(parsed.devolution_observed_count, 2);
  assert.equal(parsed.oag_compliance_observed_count, 1);
  assert.equal(parsed.devolution_transfer_ratio, 0.7);
  assert.equal(parsed.oag_audit_compliance_share, 0.45);
});
