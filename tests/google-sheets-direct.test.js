import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractSpreadsheetId,
  inspectSpreadsheet,
  syncWorkbookDirect,
  POLICY_AND_CODEBOOK_TABS,
  TELEMETRY_SHEET_TABS as DIRECT_TELEMETRY_SHEET_TABS,
} from '../src/lib/google-sheets-direct.js';
import {
  buildTelemetryGroups,
  TELEMETRY_SHEET_TABS as TELEMETRY_MODULE_TABS,
} from '../src/lib/sheets-telemetry.js';

function createMockSheetsApi(initialSheets = []) {
  const sheets = new Map();
  let nextSheetId = 100;
  for (const s of initialSheets) {
    sheets.set(s.title, {
      sheetId: s.sheetId ?? nextSheetId++,
      title: s.title,
      rows: s.rows.map((r) => [...r]),
      gridRows: s.gridRows ?? 1000,
    });
  }

  function parseRange(rangeStr) {
    const clean = decodeURIComponent(rangeStr);
    const bang = clean.indexOf('!');
    const rawTitle = bang >= 0 ? clean.slice(0, bang) : clean;
    const title = rawTitle.replace(/^'/, '').replace(/'$/, '').replace(/''/g, "'");
    const a1 = bang >= 0 ? clean.slice(bang + 1) : 'A1:I5000';
    const match = a1.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/i);
    if (!match) return { title, startRow: 1, endRow: 5000 };
    return {
      title,
      startRow: Number(match[2]),
      endRow: Number(match[4]),
    };
  }

  const fetchImpl = async (url, options = {}) => {
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : null;
    assert.equal(options.headers?.Authorization, 'Bearer test-oauth-token-123456');

    // GET metadata
    if (method === 'GET' && url.includes('?fields=')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          spreadsheetId: '1AbCdEfGhIjKlMnOpQrStUvWxYz123456',
          properties: { title: 'KUVHURA Master Working Document' },
          sheets: Array.from(sheets.values()).map((s, index) => ({
            properties: {
              sheetId: s.sheetId,
              title: s.title,
              index,
              gridProperties: { rowCount: s.gridRows, columnCount: 9 },
            },
          })),
        }),
      };
    }

    // GET single values range
    if (method === 'GET' && url.includes('/values/') && !url.includes('values:batchGet')) {
      const m = url.match(/\/values\/([^?]+)/);
      const parsed = parseRange(m[1]);
      const sheet = sheets.get(parsed.title);
      const slice = sheet ? sheet.rows.slice(parsed.startRow - 1, parsed.endRow) : [];
      return {
        ok: true,
        status: 200,
        json: async () => ({ values: slice }),
      };
    }

    // GET values:batchGet
    if (method === 'GET' && url.includes('/values:batchGet')) {
      const parsedUrl = new URL(url);
      const ranges = parsedUrl.searchParams.getAll('ranges');
      const valueRanges = ranges.map((r) => {
        const parsed = parseRange(r);
        const sheet = sheets.get(parsed.title);
        return {
          range: r,
          values: sheet ? sheet.rows.slice(parsed.startRow - 1, parsed.endRow) : [],
        };
      });
      return {
        ok: true,
        status: 200,
        json: async () => ({ valueRanges }),
      };
    }

    // POST :batchUpdate (structural & style requests)
    if (method === 'POST' && url.endsWith(':batchUpdate') && !url.includes('/values:batchUpdate')) {
      const replies = [];
      for (const req of body.requests || []) {
        if (req.addSheet) {
          const sheetId = nextSheetId++;
          const title = req.addSheet.properties.title;
          const gridRows = req.addSheet.properties.gridProperties?.rowCount || 1000;
          sheets.set(title, { sheetId, title, rows: [], gridRows });
          replies.push({
            addSheet: {
              properties: { sheetId, title, gridProperties: { rowCount: gridRows, columnCount: 9 } },
            },
          });
        } else if (req.insertDimension) {
          const target = Array.from(sheets.values()).find((s) => s.sheetId === req.insertDimension.range.sheetId);
          const count = req.insertDimension.range.endIndex - req.insertDimension.range.startIndex;
          const blanks = Array.from({ length: count }, () => ['', '', '', '', '', '']);
          target.rows.splice(req.insertDimension.range.startIndex, 0, ...blanks);
          replies.push({});
        } else if (req.appendDimension) {
          const target = Array.from(sheets.values()).find((s) => s.sheetId === req.appendDimension.sheetId);
          target.gridRows += req.appendDimension.length;
          replies.push({});
        } else {
          replies.push({});
        }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ replies }),
      };
    }

    // POST /values:batchUpdate
    if (method === 'POST' && url.endsWith('/values:batchUpdate')) {
      for (const item of body.data || []) {
        const parsed = parseRange(item.range);
        const sheet = sheets.get(parsed.title);
        assert.ok(sheet, `Sheet ${parsed.title} must exist before writing values`);
        item.values.forEach((rowVals, offset) => {
          const idx = parsed.startRow - 1 + offset;
          while (sheet.rows.length <= idx) sheet.rows.push([]);
          sheet.rows[idx] = [...rowVals];
        });
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ totalUpdatedRows: body.data?.length || 0 }),
      };
    }

    throw new Error(`Unexpected mock Sheets API request: ${method} ${url}`);
  };

  return { sheets, fetchImpl };
}

