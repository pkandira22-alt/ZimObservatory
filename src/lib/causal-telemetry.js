/**
 * KUVHURA Causal Relationships Telemetry Engine (Node.js runtime parity with kuvhura_causal_engine.py)
 *
 * Implements:
 * - Step 1 Period Alignment (YYYYMM), Anticipation Windows, Survey n >= 5 Gate, D1 Blind-Spot Null Preservation
 * - Composite-Ratio Guardrail (flags phi, phi_adj, yp_yield against single-cause misattribution)
 * - DAG Role Validation (strict disjoint confounders / mediators / colliders_or_gates)
 * - Panel Balance & Missingness Audit
 * - Two-Way Fixed Effects (TWFE) Event-Study Estimator with Entity-Clustered SEs,
 *   Joint Pre-Trend Wald Test, Group-Time ATT, and Relative-Magnitude Sensitivity Bounds (HonestDiD-style M-grid)
 * - Honest Readiness Gating (never imputes nulls or fabricates causal claims when panel depth or n >= 5 fails)
 */

export const SUPPORTED_ESTIMATORS = Object.freeze(['staggered_did', 'event_study', 'sdid']);

export const DEFAULT_READINESS_CONFIG = Object.freeze({
  unit_col: 'sector_id',
  date_col: 'obs_date',
  period_col: 'period',
  onset_period: 202607,
  anticipation_months: 2,
  min_survey_n: 5,
  survey_count_col: 'survey_n',
  survey_gated_cols: [],
  composite_ratio_cols: ['phi', 'phi_adj', 'yp_yield'],
  d1_blind_spot_cols: ['devolution_transfer_ratio', 'oag_audit_compliance_share'],
});

export function parsePeriodYYYYMM(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') {
    return null;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isInteger(value)) return null;
    const text = String(value);
    if (text.length !== 6) return null;
    const year = Number(text.slice(0, 4));
    const month = Number(text.slice(4));
    return year > 0 && month >= 1 && month <= 12 ? year * 100 + month : null;
  }
  const text = String(value).trim();
  if (/^\d{6}$/.test(text)) {
    const year = Number(text.slice(0, 4));
    const month = Number(text.slice(4));
    return year > 0 && month >= 1 && month <= 12 ? year * 100 + month : null;
  }
  const ym = text.match(/^(\d{4})-(\d{2})(?:-\d{2})?(?:[T\s].*)?$/);
  if (ym) {
    const year = Number(ym[1]);
    const month = Number(ym[2]);
    return year > 0 && month >= 1 && month <= 12 ? year * 100 + month : null;
  }
  const parsed = Date.parse(text);
  if (!Number.isFinite(parsed)) return null;
  const dt = new Date(parsed);
  return dt.getUTCFullYear() * 100 + (dt.getUTCMonth() + 1);
}

export function monthSequence(yyyymm) {
  const period = parsePeriodYYYYMM(yyyymm);
  if (period === null) return null;
  const year = Math.floor(period / 100);
  const month = period - year * 100;
  return year * 12 + month - 1;
}

function roundNum(value, decimals = 4) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function isNullish(val) {
  return val === null || val === undefined || (typeof val === 'number' && Number.isNaN(val)) || val === '';
}

export function validateCausalRelationship(rel) {
  if (!rel || !rel.edge_id) {
    throw new Error('CausalRelationship requires a non-empty edge_id.');
  }
  const estimator = rel.estimator || 'staggered_did';
  if (!SUPPORTED_ESTIMATORS.includes(estimator)) {
    throw new Error(`[${rel.edge_id}] Unsupported estimator '${estimator}'.`);
  }
  const confounders = new Set(rel.confounders || []);
  const mediators = new Set(rel.mediators || []);
  const colliders = new Set(rel.colliders_or_gates || []);
  const overlapCM = [...confounders].filter(c => mediators.has(c));
  const overlapCG = [...new Set([...confounders, ...mediators])].filter(c => colliders.has(c));
  if (overlapCM.length || overlapCG.length) {
    throw new Error(
      `[${rel.edge_id}] Invalid DAG roles: confounder/mediator overlap=${JSON.stringify(overlapCM)}, collider/gate overlap=${JSON.stringify(overlapCG)}`
    );
  }
  return {
    edge_id: rel.edge_id,
    title: rel.title || rel.edge_id,
    pillar: rel.pillar || 'Pillar II / IV',
    treatment_col: rel.treatment_col,
    treatment_label: rel.treatment_label || rel.treatment_col,
    outcome_col: rel.outcome_col,
    outcome_label: rel.outcome_label || rel.outcome_col,
    estimator,
    cohort_col: rel.cohort_col || 'first_treat_period',
    post_col: rel.post_col || 'post_shock',
    confounders: [...confounders],
    mediators: [...mediators],
    colliders_or_gates: [...colliders],
    post_periods: Array.isArray(rel.post_periods) ? [...rel.post_periods] : [],
    notes: rel.notes || '',
  };
}

