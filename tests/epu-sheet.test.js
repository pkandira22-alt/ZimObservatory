import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

function makeBridge() {
  const sheets = new Map();
  function makeSheet(name) {
    const sheet = {
      name, rows: [], formulas: new Map(),
      frozenRows: 0,
      headerStyle: { background: null, fontColor: null, fontWeight: null },
      getLastRow() { return this.rows.length; },
      getLastColumn() { return this.rows[0]?.length || 0; },
      getMaxRows() { return 1000; },
      getDataRange() { return { getValues: () => this.rows }; },
      setFrozenRows(n) { this.frozenRows = n; },
      insertRowsAfter() {},
      getRange(row, col, height, width) {
        const range = {
          getValues: () => Array.from({ length: height }, (_, r) =>
            Array.from({ length: width }, (_, c) => sheet.rows[row + r - 1]?.[col + c - 1] ?? '')),
          getDisplayValues: () => range.getValues().map(values => values.map(String)),
          getFormulas: () => Array.from({ length: height }, (_, r) =>
            Array.from({ length: width }, (_, c) => sheet.formulas.get(`${row + r},${col + c}`) || '')),
          setValues(values) {
            values.forEach((valuesRow, r) => valuesRow.forEach((value, c) => {
              sheet.rows[row + r - 1] ||= [];
              sheet.rows[row + r - 1][col + c - 1] = value;
            }));
            return range;
          },
          setBackground(color) {
            if (row === 1) sheet.headerStyle.background = color;
            return range;
          },
          setFontColor(color) {
            if (row === 1) sheet.headerStyle.fontColor = color;
            return range;
          },
          setFontWeight(weight) {
            if (row === 1) sheet.headerStyle.fontWeight = weight;
            return range;
          },
          offset(r, c, h, w) { return sheet.getRange(row + r, col + c, h, w); },
          setNumberFormat() { return range; },
        };
        return range;
      },
    };
    sheets.set(name, sheet);
    return sheet;
  }
  const spreadsheet = {
    getSheetByName: name => sheets.get(name),
    insertSheet: makeSheet,
  };
  const code = readFileSync(new URL('../automation/google_apps_script.gs', import.meta.url), 'utf8');
  const context = {
    SpreadsheetApp: { getActiveSpreadsheet: () => spreadsheet },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'secret' }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: text => ({ text, setMimeType() { return this; } }),
    },
  };
  runInNewContext(code, context);
  return { context, sheets, makeSheet };
}

test('EPU sample upserts by month without touching official sheet or extra columns', () => {
  const { context, sheets, makeSheet } = makeBridge();
  const official = makeSheet('Zimbabwe EPU Index');
  official.rows[24] = ['official', 'keep', 'formula'];
  context.upsertEpuSamples([['2026-11', 1, 2, 0, 0, 0, 0]]);
  const sample = sheets.get('EPU RSS Sample');
  sample.rows[1][9] = 'preserve';
  context.upsertEpuSamples([['2026-11', 2, 3, 0, 0, 0, 0], ['2026-12', 0, 1, 0, 0, 0, 0]]);
  assert.equal(sample.rows.length, 3);
  assert.deepEqual(sample.rows[1].slice(0, 3), ['2026-11', 2, 3]);
  assert.equal(sample.rows[1][9], 'preserve');
  assert.deepEqual(official.rows[24], ['official', 'keep', 'formula']);
});

test('EPU sample rejects bad data and refuses to replace formulas', () => {
  const { context, sheets } = makeBridge();
  assert.equal(context.validateEpuRows([['2026-11', 2, 1, 0, 0, 0, 0]]), false);
  context.upsertEpuSamples([['2026-11', 1, 2, 0, 0, 0, 0]]);
  const sample = sheets.get('EPU RSS Sample');
  sample.formulas.set('2,2', '=1+1');
  assert.throws(() => context.upsertEpuSamples([['2026-11', 0, 2, 0, 0, 0, 0]]), /contains formulas/);
  assert.equal(sample.rows[1][1], 1);
});