test('extractSpreadsheetId parses standard edit URLs, raw IDs, and rejects published-only links', () => {
  assert.equal(
    extractSpreadsheetId('https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz123456/edit#gid=0'),
    '1AbCdEfGhIjKlMnOpQrStUvWxYz123456'
  );
  assert.equal(
    extractSpreadsheetId('1AbCdEfGhIjKlMnOpQrStUvWxYz123456'),
    '1AbCdEfGhIjKlMnOpQrStUvWxYz123456'
  );
  assert.throws(
    () => extractSpreadsheetId('https://docs.google.com/spreadsheets/d/e/2PACX-1vTestPublishedKey/pubhtml'),
    /read-only published link/
  );
  assert.throws(() => extractSpreadsheetId('short'), /Invalid Google Sheet/);
});

test('inspectSpreadsheet detects missing tabs and missing Sheet 1 sections including Abbreviations Glossary', async () => {
  const { fetchImpl } = createMockSheetsApi([
    {
      sheetId: 0,
      title: 'Executive Summary & Framework Overview',
      rows: [
        ['KUVHURA OBSERVATORY'],
        ['PILLAR I', 'Regime Durability'],
        ['PILLAR II', 'Praxis'],
        ['PILLAR III', 'Audit'],
        ['Adjusted Regime Durability Index (Φ_adj)', '24.15'],
        ['Sheet 10', 'Zimbabwe EPU Index'],
      ],
    },
  ]);

  const inspection = await inspectSpreadsheet({
    spreadsheetId: '1AbCdEfGhIjKlMnOpQrStUvWxYz123456',
    accessToken: 'test-oauth-token-123456',
    fetchImpl,
  });

  assert.equal(inspection.title, 'KUVHURA Master Working Document');
  assert.equal(inspection.missingTelemetryTabs.length, 24);
  assert.equal(inspection.missingPolicyCodebookTabs.length, 6);
  assert.equal(inspection.sheet1.found, true);
  assert.equal(inspection.sheet1.hasPillarIV, false);
  assert.equal(inspection.sheet1.hasPolicyKpis, false);
  assert.equal(inspection.sheet1.hasSheets11To17, false);
  assert.equal(inspection.sheet1.hasGlossary, false);
});

