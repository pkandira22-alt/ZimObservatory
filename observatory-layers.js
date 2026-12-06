(() => {
  const values = document.querySelectorAll(
    '[id^="home-kpi-"]:not([id$="-note"]), .epu-wb-kpi-value, #component9AnomalyCount, #component9MinistryCount, #heroPhi, #heroPraxis, [id^="kpi-"], #basePhiDisplay, #praxisYieldDisplay, #adjustedPhiDisplay, #iefrValue, #rsrValue, #clpValue, .card .value'
  );
  const statuses = document.querySelectorAll(
    '#dualEngineStatus, #component9Status, #epuSampleStatus, #spatialMapStatus, #extractionFeedStatus, #structuralPredictorsMeta, #provincialMapMeta, #streamStatusLabel, #basePhiNote, #backend-status, #timeline-freshness, #statusBanner'
  );
  const pending = /awaiting|loading|connecting|syncing|fetching|unavailable|retry|pending_live_ingest/i;
  const observer = new MutationObserver(records => {
    const changed = new Set();
    records.forEach(record => {
      let node = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      while (node && !tracked.has(node)) node = node.parentElement;
      if (node) changed.add(node);
    });
    changed.forEach(node => {
      if (valueSet.has(node)) {
        node.classList.remove('layer-updated');
        void node.offsetWidth;
        node.classList.add('layer-updated');
      }
      if (statusSet.has(node)) node.classList.toggle('layer-pending', pending.test(node.textContent));
    });
  });
  const valueSet = new Set(values);
  const statusSet = new Set(statuses);
  const tracked = new Set([...values, ...statuses]);
  statuses.forEach(node => node.classList.toggle('layer-pending', pending.test(node.textContent)));
  tracked.forEach(node => observer.observe(node, { childList: true, characterData: true, subtree: true }));

  const links = Array.from(document.querySelectorAll('.layer-nav a[href^="#"]'));
  if ('IntersectionObserver' in window && links.length) {
    const sections = new Map(links.map(link => [document.getElementById(link.hash.slice(1)), link]));
    sections.delete(null);
    const sectionObserver = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (!visible.length) return;
      links.forEach(link => link.removeAttribute('aria-current'));
      sections.get(visible[0].target).setAttribute('aria-current', 'location');
    }, { rootMargin: '-15% 0px -70% 0px' });
    sections.forEach((link, section) => sectionObserver.observe(section));
  }
})();
