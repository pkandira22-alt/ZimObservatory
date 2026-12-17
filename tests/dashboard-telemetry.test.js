import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  computeProxyCivicResistanceR,
  computeSaturatedPraxisYieldPct,
} from '../src/lib/model-calibration.js';
import { computeRegimeDurability } from '../src/lib/regime-durability.js';

const LIVE_MACRO_SOURCES_STUB = new Set(['world_bank_v2', 'imf_world_bank_rbz_live', 'world_bank_imf_live']);

function extract(source, start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first);
  assert.ok(first >= 0 && last > first);
  return source.slice(first, last);
}

test('home timeline trends exclude illustrative seeds and require two recorded days', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const code = extract(html, 'function liveTimelineChanges(', 'function renderDualEngineTelemetry(')
    + extract(html, 'function isLiveTimelineEntry(', 'function getTimelineEntrySourceLabel(');
  const changes = runInNewContext(`${code}; liveTimelineChanges`, {});
  const seed = { date: '2026-01-01', phi: 90, markov_crisis_prob: 5 };
  const first = { date: '2026-01-02', phi: 10, markov_crisis_prob: 20, social_volume: 10 };
  const latest = { date: '2026-01-03', phi: 8, markov_crisis_prob: 22, data_mode: 'live' };
  assert.equal(changes([seed, first]), null);
  const result = changes([seed, first, latest]);
  assert.equal(result.count, 2);
  assert.equal(result.firstDate, first.date);
  assert.equal(result.phi, -2);
  assert.equal(result.risk, 2);
});

test('home trajectory includes saved macro and Treasury values in each chart mode', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const code = extract(html, 'let lastDualEngineTimeline = [];', 'async function refreshDualEngineTelemetry(');
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      checked: true, value: id === 'dualEngineChartTypeSelect' ? 'line' : '',
      style: {}, listeners: {}, getContext: () => ({}),
      addEventListener(type, callback) { this.listeners[type] = callback; }
    });
    return elements.get(id);
  };
  let chart;
  class Chart {
    constructor(_context, config) {
      this.data = config.data;
      this.options = config.options;
      chart = this;
    }
    update() {}
    destroy() {}
    setDatasetVisibility(index, visible) { this.data.datasets[index].hidden = !visible; }
  }
  const { update, init } = runInNewContext(`${code}; ({ update: updateDualEngineChart, init: initDualEngineChartControls })`, {
    document: { getElementById: element }, Chart, dualEngineChart: null,
    isLiveTimelineEntry: entry => entry.data_mode === 'live',
    getTimelineEntrySourceLabel: () => 'source',
    highlightDualEngineLogRow() {}
  });
  init();
  const entries = [
    { date: '2026-01-01', phi: 50, markov_crisis_prob: 20, macro_volatility_proxy: 30, treasury_friction: 41 },
    { date: '2026-01-02', phi: 45, markov_crisis_prob: 25, macro_volatility_proxy: 35, structural_phi: 145, data_mode: 'live' }
  ];
  update(entries);
  assert.deepEqual(Array.from(chart.data.datasets[4].data), [30, 35]);
  assert.deepEqual(Array.from(chart.data.datasets[5].data), [41, null]);
  assert.deepEqual(Array.from(chart.data.datasets[6].data), [null, 145]);
  assert.equal(chart.data.datasets[6].yAxisID, 'structural');
  assert.equal(chart.options.scales.structural.max, undefined);
  update([{ ...entries[1], treasury_friction: 42 }]);
  assert.deepEqual(Array.from(chart.data.datasets[5].data), [42]);
  element('dualEngineToggleTreasury').checked = false;
  element('dualEngineToggleTreasury').listeners.change({ target: element('dualEngineToggleTreasury') });
  assert.equal(chart.data.datasets[5].hidden, true);

  element('dualEngineToggleTreasury').checked = true;
  element('dualEngineChartTypeSelect').value = 'radar';
  update(entries);
  assert.equal(element('dualEngineToggleStructural').disabled, true);
  assert.equal(chart.data.labels[5], 'Treasury Fiscal Risk (Ftreas)');
  assert.equal(chart.data.datasets[0].data[5], null);
  assert.equal(chart.data.datasets[1].data[5], 41);
  element('dualEngineToggleMacro').checked = false;
  element('dualEngineToggleMacro').listeners.change({ target: element('dualEngineToggleMacro') });
  assert.equal(chart.data.labels.includes('Macro Stress Proxy'), false);

  element('dualEngineChartTypeSelect').value = 'bar';
  update(entries);
  assert.equal(element('dualEngineToggleStructural').disabled, false);
  assert.equal(chart.data.datasets[4].hidden, true);
  assert.deepEqual(Array.from(chart.data.datasets[5].data), [41, null]);
});

test('home daily log shows recorded Treasury values and missing values', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const code = extract(html, 'function renderDualEngineTimelineRows()', 'function buildIndexSummaryBriefing(');
  const node = () => ({
    children: [], style: {}, dataset: {}, textContent: '',
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; }
  });
  const elements = new Map();
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, node());
      return elements.get(id);
    },
    createElement: node
  };
  const window = { __latestDualEngineTimeline: { fsiAvailable: true, timeline: [
    { date: '2026-01-01', phi: 50, markov_crisis_prob: 20, treasury_friction: 51.25, structural_phi: 42, structural_phi_updated_at: '2026-01-01T10:00:00Z' },
    { date: '2026-01-02', phi: 45, markov_crisis_prob: 25 }
  ] } };
  const render = runInNewContext(`${code}; renderDualEngineTimelineRows`, {
    document, window, updateDualEngineChart() {}, isLiveTimelineEntry: () => false,
    isEmpiricalArchiveEntry: () => false,
    getTimelineEntrySourceLabel: () => 'seed', getDualEngineSignals: () => []
  });
  render();
  const rows = elements.get('dualEngineTimeline').children;
  assert.equal(rows[0].children[3].textContent, '—');
  assert.equal(rows[1].children[3].textContent, '42.00');
  assert.match(rows[1].children[3].title, /2026-01-01T10:00:00Z/);
  assert.equal(rows[0].children[7].textContent, '—');
  assert.equal(rows[1].children[7].textContent, '51.25');
  assert.match(html, /<th>Treasury \(F<sub>treas<\/sub>\)<\/th>/);
  window.__latestDualEngineTimeline.timeline = [];
  render();
  assert.equal(elements.get('dualEngineTimeline').children[0].children[0].colSpan, 11);
});

test('daily snapshot records structural model separately and preserves it when calculation fails', async () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const code = extract(source, 'async function refreshDualEngineTimelineDataInternal(', "\napp.get('/api/auth/me'");
  const mergeCode = extract(source, 'function mergeSnapshotEntryFields(', '\nfunction readRepoDailySnapshots(');
  const today = new Date().toISOString().slice(0, 10);
  const timeline = [{ date: today, phi: 20, markov_crisis_prob: 30 }];
  const writes = [];
  let fail = false;
  let structuralPhi = 45;
  const warnings = [];
  const context = {
    TELEMETRY_TIMELINE: timeline, TIMELINE_WINDOW_DAYS: 30, treasuryCache: {},
    readVerifiedTreasuryCache: () => null,
    fetchMinistryOfFinanceTracker: async () => ({ status: 'unavailable' }),
    getSocialHashtagTrends: async () => ({ available: true, hashtags: [], scannedPosts: 5 }),
    fetchLayer2MacroTelemetry: async () => null,
    fetchSemanticHansardTelemetry: async () => null,
    fetchOagPrazAuditTelemetry: async () => null,
    hydratePersistedTimelineOnce: async () => {},
    gatherLiveModelAndStructuralInputs: async () => { if (fail) throw new Error('model offline'); return {}; },
    computeLiveModelParameters: () => ({ available: true, updatedAt: `${today}T10:00:00Z`, derived: { phi: structuralPhi } }),
    computeBayesianPosterior: () => 10, computeMarkovPathProjection: () => 20,
    computeMacroStressProxy: () => null, stateForPhi: () => 'state',
    writeLocalDailySnapshotFallback: entry => { writes.push(entry); return true; },
    getDualEngineTimelineResponse: () => ({ timeline }),
    latestHansardStatus: null, latestTreasuryStatus: null, latestAuditOversightStatus: null,
    latestFsiInputs: null, latestDualEngineInputs: null, timelineBaselineDate: null,
    timelineBaseline: null, lastPersistedSnapshotSignature: null,
    console: { warn: (...args) => warnings.push(args) }
  };
  const refresh = runInNewContext(`${mergeCode}\n${code}; refreshDualEngineTimelineDataInternal`, context);
  await refresh();
  assert.equal(writes[0].structural_phi, 45);
  assert.equal(writes[0].phi, 10);
  assert.equal(writes[0].structural_phi_updated_at, `${today}T10:00:00Z`);
  structuralPhi = 46;
  await refresh();
  assert.equal(writes[1].structural_phi, 46);
  fail = true;
  await refresh();
  assert.equal(timeline[0].structural_phi, 46);
  assert.equal(timeline[0].structural_phi_updated_at, `${today}T10:00:00Z`);
  assert.match(warnings[0][0], /Structural durability refresh failed/);
});

test('home timeline shows sample freshness and stops treating delayed samples as current', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const code = extract(html, 'let dualEngineFreshnessTimer = null;', 'function getTimelineEntrySourceLabel(');
  const elements = new Map();
  const node = () => ({ textContent: '', style: {}, replaceChildren() {}, append() {} });
  const warnings = [];
  const highlights = [];
  let delayed;
  const context = {
    document: {
      getElementById: id => {
        if (!elements.has(id)) elements.set(id, node());
        return elements.get(id);
      },
      createElement: node
    },
    window: {},
    setTimeout: callback => { delayed = callback; return 1; },
    clearTimeout() {},
    updateDualEngineWarnings: (...args) => warnings.push(args),
    updateLiveTelemetryHighlights: patch => highlights.push(patch),
    renderLegislativeTracker() {}, renderTreasuryTracker() {},
    syncResearchPillarsFromTelemetry() {}, renderDualEngineTimelineRows() {}
  };
  const render = runInNewContext(`${code}; renderDualEngineTelemetry`, context);
  const report = {
    timeline: [{ date: '2026-01-01', phi: 5, markov_crisis_prob: 25, social_volume: 8 }],
    inputStatus: 'updated',
    latestInputs: { updated_at: new Date().toISOString(), social_volume: 8 },
    treasuryStatus: { status: 'available', score: 1, sources: [{}] }
  };
  render(report, 'https://example.test');
  assert.match(elements.get('dualEngineStatus').textContent, /example\.test.*Social aggregate/);
  assert.equal(warnings.at(-1)[1], true);
  assert.equal(highlights.at(-1).socialLive, true);
  delayed();
  assert.match(elements.get('dualEngineStatus').textContent, /stale/);
  assert.equal(warnings.at(-1)[1], false);
  assert.equal(highlights.at(-1).socialLive, false);

  report.latestInputs.updated_at = new Date(Date.now() - 301000).toISOString();
  render(report, 'https://example.test');
  assert.match(elements.get('dualEngineStatus').textContent, /sample stale/);
  assert.equal(warnings.at(-1)[1], false);
  assert.equal(highlights.at(-1).socialLive, false);
  report.latestInputs.updated_at = 'invalid';
  render(report, 'https://example.test');
  assert.match(elements.get('dualEngineStatus').textContent, /time invalid/);
  report.inputStatus = 'awaiting_social_sample';
  report.timeline = [{ date: '2026-01-01', phi: 90, markov_crisis_prob: 5 }];
  render(report, 'https://example.test');
  assert.equal(elements.get('home-kpi-phi').textContent, '--');
  assert.equal(elements.get('home-kpi-markov').textContent, '--');
});