test('syncWorkbookDirect creates missing tabs, writes codebook & policy data, preserves formulas, and adds Section 4 Abbreviations Glossary idempotently', async () => {
  const { sheets, fetchImpl } = createMockSheetsApi([
    {
      sheetId: 0,
      title: 'Executive Summary & Framework Overview',
      rows: [
        ['KUVHURA OBSERVATORY', '', '', '', '', ''],
        ['PILLAR I', 'Regime Durability Model (Φ)', '', '', '', ''],
        ['PILLAR II', 'Realized Praxis Yield (Yp)', '', '', '', ''],
        ['PILLAR III', 'Empirical Evidence & Audit Series', '', '', '', ''],
        ['Adjusted Regime Durability Index (Φ_adj)', '24.15', 'Ratio', '< 25.00', 'Fragile', '24.15'],
        ['Sheet 10', 'Zimbabwe EPU Index', 'BBD', 'EPU_t', 'Index', 'Analysts'],
      ],
    },
    {
      sheetId: 1,
      title: 'Telemetry_Policy_Admin',
      rows: [
        ['Key', 'Synced At', 'Metric', 'Value', 'Unit', 'Period', 'Status', 'Lineage', 'Source'],
        ['k_existing_formula', '2026-12-01', 'Custom Formula Metric', '=SUM(1,2)', 'signals', '', '', '', 'User'],
      ],
    },
  ]);

  const groups = buildTelemetryGroups({
    policyAdmin: {
      available: true,
      updatedAt: '2026-12-05T13:00:00Z',
      summary: { trackedSignals: 92, activeMinistries: 15, anomalyCount: 1, missingDataCount: 2 },
      diagnostics: [],
      diagnosis: { generatedAt: '2026-12-05T13:00:00Z', counts: { problemsIdentified: 3 }, problems: [] },
      namedProblems: { national: { counts: { problemsNamed: 4 }, problems: [] }, byMinistry: [] },
    },
  }, '2026-12-05T13:00:00Z');

  // Inject an incoming row colliding with the existing formula row to prove formula protection
  groups.Telemetry_Policy_Admin.unshift([
    'k_existing_formula', '2026-12-05T13:00:00Z', '=EVIL()', 999, 'signals', '', '', '', 'Test',
  ]);

  const first = await syncWorkbookDirect({
    spreadsheetId: '1AbCdEfGhIjKlMnOpQrStUvWxYz123456',
    accessToken: 'test-oauth-token-123456',
    groups,
    mode: 'codebook_and_policy',
    updateSheet1: true,
    fetchImpl,
  });

  assert.equal(first.ok, true);
  // 5 of 6 tabs were missing (Telemetry_Policy_Admin already existed)
  assert.equal(first.tabsCreated.length, POLICY_AND_CODEBOOK_TABS.length - 1);
  assert.ok(first.tabsCreated.includes('Codebook_Elements_Units'));
  assert.ok(first.tabsCreated.includes('Codebook_Ministries_Units'));
  assert.ok(first.tabsCreated.includes('Codebook_Problem_Taxonomy'));
  assert.ok(first.tabsCreated.includes('Telemetry_Policy_Named_Problems'));
  assert.equal(first.skippedFormulaRows, 1);
  // Existing user formula row was strictly preserved
  assert.equal(sheets.get('Telemetry_Policy_Admin').rows[1][3], '=SUM(1,2)');

  // Sheet 1 received Pillar IV, 7 KPIs, Sheets 11-17, and Section 4 Abbreviations Glossary
  assert.equal(first.sheet1Added.pillarIV, true);
  assert.equal(first.sheet1Added.kpisAdded, 7);
  assert.equal(first.sheet1Added.sheetsAdded, 7);
  assert.ok(first.sheet1Added.abbreviationsAdded >= 45);

  const sheet1Rows = sheets.get('Executive Summary & Framework Overview').rows;
  assert.ok(sheet1Rows.some((r) => r[0] === '4. GLOSSARY OF ABBREVIATIONS, SYMBOLS & INSTITUTIONAL ACRONYMS'));
  assert.ok(sheet1Rows.some((r) => r[0] === 'IEFR' && r[1] === 'Informal Extraction Friction Ratio'));
  assert.ok(sheet1Rows.some((r) => r[0] === 'RBZ / ZIMRA'));
  const sheet1CountAfterFirst = sheet1Rows.length;

  // Second run is strictly idempotent
  const second = await syncWorkbookDirect({
    spreadsheetId: '1AbCdEfGhIjKlMnOpQrStUvWxYz123456',
    accessToken: 'test-oauth-token-123456',
    groups,
    mode: 'codebook_and_policy',
    updateSheet1: true,
    fetchImpl,
  });

  assert.equal(second.tabsCreated.length, 0);
  assert.equal(second.sheet1Added.pillarIV, false);
  assert.equal(second.sheet1Added.kpisAdded, 0);
  assert.equal(second.sheet1Added.sheetsAdded, 0);
  assert.equal(second.sheet1Added.abbreviationsAdded, 0);
  assert.equal(sheets.get('Executive Summary & Framework Overview').rows.length, sheet1CountAfterFirst);
});

test('syncWorkbookDirect full_workbook creates all 24 missing sheet tabs even when optional feeds are empty', async () => {
  const { sheets, fetchImpl } = createMockSheetsApi([
    {
      sheetId: 0,
      title: 'Executive Summary & Framework Overview',
      rows: [
        ['PILLAR III', 'Audit'],
        ['Adjusted Regime Durability Index (Φ_adj)', '24.15'],
        ['Sheet 10', 'Zimbabwe EPU Index'],
      ],
    },
  ]);

  const groups = buildTelemetryGroups({ includeCodebook: true }, '2026-12-06T00:00:00Z');
  const res = await syncWorkbookDirect({
    spreadsheetId: '1AbCdEfGhIjKlMnOpQrStUvWxYz123456',
    accessToken: 'test-oauth-token-123456',
    groups,
    mode: 'full_workbook',
    updateSheet1: true,
    fetchImpl,
  });

  assert.equal(res.ok, true);
  assert.equal(res.tabsCreated.length, 24);
  assert.ok(sheets.has('Telemetry_Policy_Admin'));
  assert.ok(sheets.has('Telemetry_Policy_4W_Diagnosis'));
  assert.ok(sheets.has('Telemetry_Policy_Named_Problems'));
  assert.ok(sheets.has('Codebook_Elements_Units'));
  assert.ok(sheets.has('Codebook_Ministries_Units'));
  assert.ok(sheets.has('Codebook_Problem_Taxonomy'));
  assert.ok(sheets.has('Telemetry_EPU_Sample'));
  assert.equal(sheets.get('Telemetry_EPU_Sample').rows[0][0], 'Key');
});

test('browser-safe google-sheets-direct TELEMETRY_SHEET_TABS matches sheets-telemetry.js identically', () => {
  assert.deepEqual([...DIRECT_TELEMETRY_SHEET_TABS], [...TELEMETRY_MODULE_TABS]);
  assert.equal(DIRECT_TELEMETRY_SHEET_TABS.length, 24);
});