export function prepareAndAuditStep1(rawRows, userCfg = {}) {
  const cfg = { ...DEFAULT_READINESS_CONFIG, ...userCfg };
  if (cfg.anticipation_months < 0) throw new Error('anticipation_months must be non-negative.');
  if (cfg.min_survey_n < 0) throw new Error('min_survey_n must be non-negative.');
  const onset = parsePeriodYYYYMM(cfg.onset_period);
  if (onset === null) throw new Error(`Invalid onset_period '${cfg.onset_period}'; expected YYYYMM.`);
  const onsetSeq = monthSequence(onset);
  const anticipationStart = onsetSeq - cfg.anticipation_months;

  const rows = Array.isArray(rawRows) ? rawRows.map(r => ({ ...r })) : [];
  const allCols = new Set();
  for (const r of rows) {
    Object.keys(r || {}).forEach(k => allCols.add(k));
  }

  let unalignedOrNullPeriods = 0;
  const periodSet = new Set();
  const unitSet = new Set();

  for (const row of rows) {
    const rawPeriodVal = Object.prototype.hasOwnProperty.call(row, cfg.date_col)
      ? row[cfg.date_col]
      : row[cfg.period_col];
    const parsedPeriod = parsePeriodYYYYMM(rawPeriodVal);
    row[cfg.period_col] = parsedPeriod;
    if (parsedPeriod === null) {
      unalignedOrNullPeriods += 1;
      row.month_seq = null;
      row.post_shock = null;
      row.pre_window_ant = null;
    } else {
      periodSet.add(parsedPeriod);
      const seq = monthSequence(parsedPeriod);
      row.month_seq = seq;
      row.post_shock = seq >= onsetSeq ? 1 : 0;
      row.pre_window_ant = seq >= anticipationStart && seq < onsetSeq ? 1 : 0;
    }
    if (!isNullish(row[cfg.unit_col])) {
      unitSet.add(String(row[cfg.unit_col]));
    }
  }

  const surveyGatedCols = Array.isArray(cfg.survey_gated_cols) ? cfg.survey_gated_cols : [];
  const gatedApplied = {};
  for (const col of surveyGatedCols) {
    if (!allCols.has(col)) continue;
    let gatedCount = 0;
    for (const row of rows) {
      const nVal = Number(row[cfg.survey_count_col]);
      const lowN = isNullish(row[cfg.survey_count_col]) || !Number.isFinite(nVal) || nVal < cfg.min_survey_n;
      if (lowN && !isNullish(row[col])) {
        gatedCount += 1;
        row[col] = null;
      }
    }
    gatedApplied[col] = gatedCount;
  }

  const d1NullRates = {};
  const d1MissingCols = [];
  for (const col of cfg.d1_blind_spot_cols || []) {
    if (!allCols.has(col)) {
      d1MissingCols.push(col);
    } else {
      const nulls = rows.filter(r => isNullish(r[col])).length;
      d1NullRates[col] = rows.length ? roundNum(nulls / rows.length, 4) : 1;
    }
  }

  const compositeFlagged = (cfg.composite_ratio_cols || []).filter(col => allCols.has(col));

  return {
    alignedRows: rows,
    report: {
      rows_total: rows.length,
      units_count: unitSet.size,
      aligned_periods_yyyymm: [...periodSet].sort((a, b) => a - b),
      unaligned_or_null_periods: unalignedOrNullPeriods,
      onset_period_yyyymm: onset,
      d1_blind_spot_null_rates: d1NullRates,
      d1_missing_cols: d1MissingCols,
      survey_gate_min_n: cfg.min_survey_n,
      survey_rows_gated_to_nan: gatedApplied,
      composite_ratios_flagged_do_not_treat_as_single_cause: compositeFlagged,
    },
  };
}

export function auditPanel(rows, relationships, { unit_col = 'sector_id', time_col = 'period', cluster_col = 'sector_id' } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const allCols = new Set();
  for (const r of list) Object.keys(r || {}).forEach(k => allCols.add(k));

  const referenced = new Set([unit_col, time_col, cluster_col]);
  for (const rel of relationships) {
    referenced.add(rel.treatment_col);
    referenced.add(rel.outcome_col);
    referenced.add(rel.cohort_col);
    referenced.add(rel.post_col);
    (rel.confounders || []).forEach(c => referenced.add(c));
  }

  const present = [...referenced].filter(c => allCols.has(c)).sort();
  const missing = [...referenced].filter(c => !allCols.has(c)).sort();

  const unitSet = new Set();
  const periodSet = new Set();
  const pairSet = new Set();
  let hasNullKey = false;
  let hasDuplicatePair = false;

  if (allCols.has(unit_col) && allCols.has(time_col)) {
    for (const r of list) {
      if (isNullish(r[unit_col]) || isNullish(r[time_col])) {
        hasNullKey = true;
      } else {
        const u = String(r[unit_col]);
        const t = String(r[time_col]);
        unitSet.add(u);
        periodSet.add(t);
        const key = `${u}::${t}`;
        if (pairSet.has(key)) hasDuplicatePair = true;
        pairSet.add(key);
      }
    }
  } else {
    hasNullKey = true;
  }

  const isBalanced = Boolean(
    unitSet.size > 0
    && periodSet.size > 0
    && !hasNullKey
    && !hasDuplicatePair
    && list.length === unitSet.size * periodSet.size
  );

  const nullShareByCol = {};
  for (const col of present) {
    const nulls = list.filter(r => isNullish(r[col])).length;
    nullShareByCol[col] = list.length ? roundNum(nulls / list.length, 4) : 1;
  }

  const estimatedProxyCols = [...allCols]
    .filter(c => /(_est|_proxy|_score)$/.test(c))
    .sort();

  return {
    n_edges: relationships.length,
    n_rows: list.length,
    n_units: unitSet.size,
    n_periods: periodSet.size,
    is_balanced_panel: isBalanced,
    missing_required_cols: missing,
    null_share_by_col: nullShareByCol,
    estimated_proxy_cols: estimatedProxyCols,
  };
}

// --- Pure JS Linear Algebra & Statistical Helpers ---

function invertMatrix(matrix) {
  const n = matrix.length;
  if (n === 0) return [];
  const aug = matrix.map((row, i) => [
    ...row.map(Number),
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r][col]) > maxAbs) {
        maxAbs = Math.abs(aug[r][col]);
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-11) return null;
    if (pivotRow !== col) {
      [aug[col], aug[pivotRow]] = [aug[pivotRow], aug[col]];
    }
    const pivot = aug[col][col];
    for (let j = 0; j < 2 * n; j++) aug[col][j] /= pivot;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      if (factor === 0) continue;
      for (let j = 0; j < 2 * n; j++) {
        aug[r][j] -= factor * aug[col][j];
      }
    }
  }
  return aug.map(row => row.slice(n));
}

function logGamma(z) {
  const coeffs = [
    76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5,
  ];
  let x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < coeffs.length; j++) {
    y += 1;
    ser += coeffs[j] / y;
  }
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

// Upper regularized gamma Q(a, x) for chi-square p-value = Q(df/2, stat/2)
function chiSquareSurvival(stat, df) {
  if (!Number.isFinite(stat) || stat < 0 || !Number.isFinite(df) || df <= 0) return null;
  if (stat === 0) return 1;
  const a = df / 2;
  const x = stat / 2;
  const gln = logGamma(a);
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 1; n <= 200; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-12) break;
    }
    const p = sum * Math.exp(-x + a * Math.log(x) - gln);
    return Math.max(0, Math.min(1, 1 - p));
  }
  let b = x + 1 - a;
  let c = 1 / 1e-30;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  const q = Math.exp(-x + a * Math.log(x) - gln) * h;
  return Math.max(0, Math.min(1, q));
}

function twoWayDemean(values, unitIds, timeIds, useEntityFE = true, useTimeFE = true, maxIter = 40) {
  const n = values.length;
  const res = values.slice();
  if (!useEntityFE && !useTimeFE) {
    const mean = res.reduce((a, b) => a + b, 0) / Math.max(1, n);
    for (let i = 0; i < n; i++) res[i] -= mean;
    return res;
  }
  for (let iter = 0; iter < maxIter; iter++) {
    let maxChange = 0;
    if (useEntityFE) {
      const sums = new Map();
      const counts = new Map();
      for (let i = 0; i < n; i++) {
        const u = unitIds[i];
        sums.set(u, (sums.get(u) || 0) + res[i]);
        counts.set(u, (counts.get(u) || 0) + 1);
      }
      for (let i = 0; i < n; i++) {
        const m = sums.get(unitIds[i]) / counts.get(unitIds[i]);
        res[i] -= m;
        if (Math.abs(m) > maxChange) maxChange = Math.abs(m);
      }
    }
    if (useTimeFE) {
      const sums = new Map();
      const counts = new Map();
      for (let i = 0; i < n; i++) {
        const t = timeIds[i];
        sums.set(t, (sums.get(t) || 0) + res[i]);
        counts.set(t, (counts.get(t) || 0) + 1);
      }
      for (let i = 0; i < n; i++) {
        const m = sums.get(timeIds[i]) / counts.get(timeIds[i]);
        res[i] -= m;
        if (Math.abs(m) > maxChange) maxChange = Math.abs(m);
      }
    }
    if (maxChange < 1e-10) break;
  }
  return res;
}

