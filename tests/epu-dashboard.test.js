import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('EPU share view reports unavailable data and becomes usable when data arrives', () => {
  const html = readFileSync(new URL('../epu_telemetry_dashboard.html', import.meta.url), 'utf8');
  const start = html.indexOf('function generateShareView(epu)');
  const end = html.indexOf('function copyToClipboard()', start);
  assert.ok(start >= 0 && end > start);
  const elements = { shareText: { value: '' }, copyShareBtn: { disabled: false } };
  const generate = runInNewContext(`${html.slice(start, end)}; generateShareView`, {
    document: { getElementById: id => elements[id] },
    formatSampleIndex: value => ({ display: String(value) }),
    formatNumber: value => String(value)
  });
  generate(null);
  assert.match(elements.shareText.value, /No EPU data available/);
  assert.equal(elements.copyShareBtn.disabled, true);
  generate({ rows: [{ month: '2026-01', epu_index: 42, epu_3m_ma: 40, outlets: {} }] });
  assert.equal(elements.copyShareBtn.disabled, false);
  assert.match(elements.shareText.value, /2026-01.*42/);
  generate({ rows: [] });
  assert.equal(elements.copyShareBtn.disabled, true);
});