test('archive sync writes only to the new sample tab, leaving social and official data alone', () => {
  const { context, sheets, makeSheet } = makeBridge();
  const official = makeSheet('Zimbabwe EPU Index');
  const social = makeSheet('SocialTelemetry');
  official.rows[0] = ['official'];
  social.rows[0] = ['social'];
  const result = JSON.parse(context.doPost({postData: {contents: JSON.stringify({
    token: 'secret', type: 'epu_archive', rows: [['2026-11', 1, 2, 0, 0, 0, 0]],
  })}}).text);
  assert.equal(result.epuRowsWritten, 1);
  assert.equal(sheets.get('EPU Accumulated Sample').rows[1][8], 'bbd_zw_v2_accumulated_rss');
  assert.deepEqual(official.rows[0], ['official']);
  assert.deepEqual(social.rows[0], ['social']);
});

test('seven-outlet archive uses its own tab and preserves older sheets', () => {
  const { context, sheets, makeSheet } = makeBridge();
  const old = makeSheet('EPU Accumulated Sample');
  old.rows[0] = ['old data'];
  const social = makeSheet('SocialTelemetry');
  social.rows[0] = ['social'];
  const rows = [['2026-11', 1, 2, 0, 0, 2, 3, 0, 0, 0, 1, 1, 1, 0, 2]];
  const result = JSON.parse(context.doPost({postData: {contents: JSON.stringify({
    token: 'secret', type: 'epu_archive_v3', rows,
  })}}).text);
  assert.equal(result.status, 'success');
  assert.equal(result.epuRowsWritten, 1);
  const sample = sheets.get('EPU Seven-Outlet Sample');
  assert.equal(sample.rows[0][13], 'Zimbabwe Independent EPU');
  assert.equal(sample.rows[1][16], 'bbd_zw_v3_seven_outlet_rss');
  assert.deepEqual(sample.rows[1].slice(0, 15), rows[0]);
  assert.deepEqual(old.rows[0], ['old data']);
  assert.deepEqual(social.rows[0], ['social']);
  const invalid = JSON.parse(context.doPost({postData: {contents: JSON.stringify({
    token: 'secret', type: 'epu_archive_v3', rows: [['2026-11', 1, 2, 0, 0, 0, 0]],
  })}}).text);
  assert.equal(invalid.status, 'error');
});

test('telemetry sync upserts dedicated tabs without overwriting existing survey or formulas', () => {
  const { context, sheets, makeSheet } = makeBridge();
  for (const name of ['Form responses 1', 'Zimbabwe EPU Index', 'Whistleblower & Corruption Dossier']) {
    makeSheet(name).rows[0] = ['preserve'];
  }
  const post = groups => JSON.parse(context.doPost({postData: {contents: JSON.stringify({
    token: 'secret', type: 'telemetry_snapshot_v1', groups,
  })}}).text);
  const row = ['key1', '2026-12-01', '=untrusted', 4, '', '2026', 'cached', '', 'source'];
  assert.equal(post({ Telemetry_Depth: [row] }).status, 'success');
  const sheet = sheets.get('Telemetry_Depth');
  assert.equal(sheet.rows[1][2], "'=untrusted");
  assert.equal(post({ Telemetry_Depth: [[...row.slice(0, 3), 5, ...row.slice(4)]] }).rowsWritten, 1);
  assert.equal(sheet.rows.length, 2);
  assert.equal(sheet.rows[1][3], 5);
  sheet.formulas.set('2,4', '=2+2');
  assert.equal(post({ Telemetry_Depth: [row] }).status, 'error');
  assert.equal(sheet.rows[1][3], 5);
  assert.equal(post({ 'Form responses 1': [row] }).status, 'error');
  for (const name of ['Form responses 1', 'Zimbabwe EPU Index', 'Whistleblower & Corruption Dossier']) {
    assert.deepEqual(sheets.get(name).rows[0], ['preserve']);
  }
});

test('publisher rows match bridge schema and clear prior model values when the survey is below threshold', async () => {
  const { buildTelemetryGroups } = await import('../src/lib/sheets-telemetry.js');
  const { context, sheets } = makeBridge();
  const write = groups => JSON.parse(context.doPost({postData: {contents: JSON.stringify({
    token: 'secret', type: 'telemetry_snapshot_v1', groups,
  })}}).text);
  const model = {
    available: true, praxisInputs: { source: 'field_survey' }, survey: { responseCount: 5 },
    derived: { phi: 19.4, praxis: 1.3, regimeState: 'model state' },
  };
  assert.equal(write(buildTelemetryGroups({ model })).status, 'success');
  const sheet = sheets.get('Telemetry_Phi_Praxis');
  assert.equal(sheet.rows[1][3], 19.4);
  model.survey.responseCount = 4;
  assert.equal(write(buildTelemetryGroups({ model })).status, 'success');
  assert.equal(sheet.rows[1][3], '');
  assert.equal(sheet.rows[1][6], 'withheld_or_unavailable');
});

