import { createHash } from 'node:crypto';
import { buildCodebookEntries } from './sheets-codebook.js';

const MODEL_TABS = {
  Telemetry_Executive_Summary: ['E', 'Pr', 'CL', 'AL', 'DB', 'P', 'I', 'C'],
  Telemetry_Regime_Durability: ['phi', 'regimeState'],
  Telemetry_Phi_Praxis: ['phi', 'praxis'],
};
const TABS = [
  ...Object.keys(MODEL_TABS), 'Telemetry_EPU_Sample', 'Telemetry_Audit_Log',
  'Telemetry_Pipeline_Health', 'Telemetry_Social', 'Telemetry_Dual_Engine',
  'Telemetry_Depth', 'Telemetry_Spatial', 'Telemetry_Treasury',
  'Telemetry_Audit_Oversight', 'Telemetry_Land', 'Telemetry_Time_Series',
  'Telemetry_Forecast', 'Telemetry_Parliament', 'Telemetry_Macro', 'Telemetry_ZIMSTAT_Spatial',
  'Telemetry_Policy_Admin', 'Telemetry_Policy_4W_Diagnosis', 'Telemetry_Policy_Named_Problems',
  'Codebook_Elements_Units', 'Codebook_Ministries_Units', 'Codebook_Problem_Taxonomy',
];

export const TELEMETRY_SHEET_TABS = Object.freeze([...TABS]);

function scalar(value) {
  if (typeof value === 'string') return value.slice(0, 2000);
  if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return value;
  return null;
}

function row(keyParts, at, metric, value, unit, period, status, lineage, source) {
  const key = 'k' + createHash('sha256').update(JSON.stringify(keyParts)).digest('hex');
  return [key, at, metric, value, unit, period, status, lineage, source].map(scalar);
}