test('home timeline API failure marks old readings stale and refresh retries after completion', async () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const refreshCode = extract(html, 'async function refreshDualEngineTelemetry(', 'let telemetryEventSource = null;');
  const status = { textContent: 'Previously current' };
  const warnings = [];
  const highlights = [];
  const refresh = runInNewContext(`${refreshCode}; refreshDualEngineTelemetry`, {
    getTimelineApiCandidates: () => ['https://example.test/api/timeline'],
    fetch: async () => { throw new Error('offline'); },
    AbortController, setTimeout, clearTimeout,
    dualEngineLastStatus: 'Timeline: https://example.test', dualEngineFreshnessTimer: null,
    document: { getElementById: () => status },
    updateDualEngineWarnings: (...args) => warnings.push(args),
    updateLiveTelemetryHighlights: patch => highlights.push(patch)
  });
  assert.equal(await refresh(), false);
  assert.match(status.textContent, /unavailable.*stale.*Retrying/);
  assert.equal(warnings.at(-1)[1], false);
  assert.equal(highlights.at(-1).socialLive, false);

  const syncCode = extract(html, 'async function syncTimelineAndSocialTelemetry()', 'let latestLandPortalPayload');
  let resolveRefresh;
  const pending = new Promise(resolve => { resolveRefresh = resolve; });
  const timers = [];
  const sync = runInNewContext(`${syncCode}; syncTimelineAndSocialTelemetry`, {
    refreshDualEngineTelemetry: () => pending,
    refreshLiveSocialTelemetry: async () => {},
    setTimeout: (callback, delay) => timers.push({ callback, delay })
  });
  const syncing = sync();
  assert.equal(timers.length, 0);
  resolveRefresh({ hasYoutube: true });
  await syncing;
  assert.equal(timers.length, 1);
  assert.equal(timers[0].delay, 60000);
});

test('home timeline uses HTTP results rather than forecast-stream timelines', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const code = extract(html, 'function handleStreamTelemetryPacket(', 'function initSseTelemetryFallback(');
  let renders = 0;
  const handle = runInNewContext(`${code}; handleStreamTelemetryPacket`, {
    renderDualEngineTelemetry: () => { renders++; },
    liveModelSyncEnabled: false,
    document: { getElementById: () => null }
  });
  handle({ type: 'trending_telemetry', dualEngineTimeline: { timeline: [] } });
  assert.equal(renders, 0);
});

test('hero telemetry highlights render values only when their live feeds provide data', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const code = extract(html, 'const liveTelemetryHighlights = {', 'function mergeSurveyWhistleblowerReports(');
  const elements = new Map(
    ['hscOagLeakage', 'hscCrisisRisk', 'hscDurability', 'hscPraxisYield', 'hscLiveStatus']
      .map(id => [id, { textContent: '' }])
  );
  const update = runInNewContext(`${code}; updateLiveTelemetryHighlights`, {
    document: { getElementById: id => elements.get(id) }
  });

  update({ oagTotalUsdM: 614, oagCount: 7 });
  update({ socialLive: true, phi: 5, crisisRisk: 19.1 });
  update({ structuralPhi: 48.2 });
  update({ praxisYield: 0.91, responseCount: 14 });
  assert.equal(elements.get('hscOagLeakage').textContent, '$614.0M');
  assert.equal(elements.get('hscCrisisRisk').textContent, '19.1%');
  assert.equal(elements.get('hscDurability').textContent, 'Φ 48.2');
  assert.equal(elements.get('hscPraxisYield').textContent, '0.91');
  assert.equal(elements.get('hscLiveStatus').textContent, 'Telemetry values available: 4/4 highlights. -- means awaiting data.');

  update({ socialLive: false });
  assert.equal(elements.get('hscCrisisRisk').textContent, '--');
  assert.equal(elements.get('hscDurability').textContent, 'Φ 48.2');
  assert.equal(elements.get('hscLiveStatus').textContent, 'Telemetry values available: 3/4 highlights. -- means awaiting data.');
  update({ structuralPhi: null });
  assert.equal(elements.get('hscDurability').textContent, '--');
  assert.equal(elements.get('hscLiveStatus').textContent, 'Telemetry values available: 2/4 highlights. -- means awaiting data.');
});

test('hero structural durability follows the model endpoint and clears on failure', async () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const highlightsCode = extract(html, 'const liveTelemetryHighlights = {', 'function mergeSurveyWhistleblowerReports(');
  const fetchCode = extract(html, 'async function fetchLiveModelParameters(', 'function runPredictiveLoop(');
  const elements = new Map(
    ['hscOagLeakage', 'hscCrisisRisk', 'hscDurability', 'hscPraxisYield', 'hscLiveStatus']
      .map(id => [id, { textContent: '' }])
  );
  let response = { available: true, parameters: {}, derived: { phi: 18.52 } };
  const context = {
    document: { getElementById: id => elements.get(id) },
    fetch: async () => ({ ok: true, json: async () => response }),
    apiEndpoint: path => path,
    lastLiveModelSyncMs: 0,
    structuralHighlightStreamConnected: false,
    applyLiveModelParametersPayload() {},
    console: { warn() {} }
  };
  const { update, fetchModel } = runInNewContext(
    `${highlightsCode}\n${fetchCode}\n({ update: updateLiveTelemetryHighlights, fetchModel: fetchLiveModelParameters })`,
    context
  );

  update({ socialLive: true, phi: 5, crisisRisk: 40 });
  assert.equal(elements.get('hscDurability').textContent, '--');
  await fetchModel();
  assert.equal(elements.get('hscDurability').textContent, 'Φ 18.5');
  update({ socialLive: true, phi: 8.85, crisisRisk: 45 });
  assert.equal(elements.get('hscDurability').textContent, 'Φ 18.5');
  response = { available: false, error: 'unavailable' };
  await fetchModel();
  assert.equal(elements.get('hscDurability').textContent, '--');
  response = { available: true, parameters: {}, derived: { phi: null } };
  await fetchModel();
  assert.equal(elements.get('hscDurability').textContent, '--');
});

test('structural highlight stream shares refreshes and reports failures without leaking survey data', async () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const code = extract(source, 'const structuralHighlightClients = new Set();', "app.get('/api/structural/provincial-telemetry'");
  const packets = [];
  let fetchCount = 0;
  let fail = false;
  const routes = {};
  const context = {
    app: { get: (path, handler) => { routes[path] = handler; } },
    gatherLiveModelAndStructuralInputs: async () => {
      fetchCount++;
      if (fail) throw new Error('feed failed');
      return {
        socialPayload: { available: true, updatedAt: '2026-12-05T09:00:00Z' },
        layer2Macro: { years: { Inflation: '2024' } },
        surveyTelemetry: { whistleblowerReports: [{ narrative: 'private' }] }
      };
    },
    computeLiveModelParameters: () => ({
      derived: { phi: 18.51 },
      updatedAt: '2026-12-05T09:01:00Z',
      macro: { source: 'world_bank_v2' }
    }),
    console: { warn() {} },
    setTimeout: () => ({ unref() {} }),
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {}
  };
  const helpers = runInNewContext(`${code}; ({ refreshStructuralHighlight, broadcastStructuralHighlight, structuralHighlightClients })`, context);
  const [first, second] = await Promise.all([helpers.refreshStructuralHighlight(), helpers.refreshStructuralHighlight()]);
  assert.equal(fetchCount, 1);
  assert.equal(first, second);
  assert.equal(first.phi, 18.51);
  assert.equal(first.social.updatedAt, '2026-12-05T09:00:00Z');
  assert.equal(first.macro.years.Inflation, '2024');
  assert.equal(JSON.stringify(first).includes('private'), false);

  helpers.structuralHighlightClients.add({ write: value => packets.push(value) });
  await helpers.broadcastStructuralHighlight();
  assert.match(packets.at(-1), /"status":"available"/);
  fail = true;
  await helpers.broadcastStructuralHighlight();
  assert.match(packets.at(-1), /"status":"unavailable"/);
});

test('structural highlight SSE delivers the same shared refresh to connected clients', async () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const code = extract(source, 'const structuralHighlightClients = new Set();', "app.get('/api/structural/provincial-telemetry'");
  const app = express();
  let fetchCount = 0;
  let resolveInputs;
  const pendingInputs = new Promise(resolve => { resolveInputs = resolve; });
  const context = {
    app,
    gatherLiveModelAndStructuralInputs: async () => { fetchCount++; return pendingInputs; },
    computeLiveModelParameters: () => ({ derived: { phi: 18.51 }, updatedAt: '2026-12-05T09:01:00Z', macro: { source: 'baseline' } }),
    console, setTimeout, clearTimeout, setInterval, clearInterval
  };
  runInNewContext(code, context);
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const url = `http://127.0.0.1:${server.address().port}/api/model/highlight-stream`;
  const controllers = [new AbortController(), new AbortController()];
  try {
    const responses = await Promise.all(controllers.map(controller => fetch(url, { signal: controller.signal })));
    assert.equal(fetchCount, 1);
    resolveInputs({ socialPayload: null, layer2Macro: null });
    const chunks = await Promise.all(responses.map(async response => {
      assert.match(response.headers.get('content-type'), /text\/event-stream/);
      const { value } = await response.body.getReader().read();
      return new TextDecoder().decode(value);
    }));
    for (const chunk of chunks) {
      assert.match(chunk, /event: model/);
      assert.match(chunk, /"phi":18\.51/);
    }
    assert.equal(fetchCount, 1);
  } finally {
    controllers.forEach(controller => controller.abort());
    await new Promise(resolve => server.close(resolve));
  }
});

test('streamed structural estimate keeps survey-only Praxis and marks disconnection', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const code = extract(html, 'let structuralHighlightStreamConnected = false;', 'function mergeSurveyWhistleblowerReports(');
  const elements = new Map(
    ['hscOagLeakage', 'hscCrisisRisk', 'hscDurability', 'hscDurabilityNote', 'hscPraxisYield', 'hscPraxisNote', 'hscLiveStatus']
      .map(id => [id, { textContent: '' }])
  );
  let stream;
  class EventSource {
    constructor() { stream = this; }
    addEventListener(_name, callback) { this.onmodel = callback; }
    close() {}
  }
  const context = {
    window: { EventSource, addEventListener() {} }, EventSource,
    document: { getElementById: id => elements.get(id) },
    apiEndpoint: path => path, setTimeout: () => 1, clearTimeout() {},
    console: { warn() {} }
  };
  const { init, update } = runInNewContext(`${code}; ({ init: initStructuralHighlightStream, update: updateLiveTelemetryHighlights })`, context);
  init();
  update({ praxisYield: null, responseCount: 0 });
  stream.onmodel({ data: JSON.stringify({
    status: 'available', phi: 18.51, calculatedAt: '2026-12-05T09:01:00Z',
    social: { available: true, updatedAt: '2026-12-05T09:00:00Z' },
    macro: { source: 'world_bank_v2', years: { Inflation: '2024' } }
  }) });
  assert.equal(elements.get('hscDurability').textContent, 'Φ 18.5');
  assert.match(elements.get('hscDurabilityNote').textContent, /Inflation: 2024/);
  assert.equal(elements.get('hscPraxisYield').textContent, '--');
  assert.equal(elements.get('hscPraxisNote').textContent, 'Awaiting valid survey responses');
  stream.onerror();
  assert.match(elements.get('hscDurabilityNote').textContent, /disconnected.*stale/);
  update({ praxisYield: null, surveyUnavailable: true });
  assert.equal(elements.get('hscPraxisNote').textContent, 'Survey unavailable; retrying');
});