test('Apps Script bridge writes Telemetry_Policy_Admin and Telemetry_Policy_4W_Diagnosis tabs safely', async () => {
  const { buildTelemetryGroups } = await import('../src/lib/sheets-telemetry.js');
  const { context, sheets } = makeBridge();
  const groups = buildTelemetryGroups({
    policyAdmin: {
      available: true,
      updatedAt: '2026-12-05T10:00:00Z',
      summary: { status: 'healthy', trackedSignals: 19, anomalyCount: 1 },
      diagnostics: [
        {
          space_time_key: 'Finance|Harare|2026-12|si_count',
          ministry: 'Finance, Economic Development and Investment Promotion',
          locality: 'Harare',
          period: '2026-12',
          indicator: '=cmd_inject',
          value: 9,
          z_score: 1.9,
          anomaly_flag: true,
        },
      ],
      diagnosis: {
        status: 'ok',
        generated_at: '2026-12-05T10:00:00Z',
        summary: { problems_identified: 1 },
        cluster_stress: [],
        problems: [
          {
            id: 'p1',
            severity: 'high',
            who: { ministry: 'Finance', summary: 'Treasury' },
            where: { locality: 'Harare', summary: 'Harare' },
            what: { problem_type: 'anomaly_surge', z_score: 1.9, summary: 'Surge' },
            when: { period: '2026-12', summary: '2026-12' },
            system_dynamics: { loop_id: 'R1', loop_name: 'R1 Loop' },
          },
        ],
      },
    },
  }, '2026-12-05T10:00:00Z');

  const res = JSON.parse(context.doPost({
    postData: { contents: JSON.stringify({ token: 'secret', type: 'telemetry_snapshot_v1', groups }) },
  }).text);
  assert.equal(res.status, 'success');
  assert.ok(sheets.get('Telemetry_Policy_Admin').rows.length >= 4);
  assert.ok(sheets.get('Telemetry_Policy_4W_Diagnosis').rows.length >= 3);
  const getRes = JSON.parse(context.doGet().text);
  assert.ok(getRes.telemetryTabs.includes('Telemetry_Policy_Admin'));
  assert.ok(getRes.telemetryTabs.includes('Telemetry_Policy_4W_Diagnosis'));
  assert.deepEqual(sheets.get('Telemetry_Policy_Admin').headerStyle, {
    background: '#1E293B',
    fontColor: '#F8FAFC',
    fontWeight: 'bold',
  });
  assert.equal(sheets.get('Telemetry_Policy_Admin').frozenRows, 1);
});

test('applyThemeToSheet styles PolicyAdminMinistries and telemetry tabs with KUVHURA dark frozen header', () => {
  const { context, makeSheet } = makeBridge();
  const policySheet = makeSheet('PolicyAdminMinistries');
  policySheet.rows[0] = ['Ministry', 'Indicator', 'Value', 'Z-Score'];
  assert.equal(context.applyThemeToSheet(), true);
  assert.deepEqual(policySheet.headerStyle, {
    background: '#1E293B',
    fontColor: '#F8FAFC',
    fontWeight: 'bold',
  });
  assert.equal(policySheet.frozenRows, 1);
  assert.equal(context.applyThemeToAllTelemetrySheets(), 1);
});