export function buildTelemetryGroups(data, at = new Date().toISOString()) {
  const groups = Object.fromEntries(TABS.map(tab => [tab, []]));
  const add = (tab, key, metric, value, unit = '', period = '', status = '', lineage = '', source = '') => {
    (groups[tab] ||= []).push(row([tab, ...key], at, metric, value, unit, period, status, lineage, source));
  };
  for (const [name, value] of Object.entries(data)) {
    const status = !value || value.available === false || value.status === 'unavailable' ? 'unavailable' : 'available';
    add('Telemetry_Pipeline_Health', ['source', name], `${name} source`, null, '', at, status, '', 'Telemetry publisher');
  }
  const model = data.model;
  const surveySource = model?.praxisInputs?.source;
  const n = model?.survey?.responseCount;
  const modelAllowed = model?.available === true && (
    surveySource === 'macro_social_proxy' ||
    (surveySource === 'field_survey' && Number.isInteger(n) && n >= 5)
  );
  const modelStatus = modelAllowed ? 'model_estimate' : 'withheld_or_unavailable';
  const durabilityAllowed = model?.available === true && model?.durability?.available === true;
  const durabilityStatus = durabilityAllowed ? 'model_estimate' : 'withheld_or_unavailable';
  for (const [tab, metrics] of Object.entries(MODEL_TABS)) {
    for (const metric of metrics) {
      const parameter = model?.parameters?.[metric] || model?.frictionVector?.[metric];
      const value = parameter?.value ?? model?.derived?.[metric];
      const allowed = tab === 'Telemetry_Regime_Durability' ? durabilityAllowed : modelAllowed;
      add(tab, [metric], metric, allowed ? value : null, '', '', allowed ? 'model_estimate' : 'withheld_or_unavailable',
        allowed ? (parameter?.lineage || 'Model estimate') : '', 'KUVHURA model');
    }
  }
  const durability = model?.durability;
  for (const [key, label, unit] of [
    ['basePhi', 'basePhi (Φ_base)', 'index (0-100)'],
    ['deltaDamp', 'deltaDamp (δ_damp)', 'multiplier'],
    ['coerciveIntensity', 'coerciveIntensity (C_t)', 'index (0-1)'],
    ['adjustedPhi', 'adjustedPhi (Φ_adj)', 'index (0-100)'],
    ['lambda', 'lambda (λ)', 'parameter']
  ]) {
    add('Telemetry_Regime_Durability', [key], label, durabilityAllowed ? durability?.[key] : null,
      unit, '', durabilityStatus, durabilityAllowed ? 'Φ_adj = Φ_base / (1 + λ * C_t)' : '', 'KUVHURA model');
  }
  for (const kind of ['raw', 'normalized']) {
    for (const key of ['E', 'CL', 'IEFR', 'RSR', 'CLP']) {
      add('Telemetry_Regime_Durability', [kind, key], `${kind} ${key}`,
        durabilityAllowed ? durability?.intensityComponents?.[kind]?.[key] : null,
        kind === 'normalized' ? 'index (0-1)' : 'proxy', '', durabilityStatus,
        durabilityAllowed ? 'Coercive/extraction intensity component' : '', 'KUVHURA model');
    }
  }

  const praxisRVal = Number.isFinite(Number(model?.praxisInputs?.R)) ? Number(model.praxisInputs.R) : null;
  const praxisAVal = Number.isFinite(Number(model?.praxisInputs?.A)) ? Number(model.praxisInputs.A) : null;
  const praxisYieldPctVal = Number.isFinite(Number(data.spatial?.summary?.praxisYieldPct))
    ? Number(data.spatial.summary.praxisYieldPct)
    : (Number.isFinite(Number(model?.derived?.praxis))
      ? Number(((Number(model.derived.praxis) / (Number(model.derived.praxis) + 1)) * 100).toFixed(1))
      : null);
  add('Telemetry_Phi_Praxis', ['R'], 'R (Critical Reflection / Civic Mobilization)',
    modelAllowed ? praxisRVal : null, 'score (1-10)', '', modelStatus,
    modelAllowed ? (surveySource === 'field_survey' ? 'Field survey' : 'Dynamic macro/civic proxy') : '', 'KUVHURA model (recalibrated 2026-12-07)');
  add('Telemetry_Phi_Praxis', ['A'], 'A (Collective Action Capacity)',
    modelAllowed ? praxisAVal : null, 'score (1-10)', '', modelStatus,
    modelAllowed ? (surveySource === 'field_survey' ? 'Field survey' : 'Dynamic AL-coupled proxy') : '', 'KUVHURA model (recalibrated 2026-12-07)');
  add('Telemetry_Phi_Praxis', ['praxisYieldPct'], 'praxisYieldPct (Yp % bounded saturation)',
    modelAllowed ? praxisYieldPctVal : null, '%', '', modelStatus,
    modelAllowed ? 'Michaelis-Menten saturation Yp/(Yp+1)*100 (50% = parity)' : '', 'KUVHURA model (recalibrated 2026-12-07)');
  add('Telemetry_Phi_Praxis', ['praxisSource'], 'praxisSource',
    modelAllowed ? (surveySource || null) : null, '', '', modelStatus,
    modelAllowed ? 'Switches automatically to field_survey at n >= 5' : '', 'KUVHURA model');

  for (const item of data.epu?.series || []) {
    if (typeof item.period !== 'string') continue;
    for (const metric of ['epu_value', 'epu_3m_ma', 'alert_flag', 'regime']) {
      add('Telemetry_EPU_Sample', [item.period, metric], metric, item[metric],
        metric.startsWith('epu_') ? 'sample index' : '', item.period, 'experimental sample', 'Model estimate', 'EPU RSS sample');
    }
    for (const [outlet, counts] of Object.entries(item.counts || {})) {
      for (const metric of ['epu', 'total']) {
        add('Telemetry_EPU_Sample', [item.period, outlet, metric], `${outlet} ${metric}`,
          counts?.[metric], 'articles', item.period, 'incomplete sample', 'RSS sample', 'EPU RSS sample');
      }
    }
  }
  for (const item of data.epu?.audit_summary || []) {
    const key = [item.period, item.source, item.scoring_scope, item.origin_type, item.is_epu];
    add('Telemetry_Audit_Log', key, `${item.source} ${item.scoring_scope} ${item.origin_type} EPU=${item.is_epu}`,
      item.count, 'articles', item.period, 'collected', 'RSS sample', 'EPU article audit');
  }
  const health = data.epu?.pipeline_health;
  if (health) {
    for (const metric of ['duration_sec', 'records_ingested', 'unavailable_feed_count', 'sheet_sync_ok']) {
      add('Telemetry_Pipeline_Health', [metric], metric, health[metric], '', health.last_run_at,
        'last completed run', '', 'EPU collector');
    }
    add('Telemetry_Pipeline_Health', ['unavailable_feeds'], 'unavailable outlets',
      Array.isArray(health.unavailable_feeds) ? health.unavailable_feeds.join(', ') : null,
      '', health.last_run_at, 'last completed run', '', 'EPU collector');
  }

  for (const record of data.depth?.depth_records || []) {
    if (!record?.id) continue;
    add('Telemetry_Depth', [record.id], record.label || record.id, record.value,
      record.unit, record.period, record.status, record.lineage, record.source_title);
  }
  for (const [key, stream] of Object.entries(data.depth?.stochastic_streams || {})) {
    for (const metric of ['latest_raw', 'smoothed_value', 'volatility_std_10', 'regime']) {
      add('Telemetry_Depth', [key, metric], `${key} ${metric}`, stream?.[metric],
        '', stream?.updated_at, stream?.status, 'Model estimate', 'KUVHURA stochastic telemetry');
    }
  }
  for (const province of data.spatial?.provinces || []) {
    if (!province?.id) continue;
    for (const metric of ['iefr', 'rsr', 'clp', 'socialMentions', 'landPortalMatches', 'fewsIpcMean', 'corruptionCasesCount', 'miningReportsCount']) {
      if (['fewsIpcMean', 'corruptionCasesCount', 'miningReportsCount'].includes(metric) && province[metric] === undefined) continue;
      add('Telemetry_Spatial', [province.id, metric], `${province.name} ${metric}`, province[metric],
        '', '', province.status, province.lineage || 'Live Multi-Source Empirical', 'KUVHURA provincial telemetry');
    }
  }
  for (const item of data.zimstat?.spatial_reports || []) {
    if (!item.id) continue;
    add('Telemetry_ZIMSTAT_Spatial', [item.id],
      `${item.location_name || item.location || 'Zimbabwe'} — ${item.commodity || 'Telemetry'}`,
      item.quantity, item.unit, item.period,
      item.quantity == null ? 'no_reported_quantity' : data.zimstat.source,
      item.lineage, item.source_title);
  }
  for (const item of data.land?.signals || []) {
    const key = item.id || [item.indicator, item.period, item.provider].join(':');
    if (!key) continue;
    add('Telemetry_Land', [key], item.indicator || 'Land indicator',
      typeof item.value === 'number' ? item.value : null,
      item.unit, item.period, item.status, item.lineage, item.provider);
  }
  for (const item of data.timeseries?.observations || []) {
    if (!item.series || !item.metric || !item.period) continue;
    add('Telemetry_Time_Series', [item.series, item.metric, item.period], `${item.series}: ${item.metric}`,
      item.value, item.unit, item.period, 'cached_or_live', 'Source data / baseline', item.source);
  }
  for (const item of data.forecast?.targets || []) {
    if (!item.id) continue;
    add('Telemetry_Forecast', [item.id], item.label || item.id, item.forecast?.value,
      item.unit, item.forecast?.period?.toString(), item.status,
      item.forecast?.method ? `Forecast / baseline: ${item.forecast.method}` : 'Forecast / baseline', item.source);
  }
  for (const item of data.social?.sources || []) {
    if (!item.name) continue;
    add('Telemetry_Social', [item.name], `${item.name} sampled posts`, item.posts,
      'posts', item.updatedAt, item.status, 'Public post sample', item.platform);
  }
  for (const item of data.social?.hashtags || []) {
    if (!item.tag) continue;
    add('Telemetry_Social', ['hashtag', item.tag.toLowerCase()], item.tag, item.mentions,
      'sampled posts', data.social.updatedAt, data.social.available ? 'available' : 'unavailable',
      'Public post sample', 'KUVHURA social');
  }
  add('Telemetry_Social', ['total'], 'scannedPosts', data.social?.scannedPosts, 'posts',
    data.social?.updatedAt, data.social?.available ? 'available' : 'unavailable', 'Public post sample', 'KUVHURA social');
  for (const item of data.timeline?.timeline || []) {
    if (!item.date) continue;
    for (const metric of ['phi', 'structural_phi', 'fsi', 'markov_crisis_prob', 'macro_volatility_proxy', 'social_volume', 'engagement_score_proxy', 'hansard_friction', 'treasury_friction']) {
      if (['structural_phi', 'macro_volatility_proxy'].includes(metric) && item[metric] === undefined) continue;
      add('Telemetry_Dual_Engine', [item.date, metric], metric, item[metric], '', item.date,
        item.data_mode, 'Calibrated empirical / live', item.data_source);
    }
    if (item.regime_durability) {
      for (const metric of ['basePhi', 'deltaDamp', 'coerciveIntensity', 'adjustedPhi', 'lambda']) {
        add('Telemetry_Dual_Engine', [item.date, 'regime_durability', metric], metric,
          item.regime_durability[metric], '', item.date, item.data_mode, 'Dampened structural model', item.data_source);
      }
      for (const kind of ['raw', 'normalized']) {
        for (const key of ['E', 'CL', 'IEFR', 'RSR', 'CLP']) {
          add('Telemetry_Dual_Engine', [item.date, 'regime_durability', kind, key], `${kind} ${key}`,
            item.regime_durability.intensityComponents?.[kind]?.[key], '', item.date,
            item.data_mode, 'Coercive/extraction intensity component', item.data_source);
        }
      }
    }
  }
  for (const metric of ['score', 'accessibleSources', 'totalSources']) {
    add('Telemetry_Treasury', [metric], metric, data.treasury?.[metric], '', data.treasury?.updatedAt,
      data.treasury?.status, 'Telemetry', 'Ministry of Finance');
  }
  for (const metric of ['score', 'accessibleSources', 'totalSources']) {
    add('Telemetry_Parliament', [metric], metric, data.parliament?.[metric], '', data.parliament?.timestamp,
      data.parliament?.status, 'Telemetry', 'Parliament of Zimbabwe');
  }
  for (const [metric, unit] of [
    ['GDP_Growth', '%'],
    ['Inflation', '%'],
    ['Debt_GNI', '%'],
    ['Remittances_USD_M', 'USD M'],
    ['RBZ_Policy_Rate_Pct', '%'],
    ['Fiscal_Balance_GDP', '% GDP'],
    ['ZWG_Per_USD', 'ZWG/USD'],
  ]) {
    if (!['GDP_Growth', 'Inflation', 'Debt_GNI'].includes(metric) && data.macro?.[metric] === undefined) continue;
    add('Telemetry_Macro', [metric], metric, data.macro?.[metric], unit, data.macro?.years?.[metric],
      data.macro?.source, data.macro?.lineage?.[metric] || data.macro?.source, 'IMF / World Bank / RBZ live feeds');
  }
  for (const [name, metric] of [['oag', 'pdfCount'], ['praz', 'noticeCount']]) {
    add('Telemetry_Audit_Oversight', [name, metric], `${name} ${metric}`, data.audit?.[name]?.[metric],
      'documents', data.audit?.updatedAt, data.audit?.[name]?.status, 'Public source count', name.toUpperCase());
  }

  const policyAdmin = data.policyAdmin;
  if (policyAdmin) {
    const policySummary = policyAdmin.summary || {};
    const updatedAt = policyAdmin.updatedAt || policySummary.lastUpdate || at;
    for (const [metric, unit] of [
      ['trackedSignals', 'signals'],
      ['activeMinistries', 'ministries'],
      ['ministryCount', 'ministries'],
      ['anomalyCount', 'anomalies'],
      ['missingDataCount', 'blind_spots'],
      ['frictionScore', 'score'],
      ['frictionRegime', 'regime'],
    ]) {
      if (policySummary[metric] !== undefined) {
        add(
          'Telemetry_Policy_Admin',
          ['summary', metric],
          `Policy Admin ${metric}`,
          policySummary[metric],
          unit,
          updatedAt,
          policySummary.status || 'available',
          'Empirical live feed',
          'Policy Administration & Ministry Telemetry'
        );
      }
    }
    for (const diag of policyAdmin.diagnostics || []) {
      const ministry = diag?.ministry || 'Unknown Ministry';
      const indicator = diag?.indicator || 'indicator';
      const period = diag?.period || '';
      const locality = diag?.locality || 'National';
      const key = diag?.space_time_key || `${ministry}|${locality}|${period}|${indicator}`;
      const status = diag?.missing_data_flag
        ? 'missing_data'
        : diag?.anomaly_flag
          ? 'anomaly'
          : (diag?.status || 'normal');
      add(
        'Telemetry_Policy_Admin',
        ['diag', key, indicator],
        `${ministry} — ${indicator}`,
        typeof diag?.value === 'number' && Number.isFinite(diag.value) ? diag.value : null,
        diag?.unit || 'count',
        period,
        status,
        diag?.lineage || 'Empirical live feed',
        diag?.source_name || diag?.source_title || 'Policy Administration Telemetry'
      );
      if (typeof diag?.z_score === 'number' && Number.isFinite(diag.z_score)) {
        add(
          'Telemetry_Policy_Admin',
          ['zscore', key, indicator],
          `${ministry} — ${indicator} z-score`,
          diag.z_score,
          'sigma',
          period,
          status,
          'Spatio-temporal z-score',
          diag?.source_name || diag?.source_title || 'Policy Administration Telemetry'
        );
      }
    }
    const fourW = policyAdmin.diagnosis;
    if (fourW) {
      const counts = fourW.counts || fourW.summary || {};
      const problemsIdentified =
        typeof counts.problemsIdentified === 'number'
          ? counts.problemsIdentified
          : typeof counts.problems_identified === 'number'
            ? counts.problems_identified
            : (fourW.problems?.length ?? 0);
      const generatedAt = fourW.generatedAt || fourW.generated_at || updatedAt;
      add(
        'Telemetry_Policy_4W_Diagnosis',
        ['summary', 'problems_identified'],
        'System Dynamics problems identified',
        problemsIdentified,
        'problems',
        generatedAt,
        fourW.status || fourW.mode || 'ok',
        'System Dynamics 4W Engine',
        'Policy Administration 4W Diagnosis'
      );
      const clusters = fourW.systemDynamics?.clusterBreakdown || fourW.cluster_stress || [];
      for (const cluster of clusters) {
        if (!cluster?.cluster) continue;
        const stressVal =
          typeof cluster.stressScore === 'number' && Number.isFinite(cluster.stressScore)
            ? cluster.stressScore
            : typeof cluster.stress_score === 'number' && Number.isFinite(cluster.stress_score)
              ? cluster.stress_score
              : null;
        const anomaliesNum = cluster.anomalyCount ?? cluster.anomalies ?? 0;
        const blindSpotsNum = cluster.missingCount ?? cluster.blind_spots ?? 0;
        add(
          'Telemetry_Policy_4W_Diagnosis',
          ['cluster', cluster.cluster],
          `Cluster Stress — ${cluster.cluster}`,
          stressVal,
          'stress_index',
          generatedAt,
          cluster.status || cluster.severity || 'normal',
          `${anomaliesNum} anomalies / ${blindSpotsNum} blind spots`,
          'System Dynamics Cluster Stress'
        );
      }
      for (const problem of (fourW.problems || []).slice(0, 60)) {
        const pid = problem?.id || `${problem?.who?.ministry || 'unknown'}:${problem?.when?.period || ''}:${problem?.what?.indicator || ''}`;
        const dyn = problem?.systemDynamics || problem?.system_dynamics || {};
        const loopCode = dyn.loopCode || dyn.loop_id || '';
        const loopName = dyn.loopName || dyn.loop_name || 'Policy Administration 4W Diagnosis';
        const problemKind = problem?.what?.problem_type || problem?.category || 'signal';
        const label = [
          problem?.who?.ministry || 'Ministry',
          problem?.where?.locality || 'National',
          problemKind,
          loopCode,
        ].filter(Boolean).join(' | ');
        const whatSummary = problem?.what?.problemStatement || problem?.what?.summary || '';
        const detail = [
          problem?.who?.summary ? `WHO: ${problem.who.summary}` : '',
          problem?.where?.summary ? `WHERE: ${problem.where.summary}` : '',
          whatSummary ? `WHAT: ${whatSummary}` : '',
          problem?.when?.summary ? `WHEN: ${problem.when.summary}` : '',
        ].filter(Boolean).join(' ; ');
        const zVal =
          typeof problem?.what?.zScore === 'number' && Number.isFinite(problem.what.zScore)
            ? problem.what.zScore
            : typeof problem?.what?.z_score === 'number' && Number.isFinite(problem.what.z_score)
              ? problem.what.z_score
              : null;
        const obsVal =
          typeof problem?.what?.value === 'number' && Number.isFinite(problem.what.value)
            ? problem.what.value
            : typeof problem?.what?.observed_value === 'number' && Number.isFinite(problem.what.observed_value)
              ? problem.what.observed_value
              : null;
        add(
          'Telemetry_Policy_4W_Diagnosis',
          ['problem', pid],
          label,
          zVal !== null ? zVal : obsVal,
          zVal !== null ? 'sigma' : (problem?.what?.unit || 'count'),
          problem?.when?.period || '',
          problem?.severity || 'moderate',
          detail || loopName,
          loopName
        );
      }
    }

    const namedProblems = policyAdmin.namedProblems;
    if (namedProblems) {
      const national = namedProblems.national;
      if (national) {
        const natUpdated = national.generatedAt || updatedAt;
        add(
          'Telemetry_Policy_Named_Problems',
          ['summary', 'national_count'],
          'Tier 1 National — Deterministically Named Problems',
          national.counts?.problemsNamed ?? national.problems?.length ?? 0,
          'problems',
          natUpdated,
          national.method || 'deterministic_empirical_problem_naming_v1',
          national.honestSummary || '',
          'Deterministic Problem Naming Engine'
        );
        for (const prob of national.problems || []) {
          const topEv = prob.evidence?.[0]?.title ? ` | Top evidence: ${prob.evidence[0].title}` : '';
          const detail = [
            `Code: ${prob.code}`,
            `Loop: ${prob.loopCode || 'N/A'}`,
            `Priority: ${prob.priorityScore ?? 'N/A'}`,
            `Share: ${prob.sharePct ?? 0}%`,
            `WHO: ${prob.who || 'N/A'}`,
            `WHERE: ${prob.where || 'N/A'}`,
            `Diagnosis: ${prob.diagnosis || ''}${topEv}`,
          ].join(' ; ');
          add(
            'Telemetry_Policy_Named_Problems',
            ['national', prob.code, prob.who || prob.name],
            `[Tier 1 #${prob.rank ?? ''}] ${prob.name}`,
            typeof prob.evidenceCount === 'number' ? prob.evidenceCount : 0,
            'signals',
            prob.when || natUpdated,
            prob.severity || 'WATCH',
            detail,
            prob.lineage || 'Deterministic Empirical Problem Naming v1'
          );
        }
      }
      for (const mGroup of namedProblems.byMinistry || []) {
        const ministryName = mGroup.ministry || 'Ministry';
        for (const prob of (mGroup.problems || []).slice(0, 3)) {
          const topEv = prob.evidence?.[0]?.title ? ` | Top evidence: ${prob.evidence[0].title}` : '';
          const detail = [
            `Code: ${prob.code}`,
            `Loop: ${prob.loopCode || 'N/A'}`,
            `Priority: ${prob.priorityScore ?? 'N/A'}`,
            `Share: ${prob.sharePct ?? 0}%`,
            `WHERE: ${prob.where || 'National'}`,
            `Diagnosis: ${prob.diagnosis || ''}${topEv}`,
          ].join(' ; ');
          add(
            'Telemetry_Policy_Named_Problems',
            ['ministry', ministryName, prob.code, prob.name],
            `[Tier 2 · ${ministryName.split(',')[0]}] ${prob.name}`,
            typeof prob.evidenceCount === 'number' ? prob.evidenceCount : 0,
            'signals',
            prob.when || updatedAt,
            prob.severity || 'WATCH',
            detail,
            prob.lineage || 'Deterministic Empirical Problem Naming v1'
          );
        }
      }
    }
  }

  // Always populate the 3 Master Codebook tabs so the Google Sheet stays an authoritative working codebook
  if (data.includeCodebook !== false) {
    const codebook = buildCodebookEntries();
    for (const [tabName, entries] of Object.entries(codebook)) {
      for (const entry of entries) {
        add(
          tabName,
          entry.key,
          entry.metric,
          entry.value,
          entry.unit,
          entry.period,
          entry.status,
          entry.lineage,
          entry.source
        );
      }
    }
  }

  return groups;
}