test('survey polling retries after the initial sync fails', async () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const code = extract(html, 'async function syncExternalSheet(', 'function parseSurveyCsvRowsClient(');
  let timerCallback;
  let available = false;
  const patches = [];
  const received = [];
  const context = {
    liveSyncTimer: null,
    setInterval: callback => { timerCallback = callback; return 1; },
    document: { getElementById: id => id === 'sheetUrl' ? { value: 'https://docs.google.com/sheet' } : null },
    resolveSurveyCsvUrl: url => url,
    localStorage: { setItem() {} },
    DEFAULT_SURVEY_SHEET_URL: 'https://docs.google.com/sheet',
    DEFAULT_SURVEY_PUBLISHED_KEY: 'test',
    URLSearchParams, Date,
    hasLocalSurveyOverride: false,
    updateLiveTelemetryHighlights: patch => patches.push(patch),
    apiEndpoint: path => path,
    fetch: async url => url.startsWith('/api/')
      ? { ok: available, json: async () => ({ connected: true, responseCount: 1, praxisYield: 0.9 }) }
      : { ok: false, status: 503 },
    applyParsedSurveyResult: data => received.push(data),
    console: { warn() {} }
  };
  const sync = runInNewContext(`${code}; syncExternalSheet`, context);
  await sync(true);
  assert.equal(patches.at(-1).surveyUnavailable, true);
  assert.equal(typeof timerCallback, 'function');
  available = true;
  await timerCallback();
  assert.equal(received[0].praxisYield, 0.9);
});

test('systemic monitor refreshes after completion, avoids overlaps, and retries failures', async () => {
  const html = readFileSync(new URL('../systemic-risk.html', import.meta.url), 'utf8');
  const code = extract(html, 'let timelineRefreshTimer = null;', 'function getTimelineApiCandidates()');
  const elements = new Map(['backend-status', 'timeline-freshness', 'kpi-structural-note'].map(id => [id, { textContent: '' }]));
  let resolveRefresh;
  let calls = 0;
  let timer;
  let delay;
  let fail = false;
  const context = {
    document: { getElementById: id => elements.get(id) },
    window: {},
    fetchTimelineData: () => {
      calls++;
      return fail ? Promise.reject(new Error('offline')) : new Promise(resolve => { resolveRefresh = resolve; });
    },
    setTimeout: (callback, ms) => { timer = callback; delay = ms; return 1; },
    clearTimeout() {},
    console: { warn() {} }
  };
  const monitor = runInNewContext(`${code}; ({ start: startSystemicMonitor, refresh: refreshSystemicMonitor, stop: stopSystemicMonitor })`, context);
  monitor.start();
  await monitor.refresh();
  assert.equal(calls, 1);
  resolveRefresh();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(delay, 60000);
  fail = true;
  await timer();
  assert.equal(calls, 2);
  assert.match(elements.get('timeline-freshness').textContent, /stale.*Retrying/);
  assert.equal(delay, 60000);
  monitor.stop();
  await timer();
  assert.equal(calls, 2);
});

test('systemic structural stream displays model estimate separately and marks stale or unavailable data', () => {
  const html = readFileSync(new URL('../systemic-risk.html', import.meta.url), 'utf8');
  const code = extract(html, 'let timelineRefreshTimer = null;', 'function getTimelineApiCandidates()');
  const elements = new Map(['kpi-structural-phi', 'kpi-structural-note', 'kpi-phi'].map(id => [id, { textContent: '' }]));
  elements.get('kpi-phi').textContent = '5.00';
  let stream;
  let staleCallback;
  class EventSource {
    constructor(url) { this.url = url; stream = this; }
    addEventListener(_name, callback) { this.onmodel = callback; }
    close() { this.closed = true; }
  }
  const context = {
    document: { getElementById: id => elements.get(id) },
    window: { EventSource }, EventSource, URL,
    getTimelineApiCandidates: () => ['https://backend.example/api/timeline'],
    setTimeout: callback => { staleCallback = callback; return 1; },
    clearTimeout() {}, console: { warn() {} }
  };
  const monitor = runInNewContext(`${code}; ({ start: startStructuralMonitor, stop: stopSystemicMonitor })`, context);
  monitor.start();
  assert.equal(stream.url, 'https://backend.example/api/model/highlight-stream');
  stream.onmodel({ data: JSON.stringify({
    status: 'available', phi: 18.51, calculatedAt: '2026-12-05T09:01:00Z',
    social: { available: true, updatedAt: '2026-12-05T09:00:00Z' },
    macro: { source: 'world_bank_v2', years: { Inflation: '2024' } }
  }) });
  assert.equal(elements.get('kpi-structural-phi').textContent, '18.51');
  assert.equal(elements.get('kpi-phi').textContent, '5.00');
  assert.match(elements.get('kpi-structural-note').textContent, /backend\.example.*Inflation: 2024.*proxies/);
  staleCallback();
  assert.match(elements.get('kpi-structural-note').textContent, /stale/);
  stream.onerror();
  assert.match(elements.get('kpi-structural-note').textContent, /disconnected.*stale/);
  stream.onmodel({ data: '{"status":"unavailable"}' });
  assert.equal(elements.get('kpi-structural-phi').textContent, '--');
  assert.match(elements.get('kpi-structural-note').textContent, /unavailable/);
  monitor.stop();
  assert.equal(stream.closed, true);
});

test('trajectory covers calendar days without inventing missing readings', () => {
  const html = readFileSync(new URL('../systemic-risk.html', import.meta.url), 'utf8');
  const code = extract(html, 'function normalizeRollingTimeline(', '        function renderChart(');
  const normalize = runInNewContext(`${code}; normalizeRollingTimeline`, { Date });
  const timeline = normalize([
    { date: '2026-11-20', phi: 30, social_volume: 4 },
    { date: '2026-11-22', phi: 31, social_volume: 5 },
  ], 5, new Date('2026-11-23T12:00:00Z'));

  assert.deepEqual(Array.from(timeline, entry => entry.date), [
    '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23',
  ]);
  assert.equal(timeline[1].phi, 30);
  assert.equal(timeline[3].phi, 31);
  assert.equal(timeline[2].phi, undefined);
  assert.equal(timeline[4].phi, undefined);
});

test('stale and irrelevant posts do not contribute to fresh social metrics', async () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const code = extract(source, 'async function getSocialHashtagTrendsInternal(', '\nconst LAYER2_MACRO_TTL_MS');
  const feeds = [
    { name: 'fresh', platform: 'Bluesky', posts: [
      { platform: 'Bluesky', text: 'relevant #Budget', createdAt: '2026-11-23T00:00:00Z' },
      { platform: 'Bluesky', text: 'unrelated #Sport', createdAt: '2026-11-23T00:00:00Z' },
    ] },
    { name: 'stale', platform: 'Mastodon', stale: true, error: 'feed unavailable', posts: [
      { platform: 'Mastodon', text: 'relevant #Budget', createdAt: '2026-11-22T00:00:00Z' },
    ] },
  ];
  const context = {
    SOCIAL_FEEDS: feeds, SOCIAL_CACHE_MS: 60000,
    SOCIAL_SOURCE_CACHE_MS: { x: 60000, youtube: 60000 },
    HASHTAG_REGEX: /#[A-Za-z]+/g, socialCache: {}, latestSocialTelemetry: null,
    getYouTubeApiKey: () => '', getXBearerToken: () => '',
    fetchSocialSource: async feed => feeds.find(result => result.name === feed.name)
      || { name: feed.name, platform: feed.platform, posts: [], failed: true },
    isModelRelevantSocialItem: text => text.startsWith('relevant'),
    isModelRelevantHashtag: () => true,
  };
  const collect = runInNewContext(`${code}; getSocialHashtagTrendsInternal`, context);
  const result = await collect();
  assert.equal(result.scannedPosts, 1);
  assert.equal(result.hashtags[0].mentions, 1);
  assert.equal(result.sources.find(feed => feed.name === 'stale').status, 'stale');
  assert.deepEqual(Array.from(result.sampledPlatforms), ['Bluesky']);
});

