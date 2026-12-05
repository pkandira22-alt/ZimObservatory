import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

class Element {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.style = {};
    this.attributes = {};
    this.listeners = {};
    this.textContent = '';
  }
  append(...children) {
    for (const child of children) {
      if (child.parentElement) child.remove();
      this.children.push(child);
      child.parentElement = this;
    }
  }
  before(element) {
    const siblings = this.parentElement.children;
    siblings.splice(siblings.indexOf(this), 0, element);
    element.parentElement = this.parentElement;
  }
  remove() {
    if (!this.parentElement) return;
    const siblings = this.parentElement.children;
    siblings.splice(siblings.indexOf(this), 1);
    this.parentElement = null;
  }
  replaceChildren(...children) {
    this.children.forEach(child => { child.parentElement = null; });
    this.children = [];
    this.append(...children);
  }
  setAttribute(name, value) { this.attributes[name] = value; }
  hasAttribute(name) { return name in this.attributes; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  click() { this.listeners.click?.(); }
}

function setup({ id = 'dualEngineChart', plotly = null, failLoad = false } = {}) {
  let plugin;
  const head = new Element('head');
  if (failLoad) {
    const append = head.append.bind(head);
    head.append = (...children) => {
      append(...children);
      children.filter(child => child.tagName === 'script').forEach(child => child.onerror());
    };
  }
  const root = new Element('main');
  const container = new Element('div');
  const canvas = new Element('canvas');
  canvas.id = id;
  root.append(container);
  container.append(canvas);
  const window = {
    Plotly: plotly,
    __latestDualEngineTimeline: { timeline: [
      { date: 'A', phi: 90 },
      { date: 'B', phi: 10, social_volume: 4 }
    ] }
  };
  const document = { head, createElement: tag => new Element(tag) };
  const source = readFileSync(new URL('../chart-interactions.js', import.meta.url), 'utf8');
  runInNewContext(source, {
    Chart: { register: value => { plugin = value; } },
    document, window, setTimeout, clearTimeout, console: { warn() {} }
  });
  const makeChart = () => {
    const scale = { type: 'category', min: 0, max: 3 };
    const chart = {
      canvas,
      scales: { x: scale },
      config: { type: 'line' },
      data: {
        labels: ['A', 'B', 'C', 'D'],
        datasets: [
          { label: 'First', data: [1, 0, null, 4], borderColor: '#f00' },
          { label: 'Second', data: [3, 5, 6, 8], borderColor: '#0f0' }
        ]
      },
      isDatasetVisible: index => index === 0,
      update() {
        scale.min = 0;
        scale.max = this.data.labels.length - 1;
        plugin.beforeUpdate(this);
        plugin.afterDataLimits(this, { scale });
        plugin.afterUpdate(this);
      }
    };
    return chart;
  };
  const chart = makeChart();
  chart.update();
  const wrapper = root.children[0];
  return { chart, plugin, makeChart, wrapper, toolbar: wrapper.children[1], status: wrapper.children[2], plot: wrapper.children[3], details: wrapper.children[4] };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test('zoom, navigation, reset and accessible data table respect missing and hidden values', () => {
  const { chart, toolbar, details } = setup();
  toolbar.children[0].click();
  assert.equal(chart.scales.x.min, 1);
  assert.equal(chart.scales.x.max, 2);
  details.open = true;
  details.listeners.toggle();
  const table = details.children[1].children[0];
  assert.equal(table.children[0].children[0].children.length, 2);
  const rows = table.children[1].children;
  assert.equal(rows[0].children[0].textContent, 'B (recorded)');
  assert.equal(rows[0].children[1].textContent, '0');
  assert.equal(rows[1].children[1].textContent, '—');
  toolbar.children[3].click();
  assert.equal(chart.scales.x.min, 2);
  assert.equal(chart.scales.x.max, 3);
  toolbar.children[4].click();
  assert.equal(chart.scales.x.min, 0);
  assert.equal(chart.scales.x.max, 3);
});

test('3D preserves actual data and missing points and updates after chart replacement', async () => {
  const renders = [];
  let purges = 0;
  const plotly = { react: async (...args) => { renders.push(args); }, purge: () => { purges++; } };
  const { chart, plugin, makeChart, toolbar, plot, status } = setup({ plotly });
  toolbar.children[5].click();
  await settle();
  assert.equal(plot.hidden, false);
  assert.equal(renders.length, 1);
  const traces = renders[0][1];
  assert.equal(traces.length, 1);
  assert.deepEqual(Array.from(traces[0].z), [1, 0, null, 4]);
  assert.deepEqual(Array.from(traces[0].customdata).slice(0, 2), ['A (illustrative seed)', 'B (recorded)']);
  assert.match(status.textContent, /not an additional measurement/);
  plugin.beforeDestroy(chart);
  const replacement = makeChart();
  replacement.data.datasets[0].data[0] = 9;
  replacement.update();
  await settle();
  assert.equal(renders.at(-1)[1][0].z[0], 9);
  toolbar.children[5].click();
  assert.equal(plot.hidden, true);
  assert.equal(purges, 2);
});

test('radar charts disable category zoom and stepped series remain unconnected in 3D', async () => {
  const renders = [];
  const plotly = { react: async (...args) => { renders.push(args); }, purge() {} };
  const { chart, toolbar } = setup({ plotly });
  chart.scales.x.type = 'radialLinear';
  chart.data.datasets[0].stepped = true;
  chart.update();
  assert.equal(toolbar.children[0].disabled, true);
  toolbar.children[5].click();
  await settle();
  assert.equal(renders[0][1][0].mode, 'markers');
});

test('3D declines incompatible units and reports library load failure', async () => {
  const plotly = { react: async () => assert.fail('must not render mixed axes'), purge() {} };
  const mixed = setup({ id: 'politicalTimeSeriesChart', plotly });
  mixed.chart.isDatasetVisible = () => true;
  mixed.chart.data.datasets[0].yAxisID = 'usd';
  mixed.chart.data.datasets[1].yAxisID = 'percent';
  mixed.toolbar.children[5].click();
  await settle();
  assert.match(mixed.status.textContent, /different value axes/);
  assert.equal(mixed.plot.hidden, true);

  const structural = setup({ plotly });
  structural.chart.isDatasetVisible = () => true;
  structural.chart.data.datasets[0].yAxisID = 'durability';
  structural.chart.data.datasets[1].yAxisID = 'structural';
  structural.toolbar.children[5].click();
  await settle();
  assert.match(structural.status.textContent, /different value axes/);
  assert.equal(structural.plot.hidden, true);

  const offline = setup({ failLoad: true });
  offline.toolbar.children[5].click();
  await settle();
  assert.match(offline.status.textContent, /unavailable.*2D chart remains available/);
  assert.equal(offline.plot.hidden, true);
});

test('all four dashboards load the chart interactions plugin after Chart.js', () => {
  for (const file of ['index.html', 'systemic-risk.html', 'structural-telemetry.html', 'epu_telemetry_dashboard.html']) {
    const html = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    const chart = html.indexOf('cdn.jsdelivr.net/npm/chart.js');
    const plugin = html.indexOf('./chart-interactions.js');
    assert.ok(chart >= 0 && plugin > chart, file);
  }
});