export async function publishTelemetrySnapshot({ providers, url, token, fetchImpl = fetch }) {
  const parsedUrl = new URL(url);
  if (parsedUrl.protocol !== 'https:' || parsedUrl.hostname !== 'script.google.com' ||
      parsedUrl.username || parsedUrl.password || parsedUrl.port || parsedUrl.search || parsedUrl.hash ||
      !/^\/macros\/s\/[a-zA-Z0-9_-]+\/exec$/.test(parsedUrl.pathname)) {
    throw new Error('Telemetry Sheets URL must be an HTTPS Google Apps Script URL');
  }
  const entries = await Promise.all(Object.entries(providers).map(async ([name, provider]) => {
    let timer;
    try {
      return [name, await Promise.race([
        provider(),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Source timed out')), 90000);
        }),
      ])];
    } catch {
      console.warn(`Telemetry Sheets source ${name} failed; its snapshot was not updated.`);
      return [name, null];
    } finally {
      clearTimeout(timer);
    }
  }));
  const groups = buildTelemetryGroups(Object.fromEntries(entries));
  let response = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, type: 'telemetry_snapshot_v1', groups }),
    signal: AbortSignal.timeout(120000),
    redirect: 'manual',
  });
  if ([301, 302, 303].includes(response.status)) {
    const location = response.headers.get('location');
    const redirect = location ? new URL(location, parsedUrl) : null;
    if (!redirect || redirect.protocol !== 'https:' || redirect.hostname !== 'script.googleusercontent.com' ||
        redirect.username || redirect.password || redirect.port) {
      throw new Error('Telemetry Sheets bridge returned an unexpected redirect');
    }
    response = await fetchImpl(redirect.href, { signal: AbortSignal.timeout(120000), redirect: 'manual' });
  }
  if (!response.ok) throw new Error(`Telemetry Sheets bridge HTTP ${response.status}`);
  const result = await response.json();
  const expected = Object.values(groups).reduce((sum, rows) => sum + rows.length, 0);
  if (result?.status !== 'success' || result.rowsWritten !== expected) {
    const rawMsg = typeof result?.message === 'string' && result.message.trim()
      ? result.message.trim().slice(0, 120)
      : `status=${String(result?.status || 'unknown')}, rowsWritten=${String(result?.rowsWritten ?? 'none')}, expected=${expected}`;
    const upgradeHint = /Invalid telemetry tab/i.test(rawMsg)
      ? ' — Paste updated automation/google_apps_script.gs into Apps Script and deploy a New Version so the 4 new Codebook & Named Problems tabs are accepted.'
      : '';
    throw new Error(`Telemetry Sheets bridge did not confirm the snapshot (${rawMsg}${upgradeHint})`);
  }
  return { rowsWritten: expected, failedSources: entries.filter(([, value]) => value === null).map(([name]) => name) };
}
