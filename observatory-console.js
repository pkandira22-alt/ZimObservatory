(() => {
  const tabs = Array.from(document.querySelectorAll('.console-tab'));
  const tabList = document.querySelector('.console-tabs');
  if (!tabList || !tabs.length) return;

  function selectTab(tab, focus = false) {
    tabs.forEach(item => {
      const selected = item === tab;
      item.setAttribute('aria-selected', String(selected));
      item.tabIndex = selected ? 0 : -1;
      document.getElementById(item.getAttribute('aria-controls')).hidden = !selected;
    });
    if (focus) tab.focus();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      let next;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      else return;
      event.preventDefault();
      selectTab(tabs[next], true);
    });
  });
  tabList.hidden = false;

  const mirrors = {
    hscDurability: 'consolePhi',
    hscDurabilityNote: 'consolePhiNote',
    hscPraxisYield: 'consoleYield',
    hscPraxisNote: 'consoleYieldNote',
    component9MinistryCount: 'consoleMinistries',
    component9AnomalyCount: 'consoleAnomalies',
    component9Status: 'consolePolicyStatus',
    spatialNodeValue: 'consoleLocation',
    spatialNodeContext: 'consoleLocationContext',
    spatialNodeExtraction: 'consoleLocationReports',
    spatialMapStatus: 'consoleMapStatus',
    dualEngineStatus: 'consoleTimelineStatus',
    extractionFeedStatus: 'consoleExtractionStatus'
  };
  const pending = /awaiting|loading|connecting|unavailable|retry|pending_live_ingest/i;
  const sources = new Set([
    ...Object.keys(mirrors), 'hscOagLeakage', 'hscCrisisRisk',
    'hscOagNote', 'hscCrisisNote'
  ]);
  const observer = new MutationObserver(records => {
    const changed = new Set();
    records.forEach(record => {
      let source = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      while (source && !sources.has(source.id)) source = source.parentElement;
      if (source) changed.add(source);
    });
    changed.forEach(source => update(source));
  });

  function animateValue(element) {
    element.classList.remove('console-changed');
    void element.offsetWidth;
    element.classList.add('console-changed');
  }

  function update(source, animate = true) {
    const target = document.getElementById(mirrors[source.id]);
    if (target && target.textContent !== source.textContent) {
      target.textContent = source.textContent;
      if (animate && target.classList.contains('hsc-val')) animateValue(target);
    }
    if (animate && source.classList.contains('hsc-val')) animateValue(source);
    if (/Note$/.test(source.id)) {
      const isPending = pending.test(source.textContent);
      source.closest('.hsc-box')?.classList.toggle('console-pending', isPending);
      target?.closest('.hsc-box')?.classList.toggle('console-pending', isPending);
    }
    if (source.id === 'extractionFeedStatus') {
      target?.closest('.hsc-box')?.classList.toggle('console-pending', pending.test(source.textContent));
    }
  }

  sources.forEach(id => {
    const source = document.getElementById(id);
    if (!source) return;
    update(source, false);
    observer.observe(source, { childList: true, characterData: true, subtree: true });
  });
})();