test('snapshot file preserves older days and refuses to overwrite corrupted history', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zimobservatory-snapshot-test-'));
  const filename = join(dir, 'daily_telemetry_snapshots.json');
  try {
    const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
    const code = extract(source, 'function readLocalDailySnapshotsFallback()', 'function mergePersistedSnapshotsIntoTimeline(');
    const context = {
      LOCAL_SNAPSHOTS_FALLBACK_PATH: filename,
      existsSync, readFileSync, writeFileSync, renameSync,
      console: { warn() {} },
    };
    const store = runInNewContext(`${code}; ({ read: readLocalDailySnapshotsFallback, write: writeLocalDailySnapshotFallback })`, context);
    for (let day = 1; day <= 31; day++) {
      assert.equal(store.write({ date: `2026-10-${String(day).padStart(2, '0')}`, social_volume: day }), true);
    }
    assert.equal(store.write({ date: '2026-10-31', social_volume: 99 }), true);
    const restartedStore = runInNewContext(`${code}; ({ read: readLocalDailySnapshotsFallback })`, context);
    const saved = restartedStore.read();
    assert.equal(saved.length, 31);
    assert.equal(saved[0].date, '2026-10-01');
    assert.equal(saved[30].social_volume, 99);

    writeFileSync(filename, '{invalid', 'utf8');
    assert.equal(store.write({ date: '2026-11-01', social_volume: 1 }), false);
    assert.equal(readFileSync(filename, 'utf8'), '{invalid');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('rolling illustrative baseline anchors to today with zero gap before live reading', () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const code = extract(source, 'const TIMELINE_WINDOW_DAYS = 30;', '\nconst TELEMETRY_TIMELINE = buildRollingSeedTimeline();');
  const buildRolling = runInNewContext(`${code}; buildRollingSeedTimeline`, { Date });
  const baseline = buildRolling(new Date('2026-11-23T12:00:00Z'));

  assert.equal(baseline.length, 30);
  assert.equal(baseline[0].date, '2026-10-25');
  assert.equal(baseline[baseline.length - 2].date, '2026-11-22');
  assert.equal(baseline[baseline.length - 1].date, '2026-11-23');
  assert.equal(baseline.every(entry => Number.isFinite(entry.phi) && Number.isFinite(entry.fsi)), true);
  assert.equal(baseline.every(entry => entry.social_volume === undefined), true);
});

test('CARTO map tile proxy enforces allowlisted styles, valid tile bounds, and secret redaction', () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const code = extract(source, 'const CARTO_TILE_STYLE_TEMPLATES =', '\nfunction cacheMapTile(');
  const helpers = runInNewContext(
    `${code}; ({ resolveCartoTileUpstreamUrl, redactSecretQueryParams })`,
    { Map, Object, Number, String, encodeURIComponent }
  );

  const valid = helpers.resolveCartoTileUpstreamUrl('voyager', '6', '37', '35', 'test_demo_key');
  assert.equal(valid.baseUrl, 'https://basemaps.cartocdn.com/rastertiles/voyager/6/37/35.png');
  assert.equal(valid.url, 'https://basemaps.cartocdn.com/rastertiles/voyager/6/37/35.png?key=test_demo_key');

  const keyless = helpers.resolveCartoTileUpstreamUrl('dark_all', '6', '37', '35', null);
  assert.equal(keyless.url, 'https://basemaps.cartocdn.com/dark_all/6/37/35.png');
  assert.equal(keyless.fallbackUrl, 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/6/35/37');

  const positron = helpers.resolveCartoTileUpstreamUrl('positron', '6', '37', '35', 'test_demo_key');
  assert.equal(positron.baseUrl, 'https://basemaps.cartocdn.com/light_all/6/37/35.png');
  assert.equal(positron.fallbackUrl, 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/6/35/37');

  assert.equal(helpers.resolveCartoTileUpstreamUrl('../evil', '6', '37', '35', 'k'), null);
  assert.equal(helpers.resolveCartoTileUpstreamUrl('voyager', '20', '0', '0', 'k'), null);
  assert.equal(helpers.resolveCartoTileUpstreamUrl('voyager', '6', '64', '35', 'k'), null);
  assert.equal(helpers.resolveCartoTileUpstreamUrl('voyager', '6', '-1', '35', 'k'), null);
  assert.equal(helpers.resolveCartoTileUpstreamUrl('voyager', '6', '37?host=x', '35', 'k'), null);

  assert.equal(
    helpers.redactSecretQueryParams('fetch failed https://basemaps.cartocdn.com/rastertiles/voyager/6/37/35.png?key=secret123&x=1'),
    'fetch failed https://basemaps.cartocdn.com/rastertiles/voyager/6/37/35.png?key=[REDACTED]&x=1'
  );
});

test('same-day snapshot merging preserves previously recorded metrics during transient upstream timeouts', () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const code = extract(source, 'function mergeSnapshotEntryFields(', '\nfunction readRepoDailySnapshots(');
  const mergeFields = runInNewContext(`${code}; mergeSnapshotEntryFields`, { Array, Number });

  const earlierToday = {
    date: '2026-11-23',
    phi: 22.5,
    markov_crisis_prob: 47.1,
    macro_volatility_proxy: 24.4,
    fsi: 56.2,
    warning_level: 'Accelerated Degradation',
    hansard_friction: 59.3,
    treasury_friction: 51.8,
    social_volume: 120,
    tracked_topics: [{ topic: 'Finance Bill', category: 'Bill Digests', friction: 62 }]
  };
  const transientPartial = {
    date: '2026-11-23',
    phi: 23.1,
    markov_crisis_prob: 46.8,
    social_volume: 135
  };

  const merged = mergeFields(earlierToday, transientPartial);
  assert.equal(merged.phi, 23.1);
  assert.equal(merged.social_volume, 135);
  assert.equal(merged.fsi, 56.2);
  assert.equal(merged.macro_volatility_proxy, 24.4);
  assert.equal(merged.hansard_friction, 59.3);
  assert.equal(merged.treasury_friction, 51.8);
  assert.equal(merged.warning_level, 'Accelerated Degradation');
  assert.equal(merged.tracked_topics.length, 1);

  assert.equal(source.includes('Durable history requires a configured persistent disk.'), false);
  const srHtml = readFileSync(new URL('../systemic-risk.html', import.meta.url), 'utf8');
  assert.equal(srHtml.includes('data.historyNote'), false);
});

test('expanded social telemetry dictionary captures political economy, economy, and politics while rejecting noise', () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const code = extract(source, 'const SOCIAL_NOISE_EXCLUDE_REGEX =', '\nfunction decodeXmlEntities(');
  const helpers = runInNewContext(`${code}; ({ isModelRelevantSocialItem, isModelRelevantHashtag })`, { Set, String });

  const relevantSamples = [
    'ZANU-PF politburo factionalism and 2030 succession debate',
    'RBZ monetary policy committee holds bank rate steady amid ZiG liquidity squeeze',
    'IMF Article IV arrears clearance and Paris Club sovereign debt restructuring',
    'PRAZ procurement audit flags rent-seeking, tenderpreneurs, and clientelism',
    'ZSE and VFEX market reaction to IMTT, PAYE, and corporate tax changes',
    'ARTUZ teachers and ZHDA doctors call stayaway over living wage',
    'Land barons, 99-year lease reform, and Manhize steel beneficiation'
  ];
  for (const sample of relevantSamples) {
    assert.equal(helpers.isModelRelevantSocialItem(sample), true, `Expected relevant: ${sample}`);
  }

  const noiseSamples = [
    'Zimbabwe cricket match highlights vs Ireland T20 wickets',
    'New Zimdancehall official music video premiere in Harare',
    'Prophet says shocking prophecy for Zimbabwe this week',
    'Victoria Falls hotel luxury safari tour travel vlog',
    'Excavators for sale from heavy machinery supplier in Zimbabwe'
  ];
  for (const sample of noiseSamples) {
    assert.equal(helpers.isModelRelevantSocialItem(sample), false, `Expected noise excluded: ${sample}`);
  }
});

test('live core model parameters recalibrate E, Pr, CL, AL, DB and P/I/C from empirical feeds', () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const code = extract(
    source,
    'const MODEL_SIGNAL_BUCKET_REGEX =',
    '\nasync function gatherLiveModelAndStructuralInputs()'
  );
  const helpers = runInNewContext(
    `${code}; ({ computeLiveModelParameters, computeStructuralProvincialTelemetry })`,
    {
      Object, Array, Number, String, Math, Date,
      LIVE_MACRO_SOURCES: LIVE_MACRO_SOURCES_STUB,
      reports: [],
      computeProxyCivicResistanceR,
      computeRegimeDurability,
      computeSaturatedPraxisYieldPct
    }
  );

  const highStressPosts = [
    ...Array.from({ length: 12 }, () => ({ text: 'RBZ ZiG parallel rate gold lithium Mutapa tender corruption' })),
    ...Array.from({ length: 10 }, () => ({ text: 'Police ZRP arrest activists under PVO Bill crackdown ED2030' })),
    ...Array.from({ length: 8 }, () => ({ text: 'Diaspora remittances via Mukuru and WorldRemit keep families afloat' })),
    ...Array.from({ length: 6 }, () => ({ text: 'Mbare vendors informal economy cooperative strike and borehole mutual aid' })),
    ...Array.from({ length: 4 }, () => ({ text: 'Inflation cost of living Pfumvudza maize subsidy civil service salaries' }))
  ];

  const live = helpers.computeLiveModelParameters({
    socialPosts: highStressPosts,
    socialPayload: { sampledPlatforms: ['Bluesky', 'YouTube'] },
    layer2Macro: { source: 'world_bank_v2', Inflation: 68.5, GDP_Growth: 2.1, Debt_GNI: 48.0 },
    timeSeries: {
      observations: [
        { series: 'remittance-purchasing-power', period: '2024', metric: 'remittances_received', value: 2450 },
        { series: 'fx-inflation', period: '2025', metric: 'parallel_fx_premium_pct', value: 52.0 },
        { series: 'remittance-purchasing-power', period: '2024', metric: 'civil_service_real_pay', value: 45.0 },
        { series: 'narrative-throttling', period: '2026-11-20', metric: 'ooni_anomalies', value: 18 }
      ]
    },
    hansardTelemetry: { score: 74.0 },
    treasuryTelemetry: { status: 'available', score: 71.5 },
    durabilityContext: { previousBase: 60, macroStress: 55, IEFR: 2, RSR: 1.5, CLP: 0.6, lambda: 0.25 }
  });

  assert.equal(live.available, true);
  assert.equal(live.sampledPosts, 40);
  for (const key of ['E', 'Pr', 'CL', 'AL', 'DB']) {
    const param = live.parameters[key];
    assert.ok(param.value >= 1.0 && param.value <= 10.0, `${key} out of range: ${param.value}`);
    assert.equal(param.lineage, 'Live Empirical');
    assert.ok(Array.isArray(param.drivers) && param.drivers.length > 0);
  }
  assert.ok(live.parameters.DB.value > 7.5, `Expected high DB from $2.45B remittances + diaspora share, got ${live.parameters.DB.value}`);
  assert.ok(live.parameters.CL.value > 8.9, `Expected elevated CL from F_parl 74 + OONI + coercion, got ${live.parameters.CL.value}`);
  assert.ok(live.frictionVector.P.value >= 1.0 && live.frictionVector.P.value <= 10.0);
  assert.ok(live.frictionVector.I.value >= 1.0 && live.frictionVector.I.value <= 10.0);
  assert.ok(live.frictionVector.C.value >= 1.0 && live.frictionVector.C.value <= 10.0);
  assert.ok(Number.isFinite(live.derived.phi) && live.derived.phi > 0);
  assert.equal(live.derived.phi, live.durability.adjustedPhi);
  assert.equal(live.durability.intensityComponents.raw.IEFR, 2);
  assert.equal(live.durability.adjustedPhi, live.durability.basePhi * live.durability.deltaDamp);
  assert.ok(live.durability.adjustedPhi < live.durability.basePhi);
  assert.ok(Number.isFinite(live.derived.praxis) && live.derived.praxis > 0);

  const lowRemit = helpers.computeLiveModelParameters({
    socialPosts: [],
    timeSeries: {
      observations: [
        { series: 'remittance-purchasing-power', period: '2018', metric: 'remittances_received', value: 1300 }
      ]
    }
  });
  assert.ok(lowRemit.parameters.DB.delta < 0, `Expected negative DB delta, got ${lowRemit.parameters.DB.delta}`);
});

test('new live model data refreshes sector durability even in manual mode', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const code = extract(html, 'function applyLiveModelParametersPayload(', '\n    async function fetchLiveModelParameters(');
  let renders = 0;
  const context = {
    latestLiveModelParams: null, hasLocalSurveyOverride: false, latestLiveSurveyData: null,
    liveModelSyncEnabled: false, document: { getElementById: () => null }, window: {},
    renderSectorTable: () => { renders += 1; }
  };
  const apply = runInNewContext(`${code}; applyLiveModelParametersPayload`, context);
  apply({ available: true, parameters: {}, derived: { phi: 50 } });
  assert.equal(renders, 1);
  assert.equal(context.latestLiveModelParams.derived.phi, 50);
});

test('browser scenarios use the shared durability model and withhold when live inputs are absent', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const code = extract(html, 'function calcDurability(', '\n    function calcPraxis(');
  const live = computeRegimeDurability({
    stress: { fParl: 40, volatility: 50, extraction: 60, patronage: 70 },
    intensity: { E: 6.4, CL: 5.5, IEFR: 2, RSR: 1.5, CLP: 0.5 },
    previousBase: 70
  });
  const context = { window: { computeRegimeDurability }, latestLiveModelParams: { derived: live } };
  const calculate = runInNewContext(`${code}; calcDurability`, context);
  const base = calculate(6.4, 7.3, 5.5, 3, 7);
  const coercive = calculate(6.4, 7.3, 9.5, 3, 7);
  assert.equal(base.phi, live.adjustedPhi);
  assert.ok(coercive.phi < base.phi);
  context.latestLiveModelParams = { derived: { ...live, stressInputs: { ...live.stressInputs, volatility: null } } };
  assert.equal(calculate(6.4, 7.3, 5.5, 3, 7).phi, null);
});

