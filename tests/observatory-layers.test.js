import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('layer highlights follow telemetry changes without changing displayed values', () => {
  function node(text) {
    const classes = new Set();
    return {
      nodeType: 1, textContent: text, offsetWidth: 1,
      classList: {
        add: name => classes.add(name),
        remove: name => classes.delete(name),
        toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name),
        contains: name => classes.has(name)
      }
    };
  }
  const value = node('--');
  const status = node('Survey unavailable; retrying');
  let observer;
  class MutationObserver {
    constructor(callback) { this.callback = callback; observer = this; }
    observe() {}
  }
  const document = {
    querySelectorAll: selector => selector.startsWith('[id^="home-kpi-"]') ? [value] :
      selector.startsWith('#dualEngineStatus') ? [status] : []
  };
  runInNewContext(readFileSync(new URL('../observatory-layers.js', import.meta.url), 'utf8'), {
    document, window: {}, MutationObserver
  });
  assert.equal(status.classList.contains('layer-pending'), true);
  value.textContent = '25.1%';
  status.textContent = 'Updated';
  observer.callback([{ target: value }, { target: status }]);
  assert.equal(value.textContent, '25.1%');
  assert.equal(value.classList.contains('layer-updated'), true);
  assert.equal(status.classList.contains('layer-pending'), false);
  status.textContent = 'pending_live_ingest';
  observer.callback([{ target: status }]);
  assert.equal(status.classList.contains('layer-pending'), true);
});

test('shared layer assets are included and served by both dashboard backends', () => {
  const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  for (const page of ['index.html', 'structural-telemetry.html', 'systemic-risk.html', 'epu_telemetry_dashboard.html']) {
    const html = read(page);
    assert.match(html, /observatory-layers\.css/);
    assert.match(html, /observatory-layers\.js/);
  }
  for (const asset of ['observatory-layers.css', 'observatory-layers.js', 'observatory-console.js', 'chart-interactions.js']) {
    assert.ok(read('server.js').includes(`'/${asset}'`));
    assert.ok(read('server.py').includes(`"/${asset}"`));
    assert.ok(read('service-worker.js').includes(`'./${asset}'`));
  }
});