/**
 * Fits a Two-Way Fixed Effects (or Interrupted Time-Series OLS when n_units === 1)
 * event-study model with entity-clustered (or HC1) covariance and joint pre-trend Wald test.
 */
export function fitEventStudyOLS({
  rows,
  unitCol = 'sector_id',
  timeCol = 'period',
  outcomeCol,
  eventCols,
  confounders = [],
  useEntityFE = true,
  useTimeFE = true,
  leadCols = [],
  lagCols = [],
}) {
  const n = rows.length;
  if (n < 6) return { ok: false, reason: `Insufficient complete rows (n=${n}; need >= 6).` };

  const unitIds = rows.map(r => String(r[unitCol]));
  const timeIds = rows.map(r => String(r[timeCol]));
  const yRaw = rows.map(r => Number(r[outcomeCol]));
  const y = twoWayDemean(yRaw, unitIds, timeIds, useEntityFE, useTimeFE);

  const candidateNames = [...new Set([...eventCols, ...confounders])];
  const activeCols = [];
  const activeVectors = [];

  for (const col of candidateNames) {
    const rawVec = rows.map(r => Number(r[col]));
    const demeaned = twoWayDemean(rawVec, unitIds, timeIds, useEntityFE, useTimeFE);
    const ss = demeaned.reduce((acc, v) => acc + v * v, 0);
    if (ss > 1e-9) {
      activeCols.push(col);
      activeVectors.push(demeaned);
    }
  }

  const k = activeCols.length;
  if (k === 0) {
    return { ok: false, reason: 'All event-study terms were absorbed by fixed effects or had zero variance.' };
  }

  // Drop collinear columns greedily if XtX is near-singular
  let keptIdx = activeCols.map((_, idx) => idx);
  let XtXInv = null;
  let XtX = null;
  while (keptIdx.length > 0) {
    const m = keptIdx.length;
    XtX = Array.from({ length: m }, () => Array(m).fill(0));
    for (let a = 0; a < m; a++) {
      const va = activeVectors[keptIdx[a]];
      for (let b = a; b < m; b++) {
        const vb = activeVectors[keptIdx[b]];
        let s = 0;
        for (let i = 0; i < n; i++) s += va[i] * vb[i];
        XtX[a][b] = s;
        XtX[b][a] = s;
      }
    }
    XtXInv = invertMatrix(XtX);
    if (XtXInv) break;
    keptIdx.pop();
  }

  if (!XtXInv || keptIdx.length === 0) {
    return { ok: false, reason: 'Design matrix is singular after fixed-effects absorption.' };
  }

  const finalCols = keptIdx.map(i => activeCols[i]);
  const finalVecs = keptIdx.map(i => activeVectors[i]);
  const m = finalCols.length;

  // X'y
  const Xty = Array(m).fill(0);
  for (let a = 0; a < m; a++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += finalVecs[a][i] * y[i];
    Xty[a] = s;
  }

  // beta = (X'X)^-1 X'y
  const beta = Array(m).fill(0);
  for (let a = 0; a < m; a++) {
    let s = 0;
    for (let b = 0; b < m; b++) s += XtXInv[a][b] * Xty[b];
    beta[a] = s;
  }

  // Residuals
  const resid = Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    let pred = 0;
    for (let a = 0; a < m; a++) pred += finalVecs[a][i] * beta[a];
    resid[i] = y[i] - pred;
  }

  // Cluster-robust covariance (entity clusters if G >= 3, else HC1)
  const clusterGroups = new Map();
  for (let i = 0; i < n; i++) {
    const g = unitIds[i];
    if (!clusterGroups.has(g)) clusterGroups.set(g, []);
    clusterGroups.get(g).push(i);
  }
  const G = clusterGroups.size;
  const meat = Array.from({ length: m }, () => Array(m).fill(0));
  let covType = 'HC1';

  if (G >= 3) {
    covType = 'clustered_entity';
    for (const indices of clusterGroups.values()) {
      const score = Array(m).fill(0);
      for (const i of indices) {
        for (let a = 0; a < m; a++) score[a] += finalVecs[a][i] * resid[i];
      }
      for (let a = 0; a < m; a++) {
        for (let b = 0; b < m; b++) meat[a][b] += score[a] * score[b];
      }
    }
    const dfCorrection = (G / Math.max(1, G - 1)) * ((n - 1) / Math.max(1, n - m));
    for (let a = 0; a < m; a++) {
      for (let b = 0; b < m; b++) meat[a][b] *= dfCorrection;
    }
  } else {
    const dfCorrection = n / Math.max(1, n - m);
    for (let i = 0; i < n; i++) {
      const r2 = resid[i] * resid[i] * dfCorrection;
      for (let a = 0; a < m; a++) {
        for (let b = 0; b < m; b++) meat[a][b] += finalVecs[a][i] * finalVecs[b][i] * r2;
      }
    }
  }

  // V = XtXInv * meat * XtXInv
  const tmp = Array.from({ length: m }, () => Array(m).fill(0));
  for (let a = 0; a < m; a++) {
    for (let b = 0; b < m; b++) {
      let s = 0;
      for (let c = 0; c < m; c++) s += XtXInv[a][c] * meat[c][b];
      tmp[a][b] = s;
    }
  }
  const V = Array.from({ length: m }, () => Array(m).fill(0));
  for (let a = 0; a < m; a++) {
    for (let b = 0; b < m; b++) {
      let s = 0;
      for (let c = 0; c < m; c++) s += tmp[a][c] * XtXInv[c][b];
      V[a][b] = s;
    }
  }

  const params = {};
  const stdErrors = {};
  const ci95 = {};
  for (let a = 0; a < m; a++) {
    const col = finalCols[a];
    if (!eventCols.includes(col)) continue;
    const est = beta[a];
    const se = Math.sqrt(Math.max(0, V[a][a]));
    params[col] = roundNum(est, 4);
    stdErrors[col] = roundNum(se, 4);
    ci95[col] = [roundNum(est - 1.96 * se, 4), roundNum(est + 1.96 * se, 4)];
  }

  // Joint pre-trend Wald test on estimated lead columns
  const estLeadIndices = leadCols
    .map(c => finalCols.indexOf(c))
    .filter(idx => idx >= 0);
  let pretrendWald = null;
  if (estLeadIndices.length > 0) {
    const pLead = estLeadIndices.length;
    const bLead = estLeadIndices.map(i => beta[i]);
    const vLead = estLeadIndices.map(i => estLeadIndices.map(j => V[i][j]));
    const vLeadInv = invertMatrix(vLead);
    if (vLeadInv) {
      let stat = 0;
      for (let a = 0; a < pLead; a++) {
        for (let b = 0; b < pLead; b++) stat += bLead[a] * vLeadInv[a][b] * bLead[b];
      }
      stat = Math.max(0, stat);
      pretrendWald = {
        lead_terms: estLeadIndices.map(i => finalCols[i]),
        df: pLead,
        stat: roundNum(stat, 4),
        pval: roundNum(chiSquareSurvival(stat, pLead), 4),
      };
    }
  }

  // Average post-treatment ATT across estimated lag columns
  const estLagIndices = lagCols
    .map(c => finalCols.indexOf(c))
    .filter(idx => idx >= 0);
  let postAtt = null;
  let honestDidGrid = {};
  if (estLagIndices.length > 0) {
    const w = 1 / estLagIndices.length;
    const att = estLagIndices.reduce((acc, idx) => acc + beta[idx] * w, 0);
    let varAtt = 0;
    for (const i of estLagIndices) {
      for (const j of estLagIndices) varAtt += w * w * V[i][j];
    }
    const seAtt = Math.sqrt(Math.max(0, varAtt));
    const zStat = seAtt > 1e-10 ? att / seAtt : 0;
    const pvalAtt = roundNum(chiSquareSurvival(zStat * zStat, 1), 4);
    postAtt = {
      lag_terms: estLagIndices.map(i => finalCols[i]),
      att: roundNum(att, 4),
      se: roundNum(seAtt, 4),
      ci_low: roundNum(att - 1.96 * seAtt, 4),
      ci_high: roundNum(att + 1.96 * seAtt, 4),
      pval: pvalAtt,
    };

    // Relative-magnitude sensitivity grid (HonestDiD-style Rambachan-Roth bounds)
    const maxPreDrift = estLeadIndices.length > 0
      ? Math.max(...estLeadIndices.map(i => Math.abs(beta[i])))
      : 0;
    for (const M of [0.0, 0.5, 1.0, 1.5, 2.0]) {
      const biasBound = M * maxPreDrift;
      honestDidGrid[String(M)] = {
        M,
        lb: roundNum(att - biasBound - 1.96 * seAtt, 4),
        ub: roundNum(att + biasBound + 1.96 * seAtt, 4),
        robust_excludes_zero: (att - biasBound - 1.96 * seAtt) > 0 || (att + biasBound + 1.96 * seAtt) < 0,
      };
    }
  }

  return {
    ok: true,
    n_obs: n,
    n_clusters: G,
    cov_type: covType,
    event_study_params: params,
    event_study_se: stdErrors,
    event_study_ci95: ci95,
    pretrend_joint_wald: pretrendWald,
    post_att: postAtt,
    honest_did_grid: honestDidGrid,
  };
}

