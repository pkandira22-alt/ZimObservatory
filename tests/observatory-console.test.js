import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('console switches views with keyboard and mirrors live and unavailable states', () => {
  const elements = new Map();
  function element(id, text = '', classes = []) {
    const names = new Set(classes);
    const el = {
      id, textContent: text, hidden: false, tabIndex: 0, nodeType: 1,
      attributes: {}, listeners: {}, box: null, offsetWidth: 1,
      classList: {
        add: name => names.add(name),
        remove: name => names.delete(name),
        contains: name => names.has(name),
        toggle: (name, enabled) => enabled ? names.add(name) : names.delete(name)
      },
      setAttribute(name, value) { this.attributes[name] = value; },
      getAttribute(name) { return this.attributes[name]; },
      addEventListener(name, callback) { this.listeners[name] = callback; },
      closest() { return this.box; },
      focus() { this.focused = true; }
    };
    elements.set(id, el);
    return el;
  }
  const tabs = ['Overview', 'Policy', 'Spatial'].map(name => {
    const tab = element(`tab${name}`);
    tab.attributes['aria-controls'] = `panel${name}`;
    element(`panel${name}`).hidden = name !== 'Overview';
    return tab;
  });
  const list = element('tabList');
  list.hidden = true;
  const phi = element('hscDurability', '--', ['hsc-val']);
  const mirror = element('consolePhi', '--', ['hsc-val']);
  const note = element('hscPraxisNote', 'Survey unavailable; retrying');
  note.box = element('sourceBox');
  const mirrorNote = element('consoleYieldNote', '');
  mirrorNote.box = element('targetBox');
  const anomalies = element('component9AnomalyCount', '--');
  const mirrorAnomalies = element('consoleAnomalies', '--', ['hsc-val']);
  let observer;
  class MutationObserver {
    constructor(callback) { this.callback = callback; observer = this; }
    observe() {}
  }
  const document = {
    querySelectorAll: () => tabs,
    querySelector: () => list,
    getElementById: id => elements.get(id) || null
  };
  runInNewContext(readFileSync(new URL('../observatory-console.js', import.meta.url), 'utf8'), { document, MutationObserver });
  assert.equal(list.hidden, false);
  assert.equal(note.box.classList.contains('console-pending'), true);
  assert.equal(mirrorNote.box.classList.contains('console-pending'), true);

  let prevented = false;
  tabs[0].listeners.keydown({ key: 'ArrowLeft', preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(tabs[2].attributes['aria-selected'], 'true');
  assert.equal(tabs[2].focused, true);
  assert.equal(elements.get('panelSpatial').hidden, false);
  assert.equal(elements.get('panelOverview').hidden, true);
  tabs[1].listeners.click();
  assert.equal(elements.get('panelPolicy').hidden, false);
  assert.equal(tabs[2].tabIndex, -1);

  phi.textContent = 'Φ 19.6';
  anomalies.textContent = '4';
  note.textContent = 'Survey · 3 valid responses';
  observer.callback([phi, anomalies, note].map(target => ({ target })));
  assert.equal(mirror.textContent, 'Φ 19.6');
  assert.equal(mirrorAnomalies.textContent, '4');
  assert.equal(mirror.classList.contains('console-changed'), true);
  assert.equal(mirrorNote.textContent, note.textContent);
  assert.equal(note.box.classList.contains('console-pending'), false);
  note.textContent = 'pending_live_ingest';
  observer.callback([{ target: note }]);
  assert.equal(mirrorNote.box.classList.contains('console-pending'), true);
});