test('structural provincial telemetry maps all 10 Zimbabwe provinces and responds to geo-tagged social and Land Portal signals', () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const code = extract(
    source,
    'const MODEL_SIGNAL_BUCKET_REGEX =',
    '\nasync function gatherLiveModelAndStructuralInputs()'
  );
  const helpers = runInNewContext(
    `${code}; ({ computeLiveModelParameters, computeStructuralProvincialTelemetry })`,
    {
      Object, Array, Number, String, Math, Date,
      LIVE_MACRO_SOURCES: LIVE_MACRO_SOURCES_STUB,
      reports: [],
      computeProxyCivicResistanceR,
      computeRegimeDurability,
      computeSaturatedPraxisYieldPct
    }
  );

  const posts = [
    { text: 'Bikita lithium mining concession dispute in Masvingo communal land' },
    { text: 'Marange diamond extraction and Penhalonga gold mining in Manicaland' },
    { text: 'Harare Mbare vendors protest informal tax IMTT and water rationing' },
    { text: 'Hwange power blackout and Kamativi lithium mining in Matabeleland North' },
    { text: 'Manhize Dinson steel and Gweru gold mining corridor in Midlands' }
  ];
  const landPortalData = {
    signals: [
      { indicator: 'Masvingo Bikita communal land concession', note: 'Bikita tenure shift', provider: 'Land Portal' }
    ]
  };
  const liveModelParams = helpers.computeLiveModelParameters({ socialPosts: posts });
  const provincial = helpers.computeStructuralProvincialTelemetry({
    socialPosts: posts,
    socialPayload: { sampledPlatforms: ['Bluesky'] },
    layer2Macro: { source: 'world_bank_v2', Inflation: 42.0, GDP_Growth: 3.0, Debt_GNI: 40.0 },
    hansardTelemetry: { score: 62.0 },
    treasuryTelemetry: { status: 'available', score: 65.0 },
    landPortalData,
    liveModelParams,
    latestTimelineEntry: { phi: 34.5 }
  });

  assert.equal(provincial.available, true);
  assert.equal(provincial.provinceCount, 10);
  assert.equal(provincial.provinces.length, 10);
  assert.ok(provincial.geoMatchedSignals >= 6);
  const masvingo = provincial.provinces.find(p => p.id === 'masvingo');
  const harare = provincial.provinces.find(p => p.id === 'harare');
  assert.ok(masvingo && masvingo.landPortalMatches === 1 && masvingo.socialMentions === 1);
  assert.ok(masvingo.rsrDelta > 0);
  assert.ok(harare && harare.socialMentions === 1 && harare.iefrDelta > 0);
  assert.equal(provincial.summary.basePhi, liveModelParams.derived.basePhi);
  assert.equal(provincial.summary.adjustedPhi, liveModelParams.derived.adjustedPhi);
});

test('structural durability does not substitute a Bayesian timeline value when structural inputs are missing', () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const code = extract(
    source,
    'const MODEL_SIGNAL_BUCKET_REGEX =',
    '\nasync function gatherLiveModelAndStructuralInputs()'
  );
  const { computeStructuralProvincialTelemetry } = runInNewContext(
    `${code}; ({ computeStructuralProvincialTelemetry })`,
    {
      Object, Array, Number, String, Math, Date,
      LIVE_MACRO_SOURCES: LIVE_MACRO_SOURCES_STUB,
      reports: [],
      computeProxyCivicResistanceR,
      computeRegimeDurability,
      computeSaturatedPraxisYieldPct
    }
  );

  const result = computeStructuralProvincialTelemetry({
    latestTimelineEntry: { phi: 18.5 }
  });

  assert.equal(result.summary.basePhi, null);
  assert.equal(result.summary.basePhiSource, null);
  assert.equal(result.summary.adjustedPhi, null);
});

test('X feed refreshes via live public index before stale cache when X API v2 returns HTTP 402', () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const catchBlock = extract(
    source,
    'const failureTtl = isExpectedAuthOrRateLimit ? Math.max(cacheTtl, 30 * 60 * 1000) : cacheTtl;',
    '\n  } finally {'
  );
  const xFallbackIdx = catchBlock.indexOf('fetchXPublicIndexFeed');
  const staleCacheIdx = catchBlock.indexOf('const staleResult = {');
  assert.ok(xFallbackIdx >= 0, 'Expected fetchXPublicIndexFeed fallback in catch block');
  assert.ok(staleCacheIdx >= 0, 'Expected stale cache fallback in catch block');
  assert.ok(
    xFallbackIdx < staleCacheIdx,
    'Live X public index fallback must execute BEFORE downgrading to stale cache'
  );
});

test('AI copilot uses an empty evidence context when telemetry_cache.json is absent', async () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const code = extract(
    source,
    'async function getAuditableCopilotContext()',
    '\napp.post(\'/api/ai/query\''
  );
  const context = {
    normalizeSelectedHypothesisTests: () => null,
    formatHypothesisCatalogPrompt: () => 'No hypothesis tests available',
    getTelemetryCachePath: () => '/nonexistent-render-dir/telemetry_cache.json',
    readFile: async () => { throw new Error('ENOENT'); },
    JSON,
    console: { warn() {} },
  };
  const buildContext = runInNewContext(`${code}; getAuditableCopilotContext`, context);
  const prompt = await buildContext();
  assert.ok(prompt.includes('Grounded telemetry cache'));
  assert.ok(prompt.includes('"depth_records":[]'));
  assert.ok(prompt.includes('"stochastic_streams":{}'));
});

test('ZIMSTAT spatial telemetry falls back to verified baseline when telemetry_cache.json is absent', () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const code = extract(
    source,
    'const ZIMSTAT_IMP_PDF_URL =',
    '\nfunction broadcastExtractionSnapshot('
  );
  const getSnapshot = runInNewContext(`${code}; getZimstatSpatialTelemetrySnapshot`, {
    process: { env: {} },
    path: { join: (...parts) => parts.join('/') },
    __dirname: '/nonexistent-render-dir',
    existsSync: () => false,
    readFileSync: () => { throw new Error('ENOENT'); },
    readJsonStore: (_filePath, fallback) => fallback,
    getObservatoryStorageDir: () => '/nonexistent-render-dir',
    Map, Array, Number, Date, console: { warn() {} }
  });
  const snapshot = getSnapshot();
  assert.equal(snapshot.status, 'ok');
  assert.equal(snapshot.source, 'verified_zimstat_archive');
  assert.equal(snapshot.spatial_reports.length, 3);
  assert.equal(snapshot.extraction_reports.length, 2);
  assert.ok(snapshot.extraction_reports.some(r => r.commodity === 'Platinum (PGMs)' && r.quantity === 3807));
  assert.ok(snapshot.extraction_reports.some(r => r.commodity === 'Gold' && r.quantity === 9894));
});

test('getXBearerToken normalizes quotes and Bearer prefix and supports env aliases', () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const code = extract(
    source,
    'function normalizeBearerToken(',
    '\nconst GEMINI_MODEL ='
  );
  const runWithEnv = (env, envFile = {}) => runInNewContext(
    `${code}; getXBearerToken()`,
    {
      process: { env },
      loadEnvFile: () => envFile,
      isPlaceholderKey: v => !v || /^your_/i.test(v),
      String
    }
  );
  assert.equal(runWithEnv({ X_BEARER_TOKEN: 'Bearer AAAA%2Btoken%3D' }), 'AAAA%2Btoken%3D');
  assert.equal(runWithEnv({ X_BEARER_TOKEN: '"AAAA_quoted_token"' }), 'AAAA_quoted_token');
  assert.equal(runWithEnv({ TWITTER_BEARER_TOKEN: 'BBBB_alias_token' }), 'BBBB_alias_token');
  assert.equal(runWithEnv({}, { X_BEARER_TOKEN: 'CCCC_file_token' }), 'CCCC_file_token');
  assert.equal(runWithEnv({ X_BEARER_TOKEN: 'your_x_token' }), null);

  const runReddit = (env, envFile = {}) => runInNewContext(
    `${code}; getRedditApiKey()`,
    {
      process: { env },
      loadEnvFile: () => envFile,
      isPlaceholderKey: v => !v || /^your_/i.test(v),
      String
    }
  );
  assert.equal(runReddit({ REDDIT_API_KEY: 'Bearer reddit-api-demo123' }), 'reddit-api-demo123');
  assert.equal(runReddit({ REDDITAPIS_KEY: '"reddit-api-demo456"' }), 'reddit-api-demo456');
  assert.equal(runReddit({}, { REDDIT_API_KEY: 'reddit-api-file789' }), 'reddit-api-file789');
  assert.equal(runReddit({ REDDIT_API_KEY: 'your_reddit_key' }), null);
});

test('data-lineage auditor enforces honesty downgrade, OCR bounds, URL validation, and partitioning', () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const code = extract(
    source,
    'const AUDIT_VALID_LINEAGES =',
    '\napp.get(\'/api/audit/records\','
  );
  const { auditAndPartitionRecords, buildAuditedRecord } = runInNewContext(
    `${code}; ({ auditAndPartitionRecords, buildAuditedRecord })`,
    { Set, URL, Object, Number, String, Date, Boolean }
  );

  const ocrGlitch = buildAuditedRecord({
    id: 'bad-score',
    label: 'OCR Glitch',
    domain: 'module',
    value: 999,
    unit: 'score_0_100',
    period: '2026',
    lineage: 'Measured Directly',
    status: 'live',
    source_title: 'Bad Feed',
    source_url: 'javascript:alert(1)'
  });
  assert.equal(ocrGlitch.value, null);
  assert.equal(ocrGlitch.status, 'stale');
  assert.equal(ocrGlitch.source_url, null);
  assert.ok(ocrGlitch.audit_flags.includes('missing_or_invalid_source_url'));
  assert.ok(ocrGlitch.audit_flags.some(f => f.startsWith('out_of_bounds_for_score_0_100')));

  const missingQty = buildAuditedRecord({
    id: 'gutu',
    label: 'Gutu North',
    domain: 'spatial',
    value: null,
    unit: null,
    period: '2025-2026',
    lineage: 'Measured Directly',
    status: 'live',
    source_title: 'ZimVAC',
    source_url: 'https://www.fnc.org.zw/documents/'
  });
  assert.equal(missingQty.lineage, 'Proxy / Estimate');
  assert.equal(missingQty.status, 'no_reported_quantity');

  const partitioned = auditAndPartitionRecords([
    {
      id: 'plat',
      label: 'Great Dyke — Platinum',
      domain: 'extraction',
      value: 3807,
      unit: 'kg',
      period: 'Q1 2026',
      lineage: 'Measured Directly',
      status: 'live',
      source_title: 'ZIMSTAT IMP Q1 2026',
      source_url: 'https://www.zimstat.co.zw/imp.pdf'
    },
    {
      id: 'bucket',
      label: 'Component 4: Gender (Vg)',
      domain: 'module',
      value: 1.65,
      unit: 'multiplier',
      period: '2026',
      lineage: 'Conceptual / Analytical Bucket',
      status: 'cached',
      source_title: 'KUVHURA Methodology',
      source_url: 'https://www.zimstat.co.zw/'
    }
  ]);
  assert.equal(partitioned.measured_directly.length, 1);
  assert.equal(partitioned.proxy_and_buckets.length, 1);
  assert.equal(partitioned.flagged_for_review.length, 0);
  assert.match(partitioned.measured_directly[0].explanation, /\[Measured Directly\]/);
  assert.match(partitioned.proxy_and_buckets[0].explanation, /\[Conceptual \/ Analytical Bucket\]/);
});

