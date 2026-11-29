import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

function makeBridge() {
  const sheets = new Map();
  function makeSheet(name) {
    const sheet = {
      name, rows: [], formulas: new Map(),
      getLastRow() { return this.rows.length; },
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