test('Apps Script bridge writes all 24 telemetry & codebook tabs and safely updates Executive Summary & Framework Overview idempotently', async () => {
  const { buildTelemetryGroups } = await import('../src/lib/sheets-telemetry.js');
  const { context, sheets, makeSheet } = makeBridge();

  // Support real row-shifting insertRowsAfter in mock for Framework Overview test
  const overview = makeSheet('Executive Summary & Framework Overview');
  overview.insertRowsAfter = function insertRowsAfter(afterRow, count) {
    const blanks = Array.from({ length: count }, () => ['', '', '', '', '', '']);
    this.rows.splice(afterRow, 0, ...blanks);
  };
  overview.rows = [
    ['KUVHURA OBSERVATORY: REALIZED PRAXIS & REGIME DURABILITY ANALYTICAL FRAMEWORK', '', '', '', '', ''],
    ['1. OBSERVATORY MANDATE & ANALYTICAL PILLARS', '', '', '', '', ''],
    ['PILLAR I', 'Regime Durability Model (Φ)', '', '', '', ''],
    ['PILLAR II', 'Realized Praxis Yield (Yp)', '', '', '', ''],
    ['PILLAR III', 'Empirical Evidence & Audit Series', '', '', '', ''],
    ['2. MASTER OBSERVATORY KPI SCORECARDS & SYSTEMIC EQUILIBRIUM', '', '', '', '', ''],
    ['Adjusted Regime Durability Index (Φ_adj)', 24.15, 'Ratio', '< 25.00', 'Protracted Crisis', 24.15],
    ['3. WORKBOOK ARCHITECTURE & MODULE NAVIGATION DIRECTORY', '', '', '', '', ''],
    ['Sheet 10', 'Zimbabwe EPU Index', 'BBD index', 'EPU_t', 'Normalized Index', 'Analysts'],
  ];

  const groups = buildTelemetryGroups({}, '2026-12-05T12:00:00Z');
  const writeRes = JSON.parse(context.doPost({
    postData: { contents: JSON.stringify({ token: 'secret', type: 'telemetry_snapshot_v1', groups }) },
  }).text);
  assert.equal(writeRes.status, 'success');
  assert.ok(sheets.get('Codebook_Elements_Units').rows.length > 50);
  assert.ok(sheets.get('Codebook_Ministries_Units').rows.length > 80);
  assert.equal(sheets.get('Codebook_Problem_Taxonomy').rows.length, 22); // header + 21 rows

  const getRes = JSON.parse(context.doGet().text);
  assert.equal(getRes.bridgeVersion, 'codebook_v5');
  assert.equal(getRes.telemetryTabs.length, 24);

  // First run appends Pillar IV, 7 live-linked KPIs, Sheets 11-17, and Section 4 Abbreviations Glossary
  const fw1 = JSON.parse(context.doPost({
    postData: { contents: JSON.stringify({ token: 'secret', type: 'update_framework_overview_v1' }) },
  }).text);
  assert.equal(fw1.status, 'success');
  assert.equal(fw1.result.added.pillarIV, true);
  assert.equal(fw1.result.added.kpisAdded, 7);
  assert.equal(fw1.result.added.sheetsAdded, 7);
  assert.ok(fw1.result.added.abbreviationsAdded >= 45);
  assert.ok(overview.rows.some(r => r[0] === 'PILLAR IV'));
  assert.ok(overview.rows.some(r => r[0] === 'Deterministically Named Empirical Problems' && String(r[1]).includes('Telemetry_Policy_Named_Problems')));
  assert.ok(overview.rows.some(r => r[0] === 'Sheet 14' && r[1] === 'Codebook_Elements_Units'));
  assert.ok(overview.rows.some(r => r[0] === '4. GLOSSARY OF ABBREVIATIONS, SYMBOLS & INSTITUTIONAL ACRONYMS'));
  assert.ok(overview.rows.some(r => r[0] === 'IEFR' && r[1] === 'Informal Extraction Friction Ratio'));
  assert.ok(overview.rows.some(r => r[0] === 'RBZ / ZIMRA' && r[1].includes('Reserve Bank of Zimbabwe')));
  const rowCountAfterFirst = overview.rows.length;

  // Second run is strictly idempotent (zero duplicate rows added)
  const fw2 = JSON.parse(context.doPost({
    postData: { contents: JSON.stringify({ token: 'secret', type: 'update_framework_overview_v1' }) },
  }).text);
  assert.equal(fw2.result.added.pillarIV, false);
  assert.equal(fw2.result.added.kpisAdded, 0);
  assert.equal(fw2.result.added.sheetsAdded, 0);
  assert.equal(fw2.result.added.abbreviationsAdded, 0);
  assert.equal(overview.rows.length, rowCountAfterFirst);
});