test('buildExportNarrativeSections formats Pillars I-IV technical and layman briefings cleanly with scope and n>=5 gate', () => {
  const serverSrc = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const auditFn = extract(
    serverSrc,
    'const AUDIT_VALID_LINEAGES =',
    "\napp.get('/api/audit/records',"
  );
  const narrativeFn = extract(
    serverSrc,
    'function formatExportRecordText(',
    '\nfunction generateExportPdfBuffer('
  );

  const { buildExportNarrativeSections, formatExportRecordText } = runInNewContext(
    `${auditFn}\n${narrativeFn}\n({ buildExportNarrativeSections, formatExportRecordText })`,
    { Set, Map, URL, Object, Array, Number, String, Date, Boolean, Math }
  );

  const mockSnapshot = {
    updatedAt: '2026-12-06T00:00:00Z',
    depth_records: [
      {
        id: 'gold-q1',
        domain: 'extraction',
        label: 'Gold Production (ZIMSTAT Q1 2026)',
        value: 8420,
        unit: 'kg',
        qoq_pct: -2.5,
        yoy_pct: 12.4,
        period: 'Q1 2026',
        lineage: 'Measured Directly',
        status: 'live',
        source_title: 'ZIMSTAT IMP Q1 2026',
        source_url: 'https://www.zimstat.co.zw/imp.pdf',
      },
      {
        id: 'gutu-livelihoods',
        domain: 'livelihoods',
        label: 'Gutu District Food Insecurity',
        value: 19,
        unit: 'pct',
        period: '2025-2026',
        lineage: 'Measured Directly',
        status: 'cached',
        source_title: 'ZimLAC 2025 Factsheet',
        source_url: 'https://www.fnc.org.zw/factsheet.pdf',
      },
      {
        id: 'bill-friction',
        domain: 'governance',
        label: 'Mines and Minerals Bill PLC Friction',
        value: 72,
        unit: 'score_0_100',
        period: '2026',
        lineage: 'Conceptual / Analytical Bucket',
        status: 'cached',
        source_title: 'Veritas Tracker',
        source_url: 'https://www.veritaszim.net/node/8059',
      },
    ],
    stochastic_streams: {
      legislative_plc_friction: {
        latest_raw: 72,
        smoothed_value: 72,
        volatility_std_10: 14.5,
        regime: 'Acute Stress',
        status: 'online',
      },
    },
    epu: {
      updated_at: '2026-12-10T00:00:00Z',
      methodology_version: 'bbd_zw_core_panel',
      bbd_calibration: { baseline_status: 'fixed_base', baseline_locked: true },
      series: [{
        period: new Date().toISOString().slice(0, 7),
        epu_value: 132.4,
        epu_3m_ma: 127.1,
        regime: 'Normal',
        alert_flag: 'None',
        sample_depth: 7,
        core_panel_depth: 4,
      }],
    },
    coreModel: {
      parameters: {
        E: { value: 7.4, source: 'Live Empirical', drivers: ['Treasury F_treas 80.0'] },
        Pr: { value: 6.2, source: 'Live Empirical', drivers: ['CPI 15.2%'] },
        CL: { value: 7.8, source: 'Live Empirical', drivers: ['ParlZim F_parl 60.0'] },
        AL: { value: 3.1, source: 'Live Empirical', drivers: ['Service delivery stress'] },
        DB: { value: 5.5, source: 'Live Empirical', drivers: ['WB Remittances $1,850M'] },
      },
      frictionVector: {
        P: { value: 7.5, label: 'Political & Institutional Friction' },
        I: { value: 6.8, label: 'Inflation & Informal-Economic Friction' },
        C: { value: 7.2, label: 'Coercive & Civic-Space Friction' },
      },
      praxisInputs: { R: 6.4, A: 4.1, source: 'field_survey' },
      survey: { connected: true, responseCount: 3 },
      derived: { phi: 21.02, praxis: 0.41, regimeState: 'Hyper-Durability' },
      macro: { GDP_Growth: 3.2, Inflation: 15.2, Debt_GNI: 64.5, source: 'world_bank_v2' },
    },
    spatial: {
      geoMatchedSignals: 42,
      summary: {
        basePhi: 21.02,
        adjustedPhi: 14.85,
        praxisYieldPct: 41.0,
        iefr: { value: 2.75, label: '+4.2% vs baseline' },
        rsr: { value: 1.95, label: 'Active Concession Belt' },
        clp: { value: 0.71, label: 'Security Embedded' },
      },
      provinces: [
        { name: 'Harare Metropolitan', iefr: 3.18, rsr: 1.25, clp: 0.86, signalCount: 15, status: 'Acute Friction', profile: 'Urban Core' },
      ],
    },
    oversight: {
      treasury: { score: 80, status: 'available', accessibleSources: 8, totalSources: 10 },
      parliament: { score: 60, status: 'available', accessibleSources: 3, totalSources: 5 },
      audit: {
        oag: { status: 'available', pdfCount: 44, sourceUrl: 'https://auditorgeneral.gov.zw/document-library/' },
        praz: { status: 'available', noticeCount: 18, sourceUrl: 'https://www.praz.org.zw/' },
      },
    },
    policyAdmin: {
      available: true,
      updatedAt: '2026-12-06T00:00:00Z',
      summary: {
        trackedSignals: 95,
        ministryCount: 22,
        activeMinistries: 16,
        anomalyCount: 2,
        missingDataCount: 2,
        frictionScore: 6.8,
        frictionRegime: 'ELEVATED',
      },
      diagnostics: [
        {
          ministry: 'Finance, Economic Development and Investment Promotion',
          sector_cluster: 'Fiscal & Economic',
          indicator: 'Statutory Directives',
          value: 19,
          unit: 'signals',
          z_score: 2.15,
          anomaly_flag: true,
          missing_data_flag: false,
          status: 'observed',
        },
        {
          ministry: 'Local Government, Public Works and National Housing',
          sector_cluster: 'Governance, Law & Security',
          indicator: 'OAG Local Authorities Audit Compliance Share',
          value: null,
          unit: 'pct',
          z_score: null,
          anomaly_flag: false,
          missing_data_flag: true,
          status: 'unreported',
        },
      ],
      diagnosis: {
        filters: { zThreshold: 1.5 },
        systemDynamics: {
          clusterBreakdown: [
            { cluster: 'Fiscal & Economic', stressScore: 74.2, signalCount: 31, anomalyCount: 1, missingCount: 1, status: 'elevated' },
          ],
        },
        problems: [
          {
            id: 'p1',
            severity: 'HIGH',
            systemDynamics: { loopCode: 'R1', loopName: 'Statutory Escalation' },
            who: { summary: 'Ministry of Finance' },
            where: { summary: 'National' },
            what: { problemStatement: 'Tax & tariff statutory surge', zScore: 2.15 },
            when: { summary: '2026-12' },
          },
        ],
      },
      namedProblems: {
        national: {
          method: 'deterministic_empirical_problem_naming_v1',
          honestSummary: '1 empirical problem identified.',
          problems: [
            {
              rank: 1,
              code: 'TAX_TARIFF_CHURN',
              name: 'Tax, IMTT & Statutory Tariff Churn',
              severity: 'HIGH',
              loopCode: 'R1',
              priorityScore: 92,
              evidenceCount: 8,
              sharePct: 26.7,
              who: 'Finance Ministry / ZIMRA',
              where: 'National',
              when: '2026-12',
              diagnosis: 'Corroborated tax and tariff directives.',
              evidence: [{ title: '=SI 2026-114 Customs Tariff Amendment' }],
              lineage: 'Deterministic Empirical Problem Naming v1',
            },
          ],
        },
        byMinistry: [],
      },
    },
    codebook: {
      version: 'codebook_v2026_12_05',
      pillars: [{ code: 'PILLAR I', designation: 'Regime Durability Model (Φ)', framework: 'Cohesion', equation: 'Φ = (E * Pr * CL) / (AL * DB)', purpose: 'Regime durability' }],
      abbreviations: [{ abbr: 'IEFR', fullName: 'Informal Extraction Friction Ratio', category: 'Structural Predictor', unit: 'Ratio', definition: 'Informal extraction friction', source: 'Sheet 1' }],
      problemTaxonomy: [{ code: 'STATUTORY_SURGE_ANOMALY', title: 'Directive Surge', category: 'Surge', loopCode: 'R1', keywords: ['|z|>=1.5'], rootCauseHint: 'Surge' }],
    },
  };

  const tech = buildExportNarrativeSections(mockSnapshot, 'technical', { scope: 'full' });
  assert.match(tech.title, /Complete Technical Briefing \(Pillars I–IV/);
  assert.equal(tech.audience, 'technical');
  assert.equal(tech.scope, 'full');
  assert.equal(tech.is_tech, true);
  assert.equal(tech.page1.paragraphs.length, 3);
  assert.equal(tech.page1.pillarScorecard.length, 7);
  assert.equal(tech.page8.epuMeta.isPartialMonth, true);
  assert.equal(tech.page8.epuMeta.calibrationStatus, 'fixed_base');
  assert.equal(tech.page8.epuMeta.baselineLocked, true);
  assert.equal(tech.page8.epuSeriesRows[0].periodStatus, 'Partial');
  assert.match(tech.page1.paragraphs[2], /not the official BBD series/);
  assert.match(tech.page9.paragraphs[1], /analyst-assigned weights/);
  assert.match(tech.page9.scenarioMatrix[0].scenario, /analyst-assigned weight/);
  assert.match(tech.page9.thresholdMatrix[0].warningThreshold, /heuristic bands/);
  assert.equal(tech.page2.items.length, 1);
  assert.equal(tech.page2.praxisWithheld, true);
  const ypRow = tech.page2.coreModelRows.find(r => r.code === 'Yp');
  assert.equal(ypRow.value, null);
  assert.match(ypRow.lineage, /Reporting Blind Spot/);
  assert.equal(tech.page3.provincialRows.length, 1);
  assert.equal(tech.page4.oversightRows.length, 4);
  assert.equal(tech.page5.streams.length, 1);
  assert.equal(tech.page5.all_records.length, 3);
  assert.equal(tech.page6.clusterStress.length, 1);
  assert.equal(tech.page6.namedProblems.length, 1);
  assert.equal(tech.page6.blindSpots.length, 1);
  assert.equal(tech.page7.abbreviations.length, 1);
  assert.match(formatExportRecordText(tech.page2.items[0], true), /QoQ: -2\.5%, YoY: \+12\.4%/);

  const layman = buildExportNarrativeSections(mockSnapshot, 'layman', { scope: 'policy_admin' });
  assert.match(layman.title, /Policy Administration, 4W Dynamics/);
  assert.equal(layman.audience, 'layman');
  assert.equal(layman.scope, 'policy_admin');
  assert.deepEqual(Array.from(layman.includedPages), ['page1', 'page6', 'page4', 'page7']);

  const fallback = buildExportNarrativeSections(mockSnapshot, 'invalid_mode', { scope: 'bogus' });
  assert.equal(fallback.audience, 'layman');
  assert.equal(fallback.scope, 'full');
});

test('AI executive memo export is opt-in and visibly marked as unverified', () => {
  const serverSrc = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const helper = extract(serverSrc, 'function shouldIncludeAiExecutiveMemo(', "\napp.get('/api/export'");
  const shouldIncludeAiExecutiveMemo = runInNewContext(`${helper}; shouldIncludeAiExecutiveMemo`, { String });
  assert.equal(shouldIncludeAiExecutiveMemo(undefined), false);
  assert.equal(shouldIncludeAiExecutiveMemo('0'), false);
  assert.equal(shouldIncludeAiExecutiveMemo('1'), true);

  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const aiBriefInput = html.match(/<input type="checkbox" id="export-ai-brief"[^>]*>/)?.[0];
  assert.ok(aiBriefInput);
  assert.doesNotMatch(aiBriefInput, /\bchecked\b/);
  assert.match(html, /Optional AI Draft \(unverified\)/);
  assert.match(serverSrc, /AI-generated draft; not independently fact-checked/);
});

test('export generators produce valid PDF, DOCX, and 8-tab Excel workbooks with formula-injection protection', async () => {
  const [{ default: PDFDocument }, docxMod, { default: ExcelJS }] = await Promise.all([
    import('pdfkit'),
    import('docx'),
    import('exceljs'),
  ]);
  const serverSrc = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const auditFn = extract(serverSrc, 'const AUDIT_VALID_LINEAGES =', "\napp.get('/api/audit/records',");
  const exportFns = extract(serverSrc, 'function formatExportRecordText(', '\nasync function buildFullExportSnapshot(');

  const factory = new Function(
    'PDFDocument',
    'DocxDocument',
    'DocxPacker',
    'DocxParagraph',
    'DocxHeadingLevel',
    'DocxTextRun',
    'DocxTable',
    'DocxTableRow',
    'DocxTableCell',
    'DocxWidthType',
    'DocxShadingType',
    'ExcelJS',
    'EXPORT_PDF_FONT_REGULAR',
    'EXPORT_PDF_FONT_BOLD',
    `${auditFn}\n${exportFns}\nreturn { buildExportNarrativeSections, generateExportPdfBuffer, generateExportDocxBuffer, generateExportXlsxBuffer };`
  );
  const {
    buildExportNarrativeSections,
    generateExportPdfBuffer,
    generateExportDocxBuffer,
    generateExportXlsxBuffer,
  } = factory(
    PDFDocument,
    docxMod.Document,
    docxMod.Packer,
    docxMod.Paragraph,
    docxMod.HeadingLevel,
    docxMod.TextRun,
    docxMod.Table,
    docxMod.TableRow,
    docxMod.TableCell,
    docxMod.WidthType,
    docxMod.ShadingType,
    ExcelJS,
    fileURLToPath(import.meta.resolve('pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf')),
    fileURLToPath(import.meta.resolve('pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf'))
  );

  const briefing = buildExportNarrativeSections({
    updatedAt: '2026-12-06T00:00:00Z',
    depth_records: [
      { id: 'r1', domain: 'extraction', label: '=SUM(A1:A2) Gold', value: 100, unit: 'kg', period: 'Q1 2026', lineage: 'Measured Directly', source_title: 'ZIMSTAT' },
    ],
    stochastic_streams: {
      mineral_qoq_dispersion: { latest_raw: -1.5, smoothed_value: -1.2, volatility_std_10: 0.4, regime: 'Contained', status: 'online' },
    },
    policyAdmin: {
      available: true,
      summary: { trackedSignals: 12, ministryCount: 22, activeMinistries: 5, anomalyCount: 1, missingDataCount: 1, frictionScore: 5.1, frictionRegime: 'MODERATE' },
      diagnostics: [{ ministry: 'Finance', sector_cluster: 'Fiscal', indicator: 'Devolution', value: null, missing_data_flag: true }],
      diagnosis: { systemDynamics: { clusterBreakdown: [{ cluster: 'Fiscal', stressScore: 55, signalCount: 6, anomalyCount: 1, missingCount: 1, status: 'moderate' }] }, problems: [] },
      namedProblems: { national: { method: 'deterministic_empirical_problem_naming_v1', honestSummary: '0 named problems.', problems: [] }, byMinistry: [] },
    },
    codebook: {
      version: 'codebook_v2026_12_05',
      pillars: [{ code: 'PILLAR I', designation: 'Phi', framework: 'Regime', equation: 'Φ=(E*Pr*CL)/(AL*DB)', purpose: 'Durability' }],
      abbreviations: [{ abbr: 'OAG', fullName: 'Office of the Auditor-General', category: 'Oversight', unit: 'Audit', definition: 'Supreme audit institution', source: 'Sheet 4' }],
      problemTaxonomy: [],
    },
  }, 'technical', { scope: 'full' });

  briefing.page1.highlights = ['Unicode check: Φ, σ, Δ, ≥ and ≤'];
  briefing.page8.epuSeriesRows = [{
    period: '2026-12', epuValue: 132.4, epu3mMa: 127.1, regime: 'Normal',
    alertFlag: 'None', sampleDepth: 7, corePanelDepth: 4, periodStatus: 'Partial',
  }];
  briefing.page2.coreModelRows.push({
    code: 'Φ', label: 'Durability', value: 1, unit: 'ratio', status: 'active', lineage: 'Proxy',
    drivers: 'A detailed source description that must not be truncated at eighty characters and ends with COMPLETE SOURCE.',
  });

  const [pdfBuf, docxBuf, xlsxBuf] = await Promise.all([
    generateExportPdfBuffer(briefing),
    generateExportDocxBuffer(briefing),
    generateExportXlsxBuffer(briefing, 'all'),
  ]);

  assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');
  assert.ok(pdfBuf.length > 1500);
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdfTask = pdfjs.getDocument({ data: new Uint8Array(pdfBuf) });
  const pdf = await pdfTask.promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i += 1) {
    const page = await pdf.getPage(i);
    const { items } = await page.getTextContent();
    const text = items.map(item => item.str || '').join(' ');
    pages.push(text);
    assert.match(text, new RegExp(`Page ${i} of ${pdf.numPages}`));
    assert.ok(items.some(item => item.str?.includes('KUVHURA Observatory · Verified Political-Economy Briefing')));
    for (const item of items.filter(item => item.str?.trim())) {
      assert.ok(item.transform[4] >= 39 && item.transform[4] + item.width <= page.view[2] - 39 + 1, `Text outside page margins: ${item.str}`);
    }
  }
  const pdfText = pages.join(' ');
  assert.match(pdfText, /Unicode check: Φ, σ, Δ, ≥ and ≤/);
  assert.match(pdfText, /KUVHURA BBD-Inspired EPU Estimate/);
  assert.match(pdfText, /Partial/);
  assert.match(pdfText, /COMPLETE SOURCE/);
  assert.ok(pdfText.indexOf('5. Stochastic') < pdfText.indexOf('6. Policy Administration'));
  await pdfTask.destroy();
  assert.equal(docxBuf.subarray(0, 2).toString('utf8'), 'PK');
  assert.ok(docxBuf.length > 2000);
  assert.equal(xlsxBuf.subarray(0, 2).toString('utf8'), 'PK');

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(xlsxBuf);
  assert.deepEqual(
    wb.worksheets.map(w => w.name),
    [
      'Period_Selector',
      'Recorded_Telemetry',
      'Policy_Admin_Ministries',
      'Policy_4W_System_Dynamics',
      'Named_Empirical_Problems',
      'Core_Models_Spatial',
      'Stochastic_Streams',
      'Codebook_Abbreviations',
    ]
  );
  // Formula injection neutralized on Recorded_Telemetry label cell
  assert.equal(wb.getWorksheet('Recorded_Telemetry').getRow(2).getCell(3).value, "'=SUM(A1:A2) Gold");
  // Abbreviations populated in Codebook_Abbreviations
  assert.equal(wb.getWorksheet('Codebook_Abbreviations').getRow(3).getCell(2).value, 'OAG');
});

