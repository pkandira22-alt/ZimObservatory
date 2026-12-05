(() => {
  if (typeof Chart === 'undefined') {
    console.warn('[KUVHURA] Chart interactions unavailable: Chart.js did not load.');
    return;
  }

  const states = new WeakMap();
  let plotlyPromise;

  function loadPlotly() {
    if (window.Plotly) return Promise.resolve(window.Plotly);
    if (plotlyPromise) return plotlyPromise;
    plotlyPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/plotly.js-dist-min@2.35.2/plotly.min.js';
      const timeout = setTimeout(() => {
        script.remove();
        reject(new Error('3D library timed out'));
      }, 20000);
      script.onload = () => {
        clearTimeout(timeout);
        if (window.Plotly) resolve(window.Plotly);
        else reject(new Error('3D library did not initialize'));
      };
      script.onerror = () => {
        clearTimeout(timeout);
        script.remove();
        reject(new Error('3D library could not be loaded'));
      };
      document.head.append(script);
    }).catch(error => {
      plotlyPromise = null;
      throw error;
    });
    return plotlyPromise;
  }

  function categoryScale(chart) {
    return Object.values(chart.scales || {}).find(scale => scale.type === 'category');
  }

  function visibleDatasets(chart) {
    return chart.data.datasets
      .map((dataset, index) => ({ dataset, index }))
      .filter(({ index }) => chart.isDatasetVisible(index));
  }

  function windowBounds(state) {
    const count = state.chart.data.labels?.length || 0;
    if (!count) return [0, -1];
    if (!state.zoom || !categoryScale(state.chart)) return [0, count - 1];
    const end = Math.min(state.zoom[1], count - 1);
    return [Math.min(state.zoom[0], end), end];
  }

  function timelineLabel(chart, label) {
    const timeline = chart.canvas.id === 'dualEngineChart'
      ? window.__latestDualEngineTimeline?.timeline
      : chart.canvas.id === 'timelineChart'
        ? window.__latestSystemicTimeline
        : null;
    const entry = timeline?.find(item => item.date === label);
    if (!entry || !Number.isFinite(entry.phi)) return String(label);
    const recorded = entry.data_mode === 'live' || Number.isFinite(entry.social_volume);
    return `${label} (${recorded ? 'recorded' : 'illustrative seed'})`;
  }

  function updateTable(state) {
    const chart = state.chart;
    const [start, end] = windowBounds(state);
    const datasets = visibleDatasets(chart);
    const table = document.createElement('table');
    const head = document.createElement('thead');
    const header = document.createElement('tr');
    ['Category', ...datasets.map(({ dataset }) => dataset.label || 'Series')].forEach(text => {
      const cell = document.createElement('th');
      cell.scope = 'col';
      cell.textContent = text;
      header.append(cell);
    });
    head.append(header);
    table.append(head);
    const body = document.createElement('tbody');
    for (let index = start; index <= end; index++) {
      const row = document.createElement('tr');
      const label = document.createElement('th');
      label.scope = 'row';
      label.textContent = timelineLabel(chart, chart.data.labels[index]);
      row.append(label);
      datasets.forEach(({ dataset }) => {
        const cell = document.createElement('td');
        const value = dataset.data[index];
        cell.textContent = Number.isFinite(value) ? String(value) : '—';
        row.append(cell);
      });
      body.append(row);
    }
    table.append(body);
    state.table.replaceChildren(table);
  }

  function supports3d(chart) {
    const axes = new Set(visibleDatasets(chart).map(({ dataset }) => dataset.yAxisID || 'y'));
    return (chart.canvas.id === 'dualEngineChart' && !axes.has('structural')) || axes.size <= 1;
  }

  async function render3d(state) {
    const chart = state.chart;
    const version = ++state.renderVersion;
    if (!state.show3d) return;
    if (!supports3d(chart)) {
      if (window.Plotly) window.Plotly.purge(state.plot);
      state.status.textContent = '3D is unavailable for charts with different value axes; use the 2D chart for their units.';
      state.plot.hidden = true;
      return;
    }
    state.status.textContent = 'Loading 3D view…';
    try {
      const Plotly = await loadPlotly();
      if (version !== state.renderVersion || !state.show3d || state.chart !== chart) return;
      const [start, end] = windowBounds(state);
      const labels = (chart.data.labels || []).slice(start, end + 1);
      const datasets = visibleDatasets(chart);
      const traces = datasets.map(({ dataset, index }, seriesIndex) => {
        const values = labels.map((_, offset) => {
          const value = dataset.data[start + offset];
          return Number.isFinite(value) ? value : null;
        });
        const color = typeof dataset.borderColor === 'string' ? dataset.borderColor : '#38bdf8';
        return {
          uid: String(index),
          type: 'scatter3d',
          mode: chart.config.type === 'line' && dataset.showLine !== false && !dataset.stepped ? 'lines+markers' : 'markers',
          name: String(dataset.label || `Series ${index + 1}`),
          x: labels.map((_, offset) => offset),
          y: labels.map(() => seriesIndex),
          z: values,
          customdata: labels.map(label => timelineLabel(chart, label)),
          hovertemplate: '%{customdata}<br>Value: %{z}<extra>%{fullData.name}</extra>',
          connectgaps: dataset.spanGaps === true,
          marker: { size: 4, color },
          line: { width: 4, color }
        };
      });
      state.plot.hidden = false;
      await Plotly.react(state.plot, traces, {
        paper_bgcolor: '#070b14',
        font: { color: '#cbd5e1', size: 11 },
        margin: { l: 0, r: 0, t: 10, b: 0 },
        showlegend: true,
        uirevision: chart.canvas.id,
        scene: {
          xaxis: { title: 'Category / time', tickmode: 'array', tickvals: labels.map((_, i) => i), ticktext: labels.map(String), gridcolor: '#334155' },
          yaxis: { title: 'Series', tickmode: 'array', tickvals: datasets.map((_, i) => i), ticktext: datasets.map(({ dataset }) => String(dataset.label || 'Series')), gridcolor: '#334155' },
          zaxis: { title: 'Value (see series units)', gridcolor: '#334155' },
          bgcolor: '#070b14'
        }
      }, { responsive: true, displaylogo: false });
      if (version === state.renderVersion && state.show3d) {
        state.status.textContent = 'Drag to rotate; scroll or pinch to zoom. Depth separates series, not an additional measurement. Use the 2D chart and source notes for interpretation.';
      }
    } catch (error) {
      if (version !== state.renderVersion || !state.show3d) return;
      state.plot.hidden = true;
      state.status.textContent = `3D view unavailable: ${error.message}. The 2D chart remains available; try again.`;
      console.warn('[KUVHURA] 3D chart unavailable:', error);
    }
  }

  function createState(chart) {
    const canvas = chart.canvas;
    const container = canvas.parentElement;
    const wrapper = document.createElement('div');
    container.before(wrapper);
    wrapper.append(container);
    wrapper.className = 'kuvhura-chart-wrapper';
    if (container.style.display === 'none') wrapper.style.display = 'none';
    if (!canvas.hasAttribute('aria-label')) canvas.setAttribute('aria-label', 'Interactive chart');
    canvas.setAttribute('role', 'img');

    const toolbar = document.createElement('div');
    toolbar.className = 'kuvhura-chart-toolbar';
    toolbar.setAttribute('aria-label', 'Chart controls');
    const state = { chart, zoom: null, show3d: false, renderVersion: 0 };
    const button = (text, title, action) => {
      const element = document.createElement('button');
      element.type = 'button';
      element.textContent = text;
      element.title = title;
      element.setAttribute('aria-label', title);
      element.addEventListener('click', action);
      toolbar.append(element);
      return element;
    };
    const zoom = (operation) => {
      const count = state.chart.data.labels?.length || 0;
      if (!categoryScale(state.chart) || count < 2) return;
      let [start, end] = windowBounds(state);
      const size = end - start + 1;
      if (operation === 'in') {
        const nextSize = Math.max(2, Math.ceil(size / 2));
        start += Math.floor((size - nextSize) / 2);
        end = start + nextSize - 1;
      } else if (operation === 'out') {
        const nextSize = Math.min(count, size * 2);
        start = Math.max(0, Math.min(start - Math.floor((nextSize - size) / 2), count - nextSize));
        end = start + nextSize - 1;
      } else {
        const shift = Math.max(1, Math.floor(size / 2)) * (operation === 'previous' ? -1 : 1);
        start = Math.max(0, Math.min(start + shift, count - size));
        end = start + size - 1;
      }
      state.zoom = [start, end];
      state.chart.update('none');
    };
    state.zoomButtons = [
      button('Zoom +', 'Zoom in on chart categories', () => zoom('in')),
      button('Zoom −', 'Zoom out on chart categories', () => zoom('out')),
      button('←', 'Show earlier chart categories', () => zoom('previous')),
      button('→', 'Show later chart categories', () => zoom('next')),
      button('Reset', 'Reset chart zoom', () => { state.zoom = null; state.chart.update('none'); })
    ];
    const threeButton = button('Show 3D', 'Show or hide interactive 3D chart', () => {
      state.show3d = !state.show3d;
      threeButton.textContent = state.show3d ? 'Hide 3D' : 'Show 3D';
      threeButton.setAttribute('aria-pressed', String(state.show3d));
      if (state.show3d) render3d(state);
      else {
        state.renderVersion++;
        if (window.Plotly) window.Plotly.purge(state.plot);
        state.plot.hidden = true;
        state.status.textContent = '';
      }
    });
    threeButton.setAttribute('aria-pressed', 'false');
    state.status = document.createElement('p');
    state.status.className = 'kuvhura-chart-status';
    state.status.setAttribute('role', 'status');
    state.plot = document.createElement('div');
    state.plot.className = 'kuvhura-chart-3d';
    state.plot.hidden = true;
    const details = document.createElement('details');
    state.details = details;
    const summary = document.createElement('summary');
    summary.textContent = 'View chart data';
    state.table = document.createElement('div');
    state.table.className = 'kuvhura-chart-table';
    details.addEventListener('toggle', () => {
      if (details.open) updateTable(state);
    });
    details.append(summary, state.table);
    wrapper.append(toolbar, state.status, state.plot, details);
    return state;
  }

  const style = document.createElement('style');
  style.textContent = `
    .kuvhura-chart-wrapper { min-width: 0; }
    .kuvhura-chart-toolbar { display: flex; flex-wrap: wrap; gap: 5px; margin: 8px 0; }
    .kuvhura-chart-toolbar button { background: #0b1220; color: #e2e8f0; border: 1px solid #475569; border-radius: 5px; padding: 5px 8px; font-size: 11px; cursor: pointer; }
    .kuvhura-chart-toolbar button:focus-visible, .kuvhura-chart-wrapper summary:focus-visible { outline: 2px solid #38bdf8; outline-offset: 2px; }
    .kuvhura-chart-toolbar button:disabled { opacity: .45; cursor: not-allowed; }
    .kuvhura-chart-status { color: #cbd5e1; font-size: 11px; margin: 4px 0; }
    .kuvhura-chart-3d { height: 360px; width: 100%; }
    .kuvhura-chart-wrapper summary { color: #93c5fd; font-size: 11px; cursor: pointer; }
    .kuvhura-chart-table { max-height: 240px; overflow: auto; }
    .kuvhura-chart-table table { width: 100%; border-collapse: collapse; font-size: 11px; color: #e2e8f0; }
    .kuvhura-chart-table th, .kuvhura-chart-table td { border: 1px solid #334155; padding: 5px; text-align: left; }
  `;
  document.head.append(style);

  Chart.register({
    id: 'kuvhuraChartInteractions',
    beforeUpdate(chart) {
      const state = states.get(chart.canvas);
      if (state) state.chart = chart;
    },
    afterDataLimits(chart, { scale }) {
      const state = states.get(chart.canvas);
      if (!state?.zoom || scale.type !== 'category') return;
      const [start, end] = windowBounds(state);
      if (end >= start) {
        scale.min = start;
        scale.max = end;
      }
    },
    afterUpdate(chart) {
      let state = states.get(chart.canvas);
      if (!state) {
        state = createState(chart);
        states.set(chart.canvas, state);
      }
      state.chart = chart;
      const canZoom = Boolean(categoryScale(chart) && (chart.data.labels?.length || 0) > 1);
      state.zoomButtons.forEach(button => { button.disabled = !canZoom; });
      if (state.details.open) updateTable(state);
      if (state.show3d) render3d(state);
    },
    beforeDestroy(chart) {
      const state = states.get(chart.canvas);
      if (!state || state.chart !== chart) return;
      state.renderVersion++;
      if (window.Plotly && state.show3d) window.Plotly.purge(state.plot);
    }
  });
})();