const STATE_OWNED_EPU_PAPERS = new Set(['The Herald', 'The Chronicle']);

/**
 * Builds the complete live Causal Relationships Telemetry payload from real Observatory streams.
 */
export function buildLiveCausalTelemetry({
  epuPayload = null,
  timeline = [],
  provincialTelemetry = null,
  policyAdminStatus = null,
  policyAdminSheets = null,
  surveyTelemetry = null,
  treasuryStatus = null,
  hansardStatus = null,
  panelArchiveSnapshots = [],
} = {}) {
  const generatedAt = new Date().toISOString();
  const surveyN = Number(surveyTelemetry?.responseCount ?? 0);
  const surveyGatePassed = Number.isFinite(surveyN) && surveyN >= 5;

  const edges = [];

  // =========================================================================
  // EDGE 1: Live 7-Newspaper Multi-Month EPU Archive Panel (REAL MEASURED PANEL)
  // =========================================================================
  const epuSeries = Array.isArray(epuPayload?.series) ? epuPayload.series : [];
  const epuMonths = epuSeries
    .map(s => ({ ...s, yyyymm: parsePeriodYYYYMM(s.period) }))
    .filter(s => s.yyyymm !== null)
    .sort((a, b) => a.yyyymm - b.yyyymm);

  // Choose onset as the latest shock month with >= 2 prior periods and >= 1 post period
  const epuValidMonths = epuMonths.filter(m => {
    const counts = m.counts && typeof m.counts === 'object' ? Object.values(m.counts) : [];
    const activeTotal = counts.reduce((acc, c) => acc + Number(c?.total || 0), 0);
    return activeTotal > 0;
  });
  const epuOnsetPeriod = epuValidMonths.length >= 4
    ? epuValidMonths[Math.max(2, epuValidMonths.length - 2)].yyyymm
    : (epuMonths.length ? epuMonths[epuMonths.length - 1].yyyymm : 202607);

  const epuPanelRows = [];
  const epuSources = Array.isArray(epuPayload?.sources) && epuPayload.sources.length
    ? epuPayload.sources
    : ['The Herald', 'The Chronicle', 'NewsDay', 'Daily News', 'Business Weekly', 'The Financial Gazette', 'Zimbabwe Independent'];

  for (const m of epuMonths) {
    const counts = m.counts || {};
    for (const paper of epuSources) {
      const rec = counts[paper] || {};
      const total = Number(rec.total || 0);
      const epuCount = Number(rec.epu || 0);
      const isIndependent = STATE_OWNED_EPU_PAPERS.has(paper) ? 0 : 1;
      // Preserve null when census total === 0 (never impute!)
      const epuRate = total > 0 ? roundNum((epuCount / total) * 100, 4) : null;
      epuPanelRows.push({
        sector_id: paper,
        obs_date: m.period,
        independent_press_treated: isIndependent,
        first_treat_period: isIndependent ? epuOnsetPeriod : 0,
        epu_intensity_rate: epuRate,
        article_volume_log: total > 0 ? roundNum(Math.log1p(total), 4) : null,
        devolution_transfer_ratio: null,
        oag_audit_compliance_share: null,
        survey_n: surveyN,
      });
    }
  }

  const edge1Spec = validateCausalRelationship({
    edge_id: 'epu_independent_press_divergence',
    title: 'Independent Press Exposure → Policy Uncertainty Reporting Intensity (EPU Rate)',
    pillar: 'Pillar II · Media & Information Asymmetry',
    treatment_col: 'independent_press_treated',
    treatment_label: 'Independent Press Cohort (5 papers vs 2 state dailies)',
    outcome_col: 'epu_intensity_rate',
    outcome_label: 'EPU Article Share (% of monthly outlet census)',
    estimator: 'event_study',
    confounders: ['article_volume_log'],
    mediators: ['social_amplification_score'],
    colliders_or_gates: ['epu_alert_regime'],
    notes: 'Live 7-newspaper monthly census panel from epu_articles.sqlite3. Zero-article outlet-months preserved as null (never imputed).',
  });

  const step1Epu = prepareAndAuditStep1(epuPanelRows, {
    onset_period: epuOnsetPeriod,
    anticipation_months: 2,
    min_survey_n: 5,
  });
  const auditEpu = auditPanel(step1Epu.alignedRows, [edge1Spec]);

  // Build event-time dummies relative to epuOnsetPeriod for estimable rows
  const epuOnsetSeq = monthSequence(epuOnsetPeriod);
  const epuLeads = [-3, -2];
  const epuLags = [0, 1];
  const epuEventCols = [];
  const epuLeadCols = [];
  const epuLagCols = [];
  for (const k of [...epuLeads, ...epuLags]) {
    const colName = `rel_k_${k}`.replace('-', 'm');
    epuEventCols.push(colName);
    if (k < 0) epuLeadCols.push(colName);
    else epuLagCols.push(colName);
  }
  const epuCompleteRows = [];
  for (const r of step1Epu.alignedRows) {
    if (isNullish(r.epu_intensity_rate) || isNullish(r.article_volume_log) || r.month_seq === null) continue;
    const relTime = r.first_treat_period > 0 ? r.month_seq - epuOnsetSeq : null;
    const rowCopy = { ...r, rel_time: relTime };
    for (const k of [...epuLeads, ...epuLags]) {
      const colName = `rel_k_${k}`.replace('-', 'm');
      rowCopy[colName] = relTime === k ? 1 : 0;
    }
    epuCompleteRows.push(rowCopy);
  }

  const epuFit = epuCompleteRows.length >= 8
    ? fitEventStudyOLS({
        rows: epuCompleteRows,
        unitCol: 'sector_id',
        timeCol: 'period',
        outcomeCol: 'epu_intensity_rate',
        eventCols: epuEventCols,
        confounders: ['article_volume_log'],
        useEntityFE: true,
        useTimeFE: true,
        leadCols: epuLeadCols,
        lagCols: epuLagCols,
      })
    : { ok: false, reason: `Insufficient non-null outlet-month observations (n=${epuCompleteRows.length}; need >= 8).` };

  edges.push({
    ...edge1Spec,
    status: epuFit.ok ? 'estimated' : 'readiness_gated',
    lineage: 'Measured Directly (EPU Archive)',
    is_estimated_proxy_outcome: false,
    step1_readiness: step1Epu.report,
    panel_audit: auditEpu,
    estimation: epuFit.ok ? epuFit : null,
    gate_reason: epuFit.ok ? null : epuFit.reason,
    warnings: [
      ...(auditEpu.null_share_by_col.epu_intensity_rate > 0
        ? [`Null-preserved outlet-months: ${Math.round(auditEpu.null_share_by_col.epu_intensity_rate * 100)}% of panel cells had zero census articles and were excluded without imputation.`]
        : []),
      ...(epuFit.ok && epuFit.pretrend_joint_wald && epuFit.pretrend_joint_wald.pval !== null && epuFit.pretrend_joint_wald.pval < 0.05
        ? [`Pre-trend joint Wald test p=${epuFit.pretrend_joint_wald.pval} < 0.05: parallel-trends caution applies.`]
        : []),
    ],
  });

  // =========================================================================
  // EDGE 2: 30-Day Empirical Macro/Fiscal Shock → Systemic Risk (Interrupted Time-Series Event Study)
  // =========================================================================
  const tlList = Array.isArray(timeline) ? timeline.filter(d => d && d.date) : [];
  const sortedTl = [...tlList].sort((a, b) => String(a.date).localeCompare(String(b.date)));

  // Identify macro/fiscal shock onset day (highest positive jump in macro_volatility_proxy or treasury_friction)
  let shockIdx = -1;
  let maxJump = -Infinity;
  for (let i = 4; i < sortedTl.length - 2; i++) {
    const cur = Number(sortedTl[i].macro_volatility_proxy ?? sortedTl[i].fsi ?? 0);
    const prev = Number(sortedTl[i - 1].macro_volatility_proxy ?? sortedTl[i - 1].fsi ?? 0);
    const jump = cur - prev;
    if (Number.isFinite(jump) && jump > maxJump) {
      maxJump = jump;
      shockIdx = i;
    }
  }
  if (shockIdx < 0 && sortedTl.length >= 10) shockIdx = Math.floor(sortedTl.length * 0.6);

  const tlEventLeads = [-4, -3, -2];
  const tlEventLags = [0, 1, 2, 3];
  const tlEventCols = [...tlEventLeads, ...tlEventLags].map(k => `rel_k_${k}`.replace('-', 'm'));
  const tlLeadCols = tlEventLeads.map(k => `rel_k_${k}`.replace('-', 'm'));
  const tlLagCols = tlEventLags.map(k => `rel_k_${k}`.replace('-', 'm'));

  const tlRows = sortedTl.map((entry, idx) => {
    const relDay = shockIdx >= 0 ? idx - shockIdx : null;
    const row = {
      sector_id: 'national_macro_system',
      obs_date: entry.date,
      day_index: idx,
      high_macro_fiscal_shock: relDay !== null && relDay >= 0 ? 1 : 0,
      first_treat_period: shockIdx >= 0 ? parsePeriodYYYYMM(sortedTl[shockIdx].date) : 0,
      markov_crisis_proxy: Number.isFinite(Number(entry.markov_crisis_prob)) ? Number(entry.markov_crisis_prob) : null,
      phi: Number.isFinite(Number(entry.phi)) ? Number(entry.phi) : null,
      fsi_baseline: Number.isFinite(Number(entry.fsi)) ? Number(entry.fsi) : null,
      hansard_friction: Number.isFinite(Number(entry.hansard_friction)) ? Number(entry.hansard_friction) : null,
      devolution_transfer_ratio: null,
      oag_audit_compliance_share: null,
      survey_n: surveyN,
    };
    for (const k of [...tlEventLeads, ...tlEventLags]) {
      const colName = `rel_k_${k}`.replace('-', 'm');
      row[colName] = relDay === k ? 1 : 0;
    }
    return row;
  });

  const edge2Spec = validateCausalRelationship({
    edge_id: 'macro_fiscal_shock_to_crisis_risk',
    title: 'Macro / Fiscal Volatility Shock → Markov Crisis Risk Trajectory (30-Day Event Window)',
    pillar: 'Pillar I · Systemic Risk & Dual-Engine Telemetry',
    treatment_col: 'high_macro_fiscal_shock',
    treatment_label: shockIdx >= 0 ? `Macro Volatility Shock Onset (${sortedTl[shockIdx].date})` : 'Macro Volatility Shock',
    outcome_col: 'markov_crisis_proxy',
    outcome_label: 'Markov Crisis Risk Probability (%) [Proxy]',
    estimator: 'event_study',
    confounders: ['fsi_baseline'],
    mediators: ['social_volume_spike'],
    colliders_or_gates: ['warning_level_band', 'phi'],
    notes: 'Single-series interrupted event study across the 30-day empirical timeline. Composite ratio phi is excluded as a single causal mediator/outcome per Step 1 guardrails.',
  });

  const tlStep1 = prepareAndAuditStep1(tlRows, {
    onset_period: shockIdx >= 0 ? parsePeriodYYYYMM(sortedTl[shockIdx].date) : 202611,
    anticipation_months: 1,
    min_survey_n: 5,
  });
  const tlAudit = auditPanel(tlStep1.alignedRows, [edge2Spec], { time_col: 'obs_date' });
  const tlComplete = tlStep1.alignedRows.filter(r => !isNullish(r.markov_crisis_proxy) && !isNullish(r.fsi_baseline));
  const tlFit = tlComplete.length >= 10
    ? fitEventStudyOLS({
        rows: tlComplete,
        unitCol: 'sector_id',
        timeCol: 'obs_date',
        outcomeCol: 'markov_crisis_proxy',
        eventCols: tlEventCols,
        confounders: ['fsi_baseline'],
        useEntityFE: false,
        useTimeFE: false,
        leadCols: tlLeadCols,
        lagCols: tlLagCols,
      })
    : { ok: false, reason: `Insufficient daily timeline rows (n=${tlComplete.length}; need >= 10).` };

  edges.push({
    ...edge2Spec,
    status: tlFit.ok ? 'estimated_descriptive_its' : 'readiness_gated',
    lineage: 'Proxy / Estimate (Interrupted Time-Series)',
    is_estimated_proxy_outcome: true,
    step1_readiness: tlStep1.report,
    panel_audit: tlAudit,
    estimation: tlFit.ok ? tlFit : null,
    gate_reason: tlFit.ok ? null : tlFit.reason,
    warnings: [
      'Outcome markov_crisis_proxy is a model-estimated proxy (_proxy), not a directly observed institutional rupture.',
      'Single national time series (n_units = 1): interrupted event-study coefficients are descriptive temporal associations and cannot rule out contemporaneous macro confounders.',
      'Composite ratio phi is flagged (do not treat as single cause).',
    ],
  });

  // =========================================================================
  // EDGE 3: Policy Administration & 4W System Dynamics (22 Ministries)
  // =========================================================================
  const rawDiagList = Array.isArray(policyAdminSheets?.diagnostics)
    ? policyAdminSheets.diagnostics
    : (Array.isArray(policyAdminSheets?.ministries)
      ? policyAdminSheets.ministries
      : (Array.isArray(policyAdminStatus?.ministries) ? policyAdminStatus.ministries : []));
  const ministriesByName = new Map();
  for (const m of rawDiagList) {
    const name = String(m.ministry || m.name || m.id || '').trim();
    if (!name || name === 'Cross-Ministry / Unspecified') continue;
    const prev = ministriesByName.get(name);
    const zVal = Number(m.z_score ?? m.zScore ?? 0);
    const val = Number(m.value ?? m.frictionScore ?? m.friction_score ?? m.stressScore ?? m.stress_score);
    if (!prev || (Number.isFinite(zVal) && zVal > prev.zVal)) {
      ministriesByName.set(name, {
        ministry: name,
        zVal: Number.isFinite(zVal) ? zVal : 0,
        score: Number.isFinite(val) ? val : null,
        cluster: m.cluster || m.governanceCluster || m.domain || 'Governance',
      });
    }
  }
  const ministries = [...ministriesByName.values()];
  const currentPeriodYm = generatedAt.slice(0, 7);
  const ministryRowsByKey = new Map();
  if (Array.isArray(panelArchiveSnapshots)) {
    for (const snap of panelArchiveSnapshots) {
      const ym = String(snap?.date || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym) || !Array.isArray(snap?.ministries_22)) continue;
      for (const m of snap.ministries_22) {
        const name = String(m?.ministry || '').trim();
        if (!name || name === 'Cross-Ministry / Unspecified') continue;
        const score = Number.isFinite(Number(m.friction_score ?? m.value)) ? Number(m.friction_score ?? m.value) : null;
        const siCount = Number(m.si_count ?? 0);
        ministryRowsByKey.set(`${name}::${ym}`, {
          sector_id: name,
          obs_date: ym,
          statutory_directive_surge: siCount >= 2 ? 1 : 0,
          first_treat_period: siCount >= 2 ? parsePeriodYYYYMM(ym) : 0,
          policy_friction_score: score,
          governance_cluster_baseline: 'Archived',
          devolution_transfer_ratio: null,
          oag_audit_compliance_share: null,
          survey_n: surveyN,
        });
      }
    }
  }
  for (const m of ministries) {
    ministryRowsByKey.set(`${m.ministry}::${currentPeriodYm}`, {
      sector_id: m.ministry,
      obs_date: currentPeriodYm,
      statutory_directive_surge: m.zVal >= 1.5 ? 1 : 0,
      first_treat_period: m.zVal >= 1.5 ? parsePeriodYYYYMM(currentPeriodYm) : 0,
      policy_friction_score: m.score,
      governance_cluster_baseline: m.cluster,
      devolution_transfer_ratio: null,
      oag_audit_compliance_share: null,
      survey_n: surveyN,
    });
  }
  const ministryRows = [...ministryRowsByKey.values()];

  const edge3Spec = validateCausalRelationship({
    edge_id: 'statutory_surge_to_ministry_friction',
    title: 'Statutory / Directive Surge (R1) → Ministry Policy Friction (22-Ministry Panel)',
    pillar: 'Pillar III · Policy Administration & 4W System Dynamics',
    treatment_col: 'statutory_directive_surge',
    treatment_label: 'Ministry Directive Surge (z >= 1.5)',
    outcome_col: 'policy_friction_score',
    outcome_label: 'Ministry Policy Friction Score [Proxy]',
    estimator: 'staggered_did',
    confounders: ['governance_cluster_baseline'],
    mediators: ['compliance_backlog_delay'],
    colliders_or_gates: ['d1_audit_blind_spot', 'ministry_alert_flag'],
    notes: 'Requires >= 3 longitudinal monthly ministry snapshots to unlock Callaway-Sant\'Anna Staggered DiD and HonestDiD bounds.',
  });

  const step1Min = prepareAndAuditStep1(ministryRows, {
    onset_period: parsePeriodYYYYMM(currentPeriodYm) || 202612,
    min_survey_n: 5,
  });
  const auditMin = auditPanel(step1Min.alignedRows, [edge3Spec]);

  edges.push({
    ...edge3Spec,
    status: 'readiness_gated',
    lineage: 'Proxy / Estimate (Cross-Sectional Snapshot)',
    is_estimated_proxy_outcome: true,
    step1_readiness: step1Min.report,
    panel_audit: auditMin,
    estimation: null,
    gate_reason: `Cross-sectional snapshot only (${auditMin.n_units} ministries × ${auditMin.n_periods} month). Staggered DiD requires >= 3 longitudinal monthly waves to identify parallel trends.`,
    warnings: [
      'Honest readiness gate active: refusing to estimate Staggered DiD on a single cross-sectional period.',
      'D1 blind spots (devolution_transfer_ratio, oag_audit_compliance_share) remain 100% null-preserved.',
    ],
  });

  // =========================================================================
  // EDGE 4: FEWS NET IPC Stress → Provincial Informal Extraction / Fragility (10 Provinces)
  // =========================================================================
  const provinces = Array.isArray(provincialTelemetry?.provinces) ? provincialTelemetry.provinces : [];
  const provPeriod = (provincialTelemetry?.fewsNetReportingDate || generatedAt).slice(0, 7);
  const provRowsByKey = new Map();
  if (Array.isArray(panelArchiveSnapshots)) {
    for (const snap of panelArchiveSnapshots) {
      const ym = String(snap?.date || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym) || !Array.isArray(snap?.provinces_10)) continue;
      for (const p of snap.provinces_10) {
        const pname = String(p?.province || '').trim();
        if (!pname) continue;
        const ipc = Number(p.fews_ipc_phase);
        const highStress = Number.isFinite(ipc) && ipc >= 2.5 ? 1 : 0;
        provRowsByKey.set(`${pname}::${ym}`, {
          sector_id: pname,
          obs_date: ym,
          fews_ipc_high_stress: highStress,
          first_treat_period: highStress ? parsePeriodYYYYMM(ym) : 0,
          iefr_proxy: Number.isFinite(Number(p.iefr)) ? Number(p.iefr) : null,
          mining_activity_count: 0,
          phi_adj: null,
          devolution_transfer_ratio: null,
          oag_audit_compliance_share: null,
          survey_n: surveyN,
        });
      }
    }
  }
  for (const p of provinces) {
    const ipc = Number(p.fewsIpcMean ?? p.fewsIpcMax);
    const highStress = Number.isFinite(ipc) && ipc >= 2.5 ? 1 : 0;
    const pname = p.id || p.name;
    provRowsByKey.set(`${pname}::${provPeriod}`, {
      sector_id: pname,
      obs_date: provPeriod,
      fews_ipc_high_stress: highStress,
      first_treat_period: highStress ? parsePeriodYYYYMM(provPeriod) : 0,
      iefr_proxy: Number.isFinite(Number(p.iefr)) ? Number(p.iefr) : null,
      mining_activity_count: Number(p.miningReportsCount || 0),
      phi_adj: Number.isFinite(Number(p.adjustedPhi)) ? Number(p.adjustedPhi) : null,
      devolution_transfer_ratio: null,
      oag_audit_compliance_share: null,
      survey_n: surveyN,
    });
  }
  const provRows = [...provRowsByKey.values()];

  const edge4Spec = validateCausalRelationship({
    edge_id: 'fews_ipc_to_provincial_iefr',
    title: 'FEWS NET Food-Insecurity Stress (IPC >= 2.5) → Provincial IEFR Fragility (10 Provinces)',
    pillar: 'Pillar II · Spatial Structural Telemetry',
    treatment_col: 'fews_ipc_high_stress',
    treatment_label: 'FEWS NET High Stress Province (IPC >= 2.5)',
    outcome_col: 'iefr_proxy',
    outcome_label: 'Informal Economy Fragility Ratio (IEFR) [Proxy]',
    estimator: 'sdid',
    confounders: ['mining_activity_count'],
    mediators: ['social_mentions_volume'],
    colliders_or_gates: ['provincial_status_band', 'phi_adj'],
    notes: 'Requires >= 4 pre-treatment + >= 2 post-treatment monthly provincial waves to unlock Synthetic DiD and in-time placebo validation.',
  });

  const step1Prov = prepareAndAuditStep1(provRows, {
    onset_period: parsePeriodYYYYMM(provPeriod) || 202612,
    min_survey_n: 5,
  });
  const auditProv = auditPanel(step1Prov.alignedRows, [edge4Spec]);

  // Descriptive cross-sectional contrast (explicitly labeled non-causal)
  const highStressProvs = provRows.filter(r => r.fews_ipc_high_stress === 1 && !isNullish(r.iefr_proxy));
  const lowStressProvs = provRows.filter(r => r.fews_ipc_high_stress === 0 && !isNullish(r.iefr_proxy));
  const meanOf = arr => (arr.length ? arr.reduce((a, b) => a + b.iefr_proxy, 0) / arr.length : null);
  const highMean = meanOf(highStressProvs);
  const lowMean = meanOf(lowStressProvs);

  edges.push({
    ...edge4Spec,
    status: 'readiness_gated',
    lineage: 'Live Multi-Source Empirical (Single Wave)',
    is_estimated_proxy_outcome: true,
    step1_readiness: step1Prov.report,
    panel_audit: auditProv,
    estimation: null,
    descriptive_contrast: {
      note: 'Cross-sectional descriptive contrast only (NOT a causal estimate)',
      treated_n: highStressProvs.length,
      control_n: lowStressProvs.length,
      treated_mean_iefr: roundNum(highMean, 3),
      control_mean_iefr: roundNum(lowMean, 3),
      raw_diff: highMean !== null && lowMean !== null ? roundNum(highMean - lowMean, 3) : null,
    },
    gate_reason: `Single provincial snapshot (${auditProv.n_units} provinces × ${auditProv.n_periods} period). Synthetic DiD + In-Time Placebo require >= 6 longitudinal monthly waves.`,
    warnings: [
      'Composite ratio phi_adj is excluded as a collider/gate and flagged under Step 1 guardrails.',
      'Descriptive IEFR contrast cannot be interpreted causally without longitudinal pre-trends.',
    ],
  });

  // =========================================================================
  // EDGE 5: Devolution Transfers & OAG Compliance → Citizen Praxis Yield (STRICTLY GATED)
  // =========================================================================
  const edge5Rows = provinces.map(p => ({
    sector_id: p.id || p.name,
    obs_date: currentPeriodYm,
    devolution_transfer_ratio: null,
    first_treat_period: 0,
    oag_audit_compliance_share: null,
    yp_yield: surveyGatePassed ? Number(p.yp ?? null) : (Number.isFinite(Number(p.yp)) ? Number(p.yp) : null),
    survey_n: surveyN,
  }));

  const edge5Spec = validateCausalRelationship({
    edge_id: 'devolution_to_praxis_yield',
    title: 'Fiscal Devolution Transfers & OAG Compliance → Citizen Praxis Yield (Yp)',
    pillar: 'Pillar IV · Epistemic Honesty & D1 Blind-Spot Boundary',
    treatment_col: 'devolution_transfer_ratio',
    treatment_label: 'Provincial Devolution Transfer Ratio [D1 Blind Spot]',
    outcome_col: 'yp_yield',
    outcome_label: 'Realized Citizen Praxis Yield (Yp) [Survey n >= 5 Gated]',
    estimator: 'staggered_did',
    confounders: ['oag_audit_compliance_share'],
    mediators: ['civic_mobilization_rate'],
    colliders_or_gates: ['survey_response_gate_n5'],
    notes: 'Demonstrates KUVHURA strict null preservation: withheld until statutory devolution disbursement ledgers, OAG audit compliance shares, and n >= 5 verified survey responses are ingested.',
  });

  const step1Dev = prepareAndAuditStep1(edge5Rows, {
    onset_period: parsePeriodYYYYMM(currentPeriodYm) || 202612,
    min_survey_n: 5,
    survey_gated_cols: ['yp_yield'],
  });
  const auditDev = auditPanel(step1Dev.alignedRows, [edge5Spec]);

  edges.push({
    ...edge5Spec,
    status: 'withheld_blind_spot',
    lineage: 'Reporting Blind Spot (Null Preserved)',
    is_estimated_proxy_outcome: false,
    step1_readiness: step1Dev.report,
    panel_audit: auditDev,
    estimation: null,
    gate_reason: `Withheld by Step 1 epistemic gates: survey n=${surveyN} (< 5 minimum) and D1 blind-spot columns (devolution_transfer_ratio, oag_audit_compliance_share) are 100% absent from official structured feeds.`,
    warnings: [
      `Survey gate active: current n=${surveyN} < 5 minimum required for Realized Praxis (Yp).`,
      'D1 blind spots preserved as null — missing statutory disclosures are never imputed.',
      'Composite ratio yp_yield is flagged (do not treat as single cause).',
    ],
  });

  // =========================================================================
  // 4W SYSTEM DYNAMICS CAUSAL LOOPS SUMMARY (R1 / R2 / D1 / B1)
  // =========================================================================
  const loopCounts = { R1: 0, R2: 0, D1: 0, B1: 0 };
  const activeChains = [];
  const nationalProbs = Array.isArray(policyAdminSheets?.namedProblems?.national?.problems)
    ? policyAdminSheets.namedProblems.national.problems
    : [];
  const ministryProbs = Array.isArray(policyAdminSheets?.namedProblems?.byMinistry)
    ? policyAdminSheets.namedProblems.byMinistry.flatMap(entry =>
      (Array.isArray(entry.problems) ? entry.problems : []).map(p => ({ ...p, _ministry: entry.ministry }))
    )
    : [];
  const problemsList = nationalProbs.length ? nationalProbs : ministryProbs;

  for (const prob of problemsList) {
    const loopRaw = String(
      prob.systemDynamics?.loopCode
      || prob.systemDynamics?.causalLoop
      || prob.systemDynamics?.loop
      || prob.loopCode
      || prob.causalLoop
      || prob.causal_loop
      || prob.loop
      || ''
    ).toUpperCase();
    if (loopRaw.includes('R1')) loopCounts.R1 += 1;
    else if (loopRaw.includes('R2')) loopCounts.R2 += 1;
    else if (loopRaw.includes('D1')) loopCounts.D1 += 1;
    else if (loopRaw.includes('B1')) loopCounts.B1 += 1;
    if (activeChains.length < 8) {
      activeChains.push({
        code: prob.code || prob.id || 'LOOP',
        loop: loopRaw || 'R1',
        title: prob.title || prob.problemName || prob.problem || prob.name || 'System Dynamics Signal',
        ministry: prob._ministry || prob.ministry || prob.who || 'National / Multi-Ministry',
        chain: prob.systemDynamics?.causalChain || prob.causalChain || prob.causal_chain || '',
        severity: prob.severity || 'MONITOR',
      });
    }
  }

  const estimatedCount = edges.filter(e => e.status === 'estimated' || e.status === 'estimated_descriptive_its').length;
  const gatedCount = edges.filter(e => e.status === 'readiness_gated').length;
  const withheldCount = edges.filter(e => e.status === 'withheld_blind_spot').length;

  return {
    available: true,
    updatedAt: generatedAt,
    engine: {
      name: 'KUVHURA Causal Relationships Telemetry Engine',
      referenceModule: 'kuvhura_causal_engine.py',
      runtimeSolver: 'native_js_twfe_event_study_v1',
      supportedEstimators: [...SUPPORTED_ESTIMATORS],
      epistemicGuardrails: {
        surveyGateMinN: 5,
        currentSurveyN: surveyN,
        surveyGatePassed,
        nullImputationAllowed: false,
        d1BlindSpotCols: [...DEFAULT_READINESS_CONFIG.d1_blind_spot_cols],
        compositeRatioGuardrailCols: [...DEFAULT_READINESS_CONFIG.composite_ratio_cols],
      },
    },
    summary: {
      totalRegisteredEdges: edges.length,
      estimatedEdges: estimatedCount,
      readinessGatedEdges: gatedCount,
      withheldBlindSpotEdges: withheldCount,
      epuArchiveMonths: epuMonths.length,
      timelineDays: sortedTl.length,
      provincesTracked: provinces.length,
      ministriesTracked: ministries.length,
      archivedPanelDays: Array.isArray(panelArchiveSnapshots) ? panelArchiveSnapshots.length : 0,
      hansardScore: hansardStatus?.score ?? null,
      treasuryScore: treasuryStatus?.score ?? null,
    },
    systemDynamicsLoops: {
      counts: loopCounts,
      definitions: [
        { id: 'R1', name: 'Statutory / Directive Surge', description: 'Reinforcing statutory & gazette velocity amplifying administrative friction.' },
        { id: 'R2', name: 'Service Delivery Deficit', description: 'Reinforcing public utility, municipal, and infrastructure bottlenecks.' },
        { id: 'D1', name: 'Reporting Delay / Blind Spot', description: 'Null-preserved statutory disclosure, audit, and devolution reporting gaps.' },
        { id: 'B1', name: 'Load / Capacity Constraint', description: 'Balancing fiscal & institutional absorption ceiling.' },
      ],
      activeChains,
    },
    edges,
  };
}