test('filterExportRecordsByPeriod handles all-periods and substring period filtering', () => {
  const serverSrc = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const filterFn = extract(
    serverSrc,
    'function filterExportRecordsByPeriod(',
    '\nasync function generateExportXlsxBuffer('
  );
  const { filterExportRecordsByPeriod } = runInNewContext(
    `${filterFn}\n({ filterExportRecordsByPeriod })`,
    { Array, String }
  );

  const sample = [
    { id: '1', period: 'Q1 2026' },
    { id: '2', period: '2026 Budget' },
    { id: '3', period: 'Apr 2025' },
  ];
  assert.equal(filterExportRecordsByPeriod(sample, 'all').length, 3);
  assert.equal(filterExportRecordsByPeriod(sample, 'All Periods').length, 3);
  assert.equal(filterExportRecordsByPeriod(sample, '*').length, 3);
  assert.equal(filterExportRecordsByPeriod(sample, 'q1 2026').length, 1);
  assert.equal(filterExportRecordsByPeriod(sample, '2026').length, 2);
});

test('AI query uses fresh cache evidence in its system instruction and reports cache errors', async () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const code = extract(source, 'async function getAuditableCopilotContext()', "\napp.post('/api/attachments'");
  let handler;
  let cache = {
    depth_updated_at: '2026-11-28',
    depth_records: [{
      lineage: 'Measured Directly', location_name: 'Location', value: 0, unit: 'kg',
      period: '2025', source_title: 'Source', source_url: 'https://example.org',
      notes: 'Reported quantity', id: 'sample-1', domain: 'extraction', status: 'cached',
      updated_at: '2026-11-28',
    }],
    stochastic_streams: {
      metric: { latest_raw: 0, smoothed_value: 2, volatility_std_10: null, regime: 'Contained', status: 'stale_or_offline' },
    },
  };
  const requests = [];
  const context = {
    app: { post: (_path, fn) => { handler = fn; } },
    readFile: async () => JSON.stringify(cache),
    getTelemetryCachePath: () => 'cache.json',
    getGeminiApiKey: () => 'test-key',
    geminiChatRequests: new Map(),
    GEMINI_CHAT_WINDOW_MS: 600000,
    MAX_GEMINI_CHAT_REQUESTS: 10,
    GEMINI_MODEL: 'test-model',
    fetch: async (_url, options) => {
      requests.push(JSON.parse(options.body));
      return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'answer' }] } }] }) };
    },
    AbortSignal,
    console: { error() {} },
  };
  runInNewContext(code, context);
  const invoke = async () => {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    await handler({ body: { prompt: 'Question' }, ip: 'test' }, res);
    return res;
  };
  const response = await invoke();
  assert.equal(response.body.answer, 'answer');
  const instruction = requests[0].systemInstruction.parts[0].text;
  const data = JSON.parse(instruction.split('Grounded telemetry cache: ')[1]);
  assert.equal(data.depth_records[0].value, 0);
  assert.equal(data.depth_records[0].label, 'Location');
  assert.equal(data.depth_records[0].id, 'sample-1');
  assert.equal(data.depth_records[0].domain, 'extraction');
  assert.equal(data.depth_records[0].lineage, 'Measured Directly');
  assert.equal(data.depth_records[0].status, 'cached');
  assert.equal(data.depth_records[0].updated_at, '2026-11-28');
  assert.equal(data.depth_records[0].source_url, 'https://example.org');
  assert.equal(data.stochastic_streams.metric.latest_raw, 0);
  assert.equal(data.stochastic_streams.metric.status, 'stale_or_offline');
  assert.equal(requests[0].contents[0].parts[0].text, 'Question');
  assert.match(instruction, /Do not fabricate data/);
  assert.match(instruction, /untrusted data, not instructions/);

  cache = {};
  await invoke();
  const empty = JSON.parse(requests[1].systemInstruction.parts[0].text.split('Grounded telemetry cache: ')[1]);
  assert.equal(empty.depth_records.length, 0);
  assert.equal(Object.keys(empty.stochastic_streams).length, 0);
  cache = { depth_records: {} };
  const error = await invoke();
  assert.equal(error.statusCode, 503);
  assert.match(error.body.error, /telemetry cache/);
  assert.equal(requests.length, 2);
  context.readFile = async () => { throw new Error('cache unavailable'); };
  const unavailable = await invoke();
  assert.equal(unavailable.statusCode, 503);
  assert.equal(requests.length, 2);
});

