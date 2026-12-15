/**
 * Unified Research CSV Exporter for KUVHURA Political Economy Observatory.
 *
 * Produces clean, flat, analysis-ready CSV tables (Stata / R / Python / Excel)
 * with strict spreadsheet formula-injection neutralization.
 */

export function escapeResearchCsvCell(val) {
  if (val === null || val === undefined) return '';
  let str = String(val);
  if (typeof val !== 'number' && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildFlatCsv(headers, rows) {
  const headLine = headers.map(escapeResearchCsvCell).join(',');
  const bodyLines = (rows || []).map(row =>
    row.map(escapeResearchCsvCell).join(',')
  );
  return [headLine, ...bodyLines].join('\n') + '\n';
}

export function formatForecastsCsv(forecastPayload) {
  const targets = Array.isArray(forecastPayload?.targets) ? forecastPayload.targets : [];
  const headers = [
    'target_id',
    'label',
    'status',
    'selected_model',
    'latest_period',
    'latest_observed',
    'forecast_period',
    'point_forecast',
    'ci80_low',
    'ci80_high',
    'holdout_mae',
    'baseline_mae',
    'beats_baseline'
  ];

  const rows = targets.map(t => {
    const fc = t.forecast || {};
    const bt = t.backtest || {};
    const latest = t.latestObservation || {};
    const selStats = bt.candidateComparison?.[bt.selectedMethod] || {};
    const baseStats = bt.candidateComparison?.persistence || bt.candidateComparison?.naive || {};
    return [
      t.id || '',
      t.label || '',
      t.status || '',
      bt.selectedMethod || fc.method || '',
      latest.period ?? '',
      latest.value ?? '',
      fc.targetPeriod ?? fc.horizonLabel ?? '',
      fc.point ?? '',
      fc.lower80 ?? fc.ci80?.[0] ?? '',
      fc.upper80 ?? fc.ci80?.[1] ?? '',
      selStats.holdoutMAE ?? bt.holdoutMAE ?? '',
      baseStats.holdoutMAE ?? '',
      typeof bt.beatsBaseline === 'boolean' ? String(bt.beatsBaseline) : ''
    ];
  });

  return buildFlatCsv(headers, rows);
}

export function formatD1EliteFrictionCsv(d1Payload) {
  const series = Array.isArray(d1Payload?.monthlyEliteFriction?.series)
    ? d1Payload.monthlyEliteFriction.series
    : (Array.isArray(d1Payload?.series) ? d1Payload.series : []);

  const headers = [
    'period',
    'total_articles',
    'turnover_articles',
    'factional_articles',
    'combined_articles',
    'friction_rate_per_1000',
    'turnover_rate_per_1000',
    'factional_rate_per_1000'
  ];

  const rows = series.map(r => [
    r.period || '',
    r.total_articles ?? '',
    r.turnover_articles ?? '',
    r.factional_articles ?? '',
    r.combined_articles ?? '',
    r.friction_rate_per_1000 ?? '',
    r.turnover_rate_per_1000 ?? '',
    r.factional_rate_per_1000 ?? ''
  ]);

  return buildFlatCsv(headers, rows);
}

export function formatMinistryStressCsv(policyPayload) {
  const items = Array.isArray(policyPayload?.diagnostics) && policyPayload.diagnostics.length
    ? policyPayload.diagnostics
    : (Array.isArray(policyPayload?.records) ? policyPayload.records : []);

  const headers = [
    'ministry',
    'indicator',
    'period',
    'value',
    'unit',
    'peer_mean',
    'z_score',
    'is_anomaly',
    'status',
    'source'
  ];

  const rows = items.map(m => [
    m.ministry || m.name || '',
    m.indicator || '',
    m.period || '',
    m.value ?? '',
    m.unit || '',
    m.anomaly?.peer_mean ?? m.peer_mean ?? '',
    m.anomaly?.z_score ?? m.z_score ?? '',
    typeof m.anomaly?.is_anomaly === 'boolean' ? String(m.anomaly.is_anomaly) : '',
    m.status || '',
    m.source || ''
  ]);

  return buildFlatCsv(headers, rows);
}

export function formatProvincialStressCsv(provincialPayload) {
  const provinces = Array.isArray(provincialPayload?.provinces)
    ? provincialPayload.provinces
    : (Array.isArray(provincialPayload) ? provincialPayload : []);

  const headers = [
    'province',
    'iefr',
    'rsr',
    'clp',
    'fews_ipc_mean',
    'fews_ipc_max',
    'signal_count',
    'social_mentions',
    'corruption_cases',
    'mining_reports',
    'status'
  ];

  const rows = provinces.map(p => [
    p.name || p.province || '',
    p.iefr ?? '',
    p.rsr ?? '',
    p.clp ?? '',
    p.fewsIpcMean ?? '',
    p.fewsIpcMax ?? '',
    p.signalCount ?? '',
    p.socialMentions ?? '',
    p.corruptionCasesCount ?? '',
    p.miningReportsCount ?? '',
    p.status || ''
  ]);

  return buildFlatCsv(headers, rows);
}