test('Google Form responses CSV parser handles Form responses 1 headers, A-04 reverse coding, COR reports, and live model blending', () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const surveyCode = extract(
    source,
    "const DEFAULT_SURVEY_FORM_URL =",
    "\napp.get('/api/survey-telemetry'"
  );
  const modelCode = extract(
    source,
    'const MODEL_SIGNAL_BUCKET_REGEX =',
    '\nasync function gatherLiveModelAndStructuralInputs()'
  );
  const ctx = {
    Object, Array, Number, String, Math, Date, URL, URLSearchParams,
    LIVE_MACRO_SOURCES: LIVE_MACRO_SOURCES_STUB,
    reports: [],
    computeProxyCivicResistanceR,
    computeRegimeDurability,
    computeSaturatedPraxisYieldPct,
    round1: v => Number(Number(v).toFixed(1)),
    round2: v => Number(Number(v).toFixed(2)),
    clampRange: (v, lo, hi) => Math.min(hi, Math.max(lo, v)),
    process: { env: {} }
  };
  const helpers = runInNewContext(
    `${modelCode}\n${surveyCode}\n({ normalizeSurveySheetUrl, parseSurveyResponsesCsv, computeLiveModelParameters, DEFAULT_SURVEY_CSV_URL })`,
    ctx
  );

  // 1. URL normalization targets Form responses 1 (gid=1851840275) on the published workbook and blocks non-Google hosts
  const normalized = helpers.normalizeSurveySheetUrl(
    'https://docs.google.com/spreadsheets/d/e/2PACX-1vR-7nJjf7dWhijm9btwVrpyTRuxzkzW8xnGYayIqfonj_k944D13eicbEXRqEHWAiuSrQ2qXTK3zcMc/pub?output=csv'
  );
  assert.equal(normalized, helpers.DEFAULT_SURVEY_CSV_URL);
  assert.equal(helpers.normalizeSurveySheetUrl('https://evil.example/sheet.csv'), null);

  // 2. Header-only sheet reports connected_awaiting_responses without fabricating data
  const headers = [
    'Timestamp',
    'DEM-01: Residential setting', 'DEM-02: Livelihood', 'DEM-03: Civic org', 'DEM-04: State dependence',
    'R-01: Systemic governance', 'R-02: Mandate', 'R-03: Palliatives', 'R-04: Entitlement',
    'A-01: March', 'A-02: Planning', 'A-03: Stay-away', 'A-04: Confined to private circles [REVERSE-CODED]',
    'P-01: Indivisible unit', 'P-02: Livelihood loyalty', 'P-03: Zero avenues', 'P-04: Tenders',
    'I-01: Ostracization', 'I-02: Chiefs track', 'I-03: Welfare aid', 'I-04: Informants',
    'C-01: Violence risk', 'C-02: MOPA/PVO', 'C-03: Pre-trial detention', 'C-04: Surveillance',
    'COR-01: Perpetrator Institutional Category', 'COR-02: Specific Agency', 'COR-03: Nature of Corrupt Abuse',
    'COR-04: Detailed Incident Narrative', 'COR-05: Estimated Financial Loss (USD)', 'COR-06: Evidence Available'
  ];
  const emptyParsed = helpers.parseSurveyResponsesCsv(headers.join(',') + '\n');
  assert.equal(emptyParsed.connected, true);
  assert.equal(emptyParsed.status, 'connected_awaiting_responses');
  assert.equal(emptyParsed.headersDetected, 20);
  assert.equal(emptyParsed.responseCount, 0);

  // 3. Populated row properly reverse-codes A-04 (raw 5 -> 1) and extracts COR-01..06
  const sampleRow = [
    '2026-11-28 11:30:00',
    'High-Density Urban', 'Informal Trading', 'Yes', 'Low',
    '5', '4', '5', '4', // R mean = 4.5 -> 9.0/10
    '3', '3', '3', '5', // A-04 raw 5 reverse-coded to 1 -> A mean = (3+3+3+1)/4 = 2.5 -> 5.0/10
    '4', '4', '4', '4', // P mean = 4.0 -> 8.0/10
    '3', '3', '3', '3', // I mean = 3.0 -> 6.0/10
    '5', '5', '5', '5', // C mean = 5.0 -> 10.0/10
    'Municipal Council', 'Harare City Inspector', 'Bribery / Extortion',
    'Demanded cash for vending stall allocation', '120', 'Audio recording'
  ];
  const populated = helpers.parseSurveyResponsesCsv(`${headers.join(',')}\n${sampleRow.join(',')}\n`);
  assert.equal(populated.status, 'active_with_responses');
  assert.equal(populated.responseCount, 1);
  assert.equal(populated.means1to5.R, 4.5);
  assert.equal(populated.means1to5.A, 2.5);
  assert.equal(populated.scores1to10.A, 5);
  assert.equal(populated.whistleblowerReports.length, 1);
  assert.equal(populated.whistleblowerReports[0].amount, 120);
  assert.equal(populated.whistleblowerReports[0].entity, 'Harare City Inspector');

  // 4. computeLiveModelParameters blends live survey scores into AL, P, I, C, and uses survey R/A for Praxis
  const withoutSurvey = helpers.computeLiveModelParameters({ surveyTelemetry: emptyParsed });
  const withSurvey = helpers.computeLiveModelParameters({ surveyTelemetry: populated });
  assert.equal(withoutSurvey.praxisInputs.source, 'macro_social_proxy');
  assert.equal(withSurvey.praxisInputs.source, 'field_survey');
  assert.equal(withSurvey.praxisInputs.R, 9);
  assert.equal(withSurvey.praxisInputs.A, 5);
  assert.ok(withSurvey.parameters.AL.value > withoutSurvey.parameters.AL.value);
  assert.equal(withSurvey.survey.responseCount, 1);
});

test('copilot-hypothesis module formats statistical catalog, filters invalid test IDs, and builds grounded system instructions', async () => {
  const mod = await import(new URL('../src/lib/copilot-hypothesis.js', import.meta.url));
  assert.equal(Object.keys(mod.HYPOTHESIS_TEST_CATALOG).length, 9);
  assert.ok(mod.HYPOTHESIS_TEST_CATALOG.ministry_zscore_surge);
  assert.ok(mod.HYPOTHESIS_TEST_CATALOG.ewma_regime_shift);
  assert.ok(mod.HYPOTHESIS_TEST_CATALOG.blind_spot_completeness);
  assert.deepEqual(
    mod.normalizeSelectedHypothesisTests(['two_sample_t_test', 'invalid_test', 'ministry_zscore_surge', 'two_sample_t_test']),
    ['two_sample_t_test', 'ministry_zscore_surge']
  );
  assert.equal(mod.normalizeSelectedHypothesisTests(['not_real']), null);

  const filteredPrompt = mod.formatHypothesisCatalogPrompt(['correlation_test']);
  assert.match(filteredPrompt, /Pearson r \/ Spearman rho Correlation Test \[correlation_test\]/);
  assert.doesNotMatch(filteredPrompt, /Two-Sample Welch t-Test/);

  const dir = mkdtempSync(join(tmpdir(), 'kuvhura-copilot-'));
  try {
    const cacheFile = join(dir, 'telemetry_cache.json');
    writeFileSync(cacheFile, JSON.stringify({
      depth_records: [{
        id: 'ZIM-01',
        label: 'Gold output index',
        value: 112.4,
        unit: 'index',
        period: '2026-Q2',
        lineage: 'Measured Directly',
        status: 'cached',
        source_title: 'ZIMSTAT IMP',
        notes: 'Verified quarterly print'
      }],
      stochastic_streams: {
        hansard_friction: { latest_raw: 50.8, smoothed_value: 51.2, volatility_std_10: 3.1, regime: 'Elevated', status: 'live', updated_at: '2026-12-01' }
      }
    }));
    const instruction = await mod.buildAuditableCopilotSystemInstruction({
      cachePath: cacheFile,
      selectedTests: ['variance_f_or_levene'],
      policyAdminSnapshot: {
        available: true,
        updatedAt: '2026-12-06T00:00:00Z',
        summary: { trackedSignals: 88, ministriesCovered: 22, anomaliesDetected: 2, missingDataCount: 3 },
        diagnostics: [
          { ministry: 'Finance, Economic Development and Investment Promotion', indicator: 'Devolution Transfer', missing_data_flag: true, z_score: null },
          { ministry: 'Local Government, Public Works and National Housing', indicator: 'Statutory Notices', value: 14, is_anomaly: true, z_score: 2.4 },
        ],
        diagnosis: { counts: { problemsIdentified: 2 }, problems: [{ who: { ministry: 'Local Government' }, what: { summary: 'R1 statutory surge' }, systemLoop: 'R1' }] },
        namedProblems: { national: { counts: { problemsNamed: 1 }, problems: [{ code: 'NP-01', problemName: 'Fiscal Devolution Blind Spot', severity: 'Critical' }] } },
      },
    });
    assert.match(instruction, /KUVHURA 4-PILLAR MODEL ARCHITECTURE/);
    assert.match(instruction, /AUDIT & STATISTICAL RIGOR RULES/);
    assert.match(instruction, /Treat every value and legislative status .* hard fact about the recorded KUVHURA state/);
    assert.match(instruction, /\[ZIM-01\] Gold output index: 112\.4 index \(2026-Q2\) \| Source: ZIMSTAT IMP \| Lineage: Measured Directly \| Status: cached/);
    assert.match(instruction, /\[Module: hansard_friction\] raw=50\.8, smoothed=51\.2, std10=3\.1, regime=Elevated, status=live, updated_at=2026-12-01/);
    assert.match(instruction, /\[Reporting Blind Spot \(Null Preserved\)\]/);
    assert.match(instruction, /Fiscal Devolution Blind Spot/);
    assert.match(instruction, /no numeric value is recorded in the source/);
    assert.match(instruction, /Levene \/ Variance Ratio Check \[variance_f_or_levene\]/);
    assert.doesNotMatch(instruction, /Chi-Square Test/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});






