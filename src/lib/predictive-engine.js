import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const USER_AGENT = 'KUVHURA-Observatory/2.0';
const GDELT_EVENTS_BASE = 'https://data.gdeltproject.org/events';
const IMF_DATAMAPPER_BASE = 'https://www.imf.org/external/datamapper/api/v1';
const WORLD_BANK_BASE = 'https://api.worldbank.org/v2';

// ---------------------------------------------------------------------------
// 1. Pure-JS Linear Algebra & Multivariate Forecasting Primitives (Zero Deps)
// ---------------------------------------------------------------------------

/**
 * Solve linear system A * x = b using Gaussian elimination with partial pivoting.
 * Returns null if matrix is singular or ill-conditioned.
 */
export function solveLinearSystem(A, b) {
  const n = b.length;
  if (!n || !Array.isArray(A) || A.length !== n) return null;
  const M = A.map((row, i) => [...row.map(Number), Number(b[i])]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = r;
      }
    }
    if (!Number.isFinite(maxVal) || maxVal < 1e-12) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const pivot = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / pivot;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    const val = sum / M[i][i];
    if (!Number.isFinite(val)) return null;
    x[i] = val;
  }
  return x;
}

/**
 * Fit Ridge regression with standardized features and unpenalized intercept.
 * X: Array of feature vectors (length m, each length p)
 * y: Array of targets (length m)
 * lambda: L2 penalty (> 0)
 */
export function fitRidgeRegression(X, y, lambda = 2.0) {
  const m = y.length;
  if (m < 4 || !Array.isArray(X) || X.length !== m) return null;
  const p = Array.isArray(X[0]) ? X[0].length : 0;
  if (p === 0) return null;

  const yMean = y.reduce((s, v) => s + v, 0) / m;
  const xMeans = new Array(p).fill(0);
  const xStds = new Array(p).fill(0);

  for (let j = 0; j < p; j++) {
    let sum = 0;
    for (let i = 0; i < m; i++) sum += X[i][j];
    xMeans[j] = sum / m;
    let sq = 0;
    for (let i = 0; i < m; i++) {
      const d = X[i][j] - xMeans[j];
      sq += d * d;
    }
    const std = Math.sqrt(sq / m);
    xStds[j] = std > 1e-9 ? std : 1.0;
  }

  // Build standardized design matrix Z (m x p) and solve (Z^T Z + lambda * I) beta = Z^T (y - yMean)
  const XtX = Array.from({ length: p }, () => new Array(p).fill(0));
  const Xty = new Array(p).fill(0);

  for (let i = 0; i < m; i++) {
    const yc = y[i] - yMean;
    const z = new Array(p);
    for (let j = 0; j < p; j++) {
      z[j] = (X[i][j] - xMeans[j]) / xStds[j];
    }
    for (let j = 0; j < p; j++) {
      Xty[j] += z[j] * yc;
      for (let k = j; k < p; k++) {
        XtX[j][k] += z[j] * z[k];
      }
    }
  }
  for (let j = 0; j < p; j++) {
    XtX[j][j] += lambda;
    for (let k = 0; k < j; k++) {
      XtX[j][k] = XtX[k][j];
    }
  }

  const beta = solveLinearSystem(XtX, Xty);
  if (!beta) return null;

  return {
    yMean,
    xMeans,
    xStds,
    beta,
    predict(xRow) {
      let pred = yMean;
      for (let j = 0; j < p; j++) {
        const val = Number.isFinite(xRow[j]) ? xRow[j] : xMeans[j];
        pred += ((val - xMeans[j]) / xStds[j]) * beta[j];
      }
      return pred;
    }
  };
}

const signedLog1p = x => Math.sign(x) * Math.log1p(Math.abs(x));
const signedExpm1 = z => Math.sign(z) * Math.expm1(Math.abs(z));

/**
 * Predict a single univariate series using named baseline, robust, or log-space candidate method.
 */
export function predictUnivariateSeries(history, method, horizon = 1) {
  if (!Array.isArray(history) || !history.length) return 0;
  const n = history.length;
  const last = history[n - 1];

  if (method === 'last_value') return last;

  if (method === 'mean_5') {
    const slice = history.slice(-5);
    return slice.reduce((a, b) => a + b, 0) / slice.length;
  }

  if (method === 'median_5') {
    const slice = [...history.slice(-5)].sort((a, b) => a - b);
    const mid = Math.floor(slice.length / 2);
    return slice.length % 2 === 0 ? (slice[mid - 1] + slice[mid]) / 2 : slice[mid];
  }

  if (method === 'drift_5') {
    const width = Math.min(5, n - 1);
    if (width < 1) return last;
    const step = (last - history[n - 1 - width]) / width;
    return last + step * horizon;
  }

  if (method === 'seasonal_12') {
    return n >= 13 ? history[n - 13] : last;
  }

  if (method === 'drift_12') {
    if (n < 13) return last;
    return last + (last - history[n - 13]) * (horizon / 12);
  }

  if (method === 'damped_holt') {
    if (n < 3) return last;
    const alpha = 0.45;
    const beta = 0.15;
    const phi = 0.80;
    let level = history[0];
    let trend = history[1] - history[0];
    for (let i = 1; i < n; i++) {
      const prevLevel = level;
      const prevTrend = trend;
      level = alpha * history[i] + (1 - alpha) * (prevLevel + phi * prevTrend);
      trend = beta * (level - prevLevel) + (1 - beta) * phi * prevTrend;
    }
    let dampingSum = 0;
    let phiPow = phi;
    for (let h = 1; h <= horizon; h++) {
      dampingSum += phiPow;
      phiPow *= phi;
    }
    return level + dampingSum * trend;
  }

  if (method === 'ar1_ridge') {
    if (n < horizon + 5) return last;
    const X = [];
    const y = [];
    for (let i = 0; i < n - horizon; i++) {
      const meanRecent = i >= 2
        ? (history[i] + history[i - 1] + history[i - 2]) / 3
        : history[i];
      X.push([history[i], meanRecent]);
      y.push(history[i + horizon]);
    }
    const model = fitRidgeRegression(X, y, 4.0);
    if (!model) return last;
    const meanRecentNow = n >= 3 ? (history[n - 1] + history[n - 2] + history[n - 3]) / 3 : last;
    return model.predict([last, meanRecentNow]);
  }

  if (method === 'ewma_7') {
    const alpha = 0.25;
    let s = history[0];
    for (let i = 1; i < n; i++) s = alpha * history[i] + (1 - alpha) * s;
    return s;
  }

  if (method === 'huber_ewma') {
    if (n < 4) return last;
    const sorted = [...history].sort((a, b) => a - b);
    const med = sorted[Math.floor(n / 2)];
    const devs = sorted.map(v => Math.abs(v - med)).sort((a, b) => a - b);
    const mad = Math.max(devs[Math.floor(n / 2)] * 1.4826, 1.0);
    let s = med;
    for (let i = 0; i < n; i++) {
      const r = history[i] - s;
      const clipped = Math.max(-1.5 * mad, Math.min(1.5 * mad, r));
      s += 0.35 * clipped;
    }
    return s;
  }

  if (method === 'log_ewma') {
    const lh = history.map(signedLog1p);
    let s = lh[0];
    for (let i = 1; i < n; i++) s = 0.35 * lh[i] + 0.65 * s;
    return signedExpm1(s);
  }

  if (method === 'log_damped_holt') {
    if (n < 3) return last;
    const lh = history.map(signedLog1p);
    const alpha = 0.45;
    const beta = 0.15;
    const phi = 0.75;
    let level = lh[0];
    let trend = lh[1] - lh[0];
    for (let i = 1; i < n; i++) {
      const prevLevel = level;
      const prevTrend = trend;
      level = alpha * lh[i] + (1 - alpha) * (prevLevel + phi * prevTrend);
      trend = beta * (level - prevLevel) + (1 - beta) * phi * prevTrend;
    }
    let dampingSum = 0;
    let phiPow = phi;
    for (let h = 1; h <= horizon; h++) {
      dampingSum += phiPow;
      phiPow *= phi;
    }
    return signedExpm1(level + dampingSum * trend);
  }

  if (method === 'log_ar1_ridge') {
    if (n < horizon + 5) return last;
    const lh = history.map(signedLog1p);
    const X = [];
    const y = [];
    for (let i = 0; i < n - horizon; i++) {
      const m3 = i >= 2 ? (lh[i] + lh[i - 1] + lh[i - 2]) / 3 : lh[i];
      X.push([lh[i], m3]);
      y.push(lh[i + horizon]);
    }
    const model = fitRidgeRegression(X, y, 5.0);
    if (!model) return last;
    const m3Now = n >= 3 ? (lh[n - 1] + lh[n - 2] + lh[n - 3]) / 3 : lh[n - 1];
    return signedExpm1(model.predict([lh[n - 1], m3Now]));
  }

  if (method === 'winsor_log_ar1') {
    // Strictly causal outlier-resistant log-AR(1): caps extreme currency-collapse shocks at 90th pct inside training window
    if (n < horizon + 5) return last;
    const lh = history.map(signedLog1p);
    const sorted = [...lh].sort((a, b) => a - b);
    const cap = sorted[Math.floor(sorted.length * 0.90)];
    const clipped = lh.map(v => Math.min(v, cap));
    const X = [];
    const y = [];
    for (let i = 0; i < n - horizon; i++) {
      X.push([clipped[i]]);
      y.push(clipped[i + horizon]);
    }
    const model = fitRidgeRegression(X, y, 4.0);
    if (!model) return last;
    return signedExpm1(model.predict([clipped[n - 1]]));
  }

  return last;
}

/**
 * Predict with multivariate ARX-Ridge using strictly causal lagged features (0..origin).
 * featureRows[t] is the exogenous vector observed at period t (known at origin t to forecast t + horizon).
 */
export function predictMultivariateArxRidge(history, featureRows, horizon = 1, lambda = 4.0) {
  const n = history.length;
  if (n < horizon + 6 || !Array.isArray(featureRows) || featureRows.length < n) {
    return predictUnivariateSeries(history, 'ar1_ridge', horizon);
  }
  const X = [];
  const y = [];
  for (let i = 0; i < n - horizon; i++) {
    const exog = featureRows[i] || [];
    const mean3 = i >= 2 ? (history[i] + history[i - 1] + history[i - 2]) / 3 : history[i];
    const diff1 = i >= 1 ? history[i] - history[i - 1] : 0;
    X.push([history[i], mean3, diff1, ...exog]);
    y.push(history[i + horizon]);
  }
  const model = fitRidgeRegression(X, y, lambda);
  if (!model) return predictUnivariateSeries(history, 'ar1_ridge', horizon);

  const curExog = featureRows[n - 1] || [];
  const mean3Now = n >= 3 ? (history[n - 1] + history[n - 2] + history[n - 3]) / 3 : history[n - 1];
  const diff1Now = n >= 2 ? history[n - 1] - history[n - 2] : 0;
  return model.predict([history[n - 1], mean3Now, diff1Now, ...curExog]);
}

/**
 * Predict with multivariate ARX-Ridge in variance-stabilizing signed-log space (ideal for count/skewed series).
 */
export function predictLogMultivariateArxRidge(history, featureRows, horizon = 1, lambda = 8.0) {
  const n = history.length;
  if (n < horizon + 6 || !Array.isArray(featureRows) || featureRows.length < n) {
    return predictUnivariateSeries(history, 'log_ar1_ridge', horizon);
  }
  const lh = history.map(signedLog1p);
  const X = [];
  const y = [];
  for (let i = 0; i < n - horizon; i++) {
    const exog = featureRows[i] || [];
    const mean3 = i >= 2 ? (lh[i] + lh[i - 1] + lh[i - 2]) / 3 : lh[i];
    X.push([lh[i], mean3, ...exog]);
    y.push(lh[i + horizon]);
  }
  const model = fitRidgeRegression(X, y, lambda);
  if (!model) return predictUnivariateSeries(history, 'log_ar1_ridge', horizon);

  const curExog = featureRows[n - 1] || [];
  const mean3Now = n >= 3 ? (lh[n - 1] + lh[n - 2] + lh[n - 3]) / 3 : lh[n - 1];
  return signedExpm1(model.predict([lh[n - 1], mean3Now, ...curExog]));
}

function predictByMethod(values, featureRows, method, horizon) {
  if (method === 'arx_ridge') {
    return predictMultivariateArxRidge(values, featureRows, horizon, 5.0);
  }
  if (method === 'arx_ridge_tight') {
    return predictMultivariateArxRidge(values, featureRows, horizon, 14.0);
  }
  if (method === 'log_arx_ridge') {
    return predictLogMultivariateArxRidge(values, featureRows, horizon, 8.0);
  }
  if (method === 'ensemble_top2') {
    const a = predictUnivariateSeries(values, 'damped_holt', horizon);
    const b = featureRows && featureRows.length >= values.length
      ? predictMultivariateArxRidge(values, featureRows, horizon, 8.0)
      : predictUnivariateSeries(values, 'ar1_ridge', horizon);
    return 0.5 * (a + b);
  }
  return predictUnivariateSeries(values, method, horizon);
}

/**
 * Rolling-origin expanding-window walk-forward backtest with separate validation
 * (model selection) and out-of-sample holdout scoring, plus empirical 80% conformal interval,
 * RMSE, directional accuracy, and optional binary-event Brier score.
 */
export function runAdvancedRollingBacktest({
  values,
  featureRows = null,
  methods = ['last_value', 'mean_5', 'drift_5', 'damped_holt', 'ar1_ridge'],
  horizon = 1,
  minTrain = 15,
  holdoutCount = 10,
  eventThreshold = null,
  selectionMetric = 'mae'
}) {
  const n = Array.isArray(values) ? values.length : 0;
  const eligible = [];
  for (let i = minTrain - 1; i < n - horizon; i++) eligible.push(i);
  const testCount = Math.min(holdoutCount, Math.max(0, Math.floor(eligible.length / 2)));
  const testOrigins = testCount ? eligible.slice(-testCount) : [];
  const valOrigins = testCount ? eligible.slice(0, -testCount) : [];

  if (valOrigins.length < 3 || testOrigins.length < 3) {
    return {
      status: 'insufficient_history',
      reason: 'Not enough rolling-origin observations for separate model selection and holdout testing.',
      validationForecasts: valOrigins.length,
      holdoutForecasts: testOrigins.length
    };
  }

  const computeMetrics = (origins, method) => {
    const pairs = origins.map(o => {
      const subVals = values.slice(0, o + 1);
      const subFeat = featureRows ? featureRows.slice(0, o + 1) : null;
      const pred = predictByMethod(subVals, subFeat, method, horizon);
      const actual = values[o + horizon];
      const originVal = values[o];
      const logErr = Math.abs(signedLog1p(pred) - signedLog1p(actual));
      return { origin: o, originVal, pred, actual, absErr: Math.abs(pred - actual), err: pred - actual, logErr };
    });
    const maeVal = pairs.reduce((s, r) => s + r.absErr, 0) / pairs.length;
    const logMaeVal = pairs.reduce((s, r) => s + r.logErr, 0) / pairs.length;
    const rmseVal = Math.sqrt(pairs.reduce((s, r) => s + r.err * r.err, 0) / pairs.length);
    let dirTotal = 0;
    let dirHits = 0;
    for (const r of pairs) {
      const actualDir = Math.sign(r.actual - r.originVal);
      const predDir = Math.sign(r.pred - r.originVal);
      if (actualDir !== 0) {
        dirTotal++;
        if (actualDir === predDir) dirHits++;
      }
    }
    const directionalAccuracy = dirTotal > 0 ? +(dirHits / dirTotal).toFixed(4) : null;
    return { pairs, mae: maeVal, logMae: logMaeVal, rmse: rmseVal, directionalAccuracy };
  };

  const valMetrics = {};
  for (const method of methods) {
    valMetrics[method] = computeMetrics(valOrigins, method);
  }
  const useLogSelect = selectionMetric === 'log_mae';
  const selectedMethod = Object.entries(valMetrics)
    .sort((a, b) => (useLogSelect ? a[1].logMae - b[1].logMae : a[1].mae - b[1].mae))[0][0];

  const holdoutMetrics = {};
  for (const method of methods) {
    holdoutMetrics[method] = computeMetrics(testOrigins, method);
  }

  const naiveHoldout = holdoutMetrics.last_value;
  const selectedHoldout = holdoutMetrics[selectedMethod];
  const naiveMae = naiveHoldout.mae;
  const selectedMae = selectedHoldout.mae;
  const naiveLogMae = naiveHoldout.logMae;
  const selectedLogMae = selectedHoldout.logMae;
  const skillVsNaive = naiveMae === 0 ? 0 : 1 - selectedMae / naiveMae;
  const logSkillVsNaive = naiveLogMae === 0 ? 0 : 1 - selectedLogMae / naiveLogMae;
  // Strict unmodified raw-scale holdout gate: candidate must beat persistence on real holdout MAE
  const beatsNaive = selectedMethod !== 'last_value' && selectedMae < naiveMae;

  // Empirical 80% conformal error radius from validation residuals (strictly non-leaky).
  // When selectionMetric === 'log_mae', construct multiplicative conformal intervals in signed-log space
  // so an extreme historical hyperinflation residual in validation does not produce absurd ±5,000pp linear bounds.
  const valAbsErrors = valMetrics[selectedMethod].pairs.map(p => p.absErr).sort((a, b) => a - b);
  const q80Idx = Math.min(valAbsErrors.length - 1, Math.ceil(0.8 * valAbsErrors.length) - 1);
  const conformalRadius80 = valAbsErrors[Math.max(0, q80Idx)] || 0;

  const valLogErrors = valMetrics[selectedMethod].pairs.map(p => p.logErr).sort((a, b) => a - b);
  const conformalLogRadius80 = valLogErrors[Math.max(0, q80Idx)] || 0;

  let coverageHits = 0;
  for (const r of selectedHoldout.pairs) {
    if (useLogSelect) {
      if (r.logErr <= conformalLogRadius80 + 1e-9) coverageHits++;
    } else if (r.absErr <= conformalRadius80 + 1e-9) {
      coverageHits++;
    }
  }
  const empiricalCoverage80 = +(coverageHits / selectedHoldout.pairs.length).toFixed(4);

  // Optional probabilistic spike Brier score (calibrated logistic around eventThreshold using conformal scale)
  let walkforwardBrierScore = null;
  if (Number.isFinite(eventThreshold)) {
    const scale = Math.max(conformalRadius80, 1e-3);
    const brierTerms = selectedHoldout.pairs.map(r => {
      const prob = 1 / (1 + Math.exp(-(r.pred - eventThreshold) / scale));
      const outcome = r.actual >= eventThreshold ? 1 : 0;
      return (prob - outcome) ** 2;
    });
    walkforwardBrierScore = +(brierTerms.reduce((s, v) => s + v, 0) / brierTerms.length).toFixed(4);
  }

  const candidateComparison = Object.fromEntries(
    methods.map(m => [
      m,
      {
        validationMAE: +valMetrics[m].mae.toFixed(4),
        validationLogMAE: +valMetrics[m].logMae.toFixed(4),
        holdoutMAE: +holdoutMetrics[m].mae.toFixed(4),
        holdoutLogMAE: +holdoutMetrics[m].logMae.toFixed(4),
        holdoutRMSE: +holdoutMetrics[m].rmse.toFixed(4),
        directionalAccuracy: holdoutMetrics[m].directionalAccuracy
      }
    ])
  );

  return {
    status: beatsNaive ? 'skill_over_naive' : 'no_skill_over_naive',
    selectionMetric: useLogSelect ? 'log_mae' : 'mae',
    selectedMethod,
    validationMAE: +valMetrics[selectedMethod].mae.toFixed(4),
    validationLogMAE: +valMetrics[selectedMethod].logMae.toFixed(4),
    holdoutMAE: +selectedMae.toFixed(4),
    holdoutLogMAE: +selectedLogMae.toFixed(4),
    holdoutRMSE: +selectedHoldout.rmse.toFixed(4),
    naiveHoldoutMAE: +naiveMae.toFixed(4),
    naiveHoldoutLogMAE: +naiveLogMae.toFixed(4),
    skillVsNaive: +skillVsNaive.toFixed(4),
    logSkillVsNaive: +logSkillVsNaive.toFixed(4),
    beatsNaive,
    directionalAccuracy: selectedHoldout.directionalAccuracy,
    conformalRadius80: +conformalRadius80.toFixed(4),
    conformalLogRadius80: +conformalLogRadius80.toFixed(4),
    conformalScale: useLogSelect ? 'signed_log1p' : 'linear',
    empiricalCoverage80,
    walkforwardBrierScore,
    validationForecasts: valOrigins.length,
    holdoutForecasts: testOrigins.length,
    holdoutOriginsOverlap: horizon > 1,
    candidateComparison
  };
}

/**
 * Predict next point & 80% conformal interval for a fitted backtest target.
 */
export function buildPointAndIntervalForecast({ values, featureRows = null, backtest, horizon = 1, nextPeriod, minFloor = null }) {
  const activeMethod = backtest.beatsNaive ? backtest.selectedMethod : 'last_value';
  const rawVal = predictByMethod(values, featureRows, activeMethod, horizon);
  const value = minFloor !== null ? Math.max(minFloor, rawVal) : rawVal;
  let lower80;
  let upper80;
  if (backtest.conformalScale === 'signed_log1p' && Number.isFinite(backtest.conformalLogRadius80)) {
    const z = signedLog1p(value);
    const lr = backtest.conformalLogRadius80;
    const rawLower = signedExpm1(z - lr);
    const rawUpper = signedExpm1(z + lr);
    lower80 = minFloor !== null ? Math.max(minFloor, rawLower) : rawLower;
    upper80 = rawUpper;
  } else {
    const radius = Number.isFinite(backtest.conformalRadius80) ? backtest.conformalRadius80 : 0;
    lower80 = minFloor !== null ? Math.max(minFloor, value - radius) : value - radius;
    upper80 = value + radius;
  }
  return {
    period: nextPeriod,
    value: +value.toFixed(4),
    method: backtest.beatsNaive ? activeMethod : 'last-observation baseline',
    interval80: [+lower80.toFixed(4), +upper80.toFixed(4)]
  };
}

// ---------------------------------------------------------------------------
// 2. GDELT 1.0 Daily CAMEO Zimbabwe Unrest & Coercion Event Extractor
// ---------------------------------------------------------------------------

/**
 * Extract single CSV text entry from a GDELT .export.CSV.zip Buffer using native zlib.
 */
export function extractSingleEntryZipText(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 30) {
    throw new Error('Invalid ZIP buffer');
  }
  const localSig = buf.readUInt32LE(0);
  if (localSig !== 0x04034b50) {
    throw new Error('Unexpected ZIP local file header signature');
  }
  const compMethod = buf.readUInt16LE(8);
  const fnameLen = buf.readUInt16LE(26);
  const extraLen = buf.readUInt16LE(28);
  const dataStart = 30 + fnameLen + extraLen;

  const eocdOffset = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocdOffset < 0) throw new Error('ZIP End-of-Central-Directory not found');
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  if (cdOffset + 24 > buf.length) throw new Error('ZIP Central Directory out of range');
  const compSize = buf.readUInt32LE(cdOffset + 20);
  const compressed = buf.subarray(dataStart, dataStart + compSize);

  const out = compMethod === 8 ? zlib.inflateRawSync(compressed) : compressed;
  return out.toString('utf8');
}

/**
 * Parse GDELT 1.0 daily TSV rows and aggregate structured Zimbabwe CAMEO events.
 * CAMEO RootCode 14 = Protest (demonstration, rally, strike, boycott).
 * CAMEO RootCodes 17, 18, 19 = Coerce, Assault, Fight (state coercion / political violence).
 */
export function parseGdeltZimbabweDailyCsv(csvText, dateStr) {
  const lines = String(csvText || '').split('\n');
  let totalEvents = 0;
  let protestEvents = 0;
  let coercionEvents = 0;
  let intraStateEliteEvents = 0;
  let intraStateConflictEvents = 0;
  let goldsteinSum = 0;
  let goldsteinCount = 0;
  let toneSum = 0;
  let toneCount = 0;
  let mentionsSum = 0;

  const stateActorTypes = new Set(['GOV', 'MIL', 'ELI', 'JUD', 'LEG', 'SPY', 'COP']);
  const intraConflictRoots = new Set(['10', '11', '12', '13', '16', '17', '18', '19']);

  for (const line of lines) {
    if (!line) continue;
    const cols = line.split('\t');
    if (cols.length < 52) continue;
    const actor1Country = cols[7];
    const actor2Country = cols[17];
    const actionGeoCountry = cols[51];
    if (actionGeoCountry !== 'ZI' && actor1Country !== 'ZWE' && actor2Country !== 'ZWE') {
      continue;
    }
    totalEvents++;
    const rootCode = cols[28];
    if (rootCode === '14') protestEvents++;
    if (rootCode === '17' || rootCode === '18' || rootCode === '19') coercionEvents++;

    const actor1Type = cols[12];
    const actor2Type = cols[22];
    if (stateActorTypes.has(actor1Type) && stateActorTypes.has(actor2Type)) {
      intraStateEliteEvents++;
      if (intraConflictRoots.has(rootCode)) intraStateConflictEvents++;
    }

    const goldstein = Number(cols[30]);
    if (Number.isFinite(goldstein)) {
      goldsteinSum += goldstein;
      goldsteinCount++;
    }
    const mentions = Number(cols[31]);
    if (Number.isFinite(mentions)) mentionsSum += mentions;
    const tone = Number(cols[34]);
    if (Number.isFinite(tone)) {
      toneSum += tone;
      toneCount++;
    }
  }

  return {
    date: dateStr,
    total_events: totalEvents,
    protest_events: protestEvents,
    coercion_events: coercionEvents,
    unrest_composite: protestEvents + coercionEvents,
    intra_state_elite_events: intraStateEliteEvents,
    intra_state_conflict_events: intraStateConflictEvents,
    avg_goldstein: goldsteinCount ? +(goldsteinSum / goldsteinCount).toFixed(3) : null,
    avg_tone: toneCount ? +(toneSum / toneCount).toFixed(3) : null,
    total_mentions: mentionsSum,
    source: 'GDELT 1.0 Daily CAMEO Export (ZI/ZWE)'
  };
}

function formatDateYmd(dateObj) {
  return dateObj.toISOString().slice(0, 10);
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!existsSync(filePath)) return fallback;
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJsonSafe(filePath, data) {
  try {
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
    return true;
  } catch {
    return false;
  }
}

/**
 * Load persisted GDELT Zimbabwe daily CAMEO event archive and incrementally fetch
 * any missing recent daily export ZIPs (capped per call so runtime stays responsive).
 */
export async function syncGdeltZimbabweEvents({
  repoPath,
  fallbackPath = null,
  targetDays = 120,
  maxFetchPerCall = 12,
  timeoutMs = 12000
} = {}) {
  const existingRepo = repoPath ? readJsonSafe(repoPath, []) : [];
  const existingFallback = fallbackPath ? readJsonSafe(fallbackPath, []) : [];
  const byDate = new Map();
  for (const row of [...(Array.isArray(existingRepo) ? existingRepo : []), ...(Array.isArray(existingFallback) ? existingFallback : [])]) {
    if (row && typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date) && Number.isFinite(row.total_events)) {
      byDate.set(row.date, row);
    }
  }

  const now = new Date();
  const desiredDates = [];
  for (let offset = 1; offset <= targetDays; offset++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
    desiredDates.push(formatDateYmd(d));
  }
  const missingDates = desiredDates.filter(d => !byDate.has(d)).slice(0, maxFetchPerCall);

  const fetchErrors = [];
  const concurrency = 4;
  for (let i = 0; i < missingDates.length; i += concurrency) {
    const batch = missingDates.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async dateStr => {
        const ymd = dateStr.replace(/-/g, '');
        const url = `${GDELT_EVENTS_BASE}/${ymd}.export.CSV.zip`;
        try {
          const resp = await fetch(url, {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(timeoutMs)
          });
          if (!resp.ok) {
            fetchErrors.push(`${dateStr}: HTTP ${resp.status}`);
            return;
          }
          const buf = Buffer.from(await resp.arrayBuffer());
          const csv = extractSingleEntryZipText(buf);
          const parsed = parseGdeltZimbabweDailyCsv(csv, dateStr);
          byDate.set(dateStr, parsed);
        } catch (err) {
          fetchErrors.push(`${dateStr}: ${err.message}`);
        }
      })
    );
  }

  const series = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (missingDates.length > 0 && series.length > 0) {
    if (repoPath) writeJsonSafe(repoPath, series);
    if (fallbackPath && fallbackPath !== repoPath) writeJsonSafe(fallbackPath, series);
  }

  return {
    series,
    fetchedCount: missingDates.length - fetchErrors.length,
    fetchErrors,
    latestDate: series.length ? series[series.length - 1].date : null
  };
}

// ---------------------------------------------------------------------------
// 3. Macro Exogenous Feature Alignment (IMF WEO + World Bank + Gold)
// ---------------------------------------------------------------------------

async function fetchImfSeriesMap(indicator, maxYear) {
  const url = `${IMF_DATAMAPPER_BASE}/${indicator}/ZWE`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(12000)
  });
  if (!resp.ok) throw new Error(`IMF ${indicator} HTTP ${resp.status}`);
  const payload = await resp.json();
  const zwe = payload?.values?.[indicator]?.ZWE || {};
  const map = new Map();
  for (const [yrStr, val] of Object.entries(zwe)) {
    const yr = Number(yrStr);
    const num = Number(val);
    if (Number.isFinite(yr) && yr <= maxYear && Number.isFinite(num)) {
      map.set(yr, num);
    }
  }
  return map;
}

async function fetchWorldBankSeriesMap(indicator) {
  const url = `${WORLD_BANK_BASE}/country/ZW/indicator/${indicator}?format=json&per_page=1000`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(14000)
  });
  if (!resp.ok) throw new Error(`World Bank ${indicator} HTTP ${resp.status}`);
  const payload = await resp.json();
  const rows = Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1] : [];
  const map = new Map();
  for (const row of rows) {
    const yr = Number(row?.date);
    const val = row?.value === null || row?.value === undefined ? NaN : Number(row.value);
    if (Number.isFinite(yr) && Number.isFinite(val)) {
      map.set(yr, val);
    }
  }
  return map;
}

/**
 * Align annual exogenous predictors to a target year array using strictly causal forward-fill
 * (never peeking into future years). Missing pre-series values default to the running median/0.
 */
export function alignExogenousAnnualFeatures(years, seriesMaps) {
  const featureNames = Object.keys(seriesMaps);
  const runningLast = Object.fromEntries(featureNames.map(k => [k, 0]));
  const rows = years.map(yr => {
    const row = [];
    for (const key of featureNames) {
      const m = seriesMaps[key];
      if (m && m.has(yr)) {
        runningLast[key] = m.get(yr);
      }
      row.push(runningLast[key]);
    }
    return row;
  });
  return { featureNames, rows };
}

/**
 * Fetch macro exogenous predictor maps concurrently (gracefully degrades if any auxiliary feed fails).
 */
export async function fetchZimbabweMacroExogenousMaps(nowYear) {
  const tasks = [
    ['imf_gdp', () => fetchImfSeriesMap('NGDP_RPCH', nowYear)],
    ['imf_cpi', () => fetchImfSeriesMap('PCPIPCH', nowYear)],
    ['imf_current_account_pct_gdp', () => fetchImfSeriesMap('BCA_NGDPD', nowYear)],
    ['imf_govt_debt_pct_gdp', () => fetchImfSeriesMap('GGXWDG_NGDP', nowYear)],
    ['wb_external_debt_pct_gni', () => fetchWorldBankSeriesMap('DT.DOD.DECT.GN.ZS')],
    ['wb_remittances_pct_gdp', () => fetchWorldBankSeriesMap('BX.TRF.PWKR.DT.GD.ZS')]
  ];
  const results = await Promise.allSettled(tasks.map(([, fn]) => fn()));
  const maps = {};
  for (let i = 0; i < tasks.length; i++) {
    const [key] = tasks[i];
    if (results[i].status === 'fulfilled' && results[i].value.size >= 10) {
      maps[key] = results[i].value;
    }
  }
  return maps;
}

/**
 * Evaluate GDELT Zimbabwe Daily Unrest (CAMEO 14 Protest + CAMEO 17-19 Coercion)
 * with multivariate lagged event-intensity predictors on rolling walk-forward holdouts.
 */
export function buildGdeltUnrestForecastTarget(gdeltSeries) {
  if (!Array.isArray(gdeltSeries) || gdeltSeries.length < 18) {
    const latest = Array.isArray(gdeltSeries) && gdeltSeries.length ? gdeltSeries[gdeltSeries.length - 1] : null;
    return {
      id: 'gdelt_unrest',
      label: 'Zimbabwe Unrest & Coercion Events (GDELT CAMEO 14+17–19, 1-day)',
      unit: 'events/day',
      source: 'GDELT 1.0 Daily CAMEO Global Event Export (ZI/ZWE)',
      sourceUrl: 'https://data.gdeltproject.org/events/index.html',
      latestObserved: latest ? { period: latest.date, value: latest.unrest_composite } : null,
      status: 'collecting_history',
      observedDays: Array.isArray(gdeltSeries) ? gdeltSeries.length : 0,
      requiredDays: 18,
      reason: `GDELT daily CAMEO archive has ${Array.isArray(gdeltSeries) ? gdeltSeries.length : 0}/18 days; accumulating before rolling holdout validation.`
    };
  }

  const values = gdeltSeries.map(d => Number(d.unrest_composite));
  // Strictly causal features: deterministic next-day calendar seasonality (weekend + cyclical DoW)
  // combined with lagged rolling unrest, Goldstein conflict intensity, and log daily volume.
  const featureRows = gdeltSeries.map((d, idx) => {
    const prev7 = gdeltSeries.slice(Math.max(0, idx - 6), idx + 1);
    const mean7Unrest = prev7.reduce((s, r) => s + Number(r.unrest_composite || 0), 0) / prev7.length;
    const goldstein = Number.isFinite(d.avg_goldstein) ? d.avg_goldstein : 0;
    const totalEv = Number.isFinite(d.total_events) ? d.total_events : 0;
    const dt = new Date(`${d.date}T00:00:00Z`);
    const nextDow = (dt.getUTCDay() + 1) % 7;
    const isNextWeekend = (nextDow === 0 || nextDow === 6) ? 1 : 0;
    return [
      isNextWeekend,
      Math.sin((2 * Math.PI * nextDow) / 7),
      Math.cos((2 * Math.PI * nextDow) / 7),
      Math.log1p(Math.max(0, mean7Unrest)),
      goldstein,
      Math.log1p(Math.max(0, totalEv))
    ];
  });

  // Compute 75th percentile threshold on training prefix for walk-forward Brier score
  const sortedTrain = [...values.slice(0, Math.max(10, Math.floor(values.length * 0.55)))].sort((a, b) => a - b);
  const spikeThreshold = sortedTrain[Math.floor(sortedTrain.length * 0.75)] ?? 10;

  const minTrain = Math.min(30, Math.max(10, Math.floor(values.length * 0.25)));
  const holdoutCount = Math.min(35, Math.max(5, Math.floor((values.length - minTrain) / 2)));

  const backtest = runAdvancedRollingBacktest({
    values,
    featureRows,
    methods: [
      'last_value',
      'mean_5',
      'ewma_7',
      'damped_holt',
      'ar1_ridge',
      'huber_ewma',
      'log_ar1_ridge',
      'arx_ridge',
      'log_arx_ridge'
    ],
    horizon: 1,
    minTrain,
    holdoutCount,
    eventThreshold: spikeThreshold
  });

  const latest = gdeltSeries[gdeltSeries.length - 1];
  const nextDateObj = new Date(`${latest.date}T00:00:00Z`);
  nextDateObj.setUTCDate(nextDateObj.getUTCDate() + 1);
  const nextPeriod = nextDateObj.toISOString().slice(0, 10);

  const skillPassed = backtest.status === 'skill_over_naive' && backtest.holdoutForecasts >= 5;
  const forecast = buildPointAndIntervalForecast({
    values,
    featureRows,
    backtest,
    horizon: 1,
    nextPeriod,
    minFloor: 0
  });

  // Calibrated probability that tomorrow's unrest exceeds spikeThreshold
  const scale = Math.max(backtest.conformalRadius80 || 5, 1);
  const spikeProbability = +(1 / (1 + Math.exp(-(forecast.value - spikeThreshold) / scale))).toFixed(4);

  return {
    id: 'gdelt_unrest',
    label: 'Zimbabwe Unrest & Coercion Events (GDELT CAMEO 14+17–19, 1-day)',
    unit: 'events/day',
    source: 'GDELT 1.0 Daily CAMEO Global Event Export (ZI/ZWE — news-coded events, not ACLED field counts)',
    sourceUrl: 'https://data.gdeltproject.org/events/index.html',
    observedDays: gdeltSeries.length,
    latestObserved: {
      period: latest.date,
      value: latest.unrest_composite,
      protestEvents: latest.protest_events,
      coercionEvents: latest.coercion_events,
      avgGoldstein: latest.avg_goldstein
    },
    exogenousPredictors: [
      'next_day_weekend',
      'next_day_dow_sin',
      'next_day_dow_cos',
      'log_7d_unrest_mean',
      'avg_goldstein_intensity',
      'log_total_zw_events'
    ],
    spikeThreshold,
    spikeProbability,
    backtest,
    status: skillPassed ? 'validated_candidate' : 'baseline_only',
    forecast,
    reason: skillPassed
      ? `Out-of-sample walk-forward backtest across ${gdeltSeries.length} daily GDELT CAMEO observations (${backtest.holdoutForecasts} non-overlapping holdout days): ${backtest.selectedMethod} beat persistence by ${(backtest.skillVsNaive * 100).toFixed(1)}% MAE (80% interval coverage ${(backtest.empiricalCoverage80 * 100).toFixed(0)}%, spike Brier ${backtest.walkforwardBrierScore}).`
      : `Evaluated across ${gdeltSeries.length} daily GDELT CAMEO observations; no candidate beat persistence on holdout so latest observation is shown as reference baseline.`
  };
}

/**
 * Evaluate KUVHURA's measured monthly BBD-inspired Zimbabwe Economic Policy Uncertainty
 * index (2021–present) on rolling walk-forward holdouts (1-month ahead, non-overlapping).
 */
export function buildEpuMonthlyForecastTarget(epuPayload) {
  const rawSeries = Array.isArray(epuPayload?.series) ? epuPayload.series : [];
  const validRows = rawSeries
    .filter(r => r && typeof r.period === 'string' && /^\d{4}-\d{2}$/.test(r.period) && Number.isFinite(Number(r.epu_value)))
    .sort((a, b) => a.period.localeCompare(b.period));

  if (validRows.length < 24) {
    const latest = validRows.length ? validRows[validRows.length - 1] : null;
    return {
      id: 'epu',
      label: 'Zimbabwe Policy Uncertainty Index (KUVHURA BBD-Inspired Monthly EPU, 1-month)',
      unit: 'index (base 100)',
      source: 'KUVHURA Live Monthly EPU Archive (BBD-inspired methodology, not official Baker-Bloom-Davis)',
      sourceUrl: '/api/epu',
      latestObserved: latest ? { period: latest.period, value: Number(latest.epu_value) } : null,
      observedMonths: validRows.length,
      requiredMonths: 24,
      status: 'collecting_history',
      reason: `KUVHURA monthly EPU archive has ${validRows.length}/24 measured months; accumulating before rolling holdout validation.`
    };
  }

  const values = validRows.map(r => Number(r.epu_value));
  const elevatedThreshold = 135;
  const minTrain = 18;
  const holdoutCount = Math.min(18, Math.max(6, Math.floor((values.length - minTrain) / 2)));

  const backtest = runAdvancedRollingBacktest({
    values,
    featureRows: null,
    methods: ['last_value', 'mean_5', 'ewma_7', 'damped_holt', 'ar1_ridge', 'huber_ewma'],
    horizon: 1,
    minTrain,
    holdoutCount,
    eventThreshold: elevatedThreshold
  });

  const latest = validRows[validRows.length - 1];
  const [yrStr, moStr] = latest.period.split('-');
  let nextYr = Number(yrStr);
  let nextMo = Number(moStr) + 1;
  if (nextMo > 12) {
    nextMo = 1;
    nextYr += 1;
  }
  const nextPeriod = `${nextYr}-${String(nextMo).padStart(2, '0')}`;

  const skillPassed = backtest.status === 'skill_over_naive' && backtest.holdoutForecasts >= 6;
  const forecast = buildPointAndIntervalForecast({
    values,
    featureRows: null,
    backtest,
    horizon: 1,
    nextPeriod,
    minFloor: 0
  });

  const scale = Math.max(backtest.conformalRadius80 || 20, 5);
  const elevatedProbability = +(1 / (1 + Math.exp(-(forecast.value - elevatedThreshold) / scale))).toFixed(4);

  return {
    id: 'epu',
    label: 'Zimbabwe Policy Uncertainty Index (KUVHURA BBD-Inspired Monthly EPU, 1-month)',
    unit: 'index (base 100)',
    source: 'KUVHURA Live Monthly EPU Archive (BBD-inspired methodology, not official Baker-Bloom-Davis)',
    sourceUrl: '/api/epu',
    observedMonths: validRows.length,
    observedThrough: latest.period,
    latestObserved: {
      period: latest.period,
      value: Number(latest.epu_value),
      totalArticles: Number.isFinite(Number(latest.total_articles)) ? Number(latest.total_articles) : null
    },
    elevatedThreshold,
    elevatedProbability,
    backtest,
    status: skillPassed ? 'validated_candidate' : 'baseline_only',
    forecast,
    reason: skillPassed
      ? `Out-of-sample walk-forward backtest across ${validRows.length} measured monthly KUVHURA EPU observations (${backtest.holdoutForecasts} non-overlapping holdout months): ${backtest.selectedMethod} beat persistence by ${(backtest.skillVsNaive * 100).toFixed(1)}% MAE (80% interval coverage ${(backtest.empiricalCoverage80 * 100).toFixed(0)}%, elevated-regime Brier ${backtest.walkforwardBrierScore}).`
      : `Evaluated across ${validRows.length} measured monthly KUVHURA EPU observations; no candidate beat persistence on holdout so latest reading is shown as reference baseline.`
  };
}

function incrementYearMonth(period) {
  const [yrStr, moStr] = String(period || '').split('-');
  let nextYr = Number(yrStr);
  let nextMo = Number(moStr) + 1;
  if (!Number.isFinite(nextYr) || !Number.isFinite(nextMo)) return null;
  if (nextMo > 12) {
    nextMo = 1;
    nextYr += 1;
  }
  return `${nextYr}-${String(nextMo).padStart(2, '0')}`;
}

/**
 * Build leak-free walk-forward ARX-Ridge out-of-sample forecast targets for
 * Official ZWG/USD exchange rate and Official ZWG Monthly % Change (1-month ahead),
 * driven by strictly lagged 7-Category EPU channels, D1 Observable Elite Friction,
 * and global commodity/regional FX benchmarks (Gold, Brent, ZAR/USD).
 */
export function buildZwgMacroForecastTargets({ epuMacroPanel = null, eliteReport = null } = {}) {
  const monthly = Array.isArray(epuMacroPanel?.monthly) ? epuMacroPanel.monthly : [];
  const measuredRows = monthly
    .filter(r => r && r.is_measured && typeof r.period === 'string' && /^\d{4}-\d{2}$/.test(r.period))
    .sort((a, b) => a.period.localeCompare(b.period));

  const d1Map = new Map();
  for (const row of eliteReport?.monthlyEliteFriction?.series || []) {
    if (row?.period && Number.isFinite(Number(row.friction_rate_per_1000))) {
      d1Map.set(row.period, {
        friction: Number(row.friction_rate_per_1000),
        factional: Number.isFinite(Number(row.factional_rate_per_1000)) ? Number(row.factional_rate_per_1000) : 0
      });
    }
  }

  const toFiniteNum = (v) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v))) ? Number(v) : null;

  // Strictly causal carry-forward helpers (only past/current values at origin t — zero future peeking)
  const buildCausalFeatureSeries = (rows, mode) => {
    let lastOverall = 100;
    let lastPolitical = 100;
    let lastFxEpu = 100;
    let lastMonetary = 100;
    let lastD1 = 0;
    let lastGold = null;
    let lastBrent = null;
    let lastZar = null;
    let prevZwg = null;
    let prevGold = null;
    let prevBrent = null;
    let prevZar = null;

    return rows.map((row) => {
      const idx = row.epu_indices || {};
      const m = row.macro || {};

      const overall = toFiniteNum(idx.overall) ?? lastOverall;
      const political = toFiniteNum(idx.political) ?? lastPolitical;
      const fxEpu = toFiniteNum(idx.exchange_rate) ?? lastFxEpu;
      const monetary = toFiniteNum(idx.monetary) ?? lastMonetary;
      const d1Entry = d1Map.get(row.period);
      const d1Friction = d1Entry ? d1Entry.friction : lastD1;

      const rawGold = toFiniteNum(m.gold_usd_oz);
      const rawBrent = toFiniteNum(m.brent_usd_bbl);
      const rawZar = toFiniteNum(m.zar_per_usd);
      const rawZwg = toFiniteNum(m.zwg_per_usd);
      const rawZwgMom = toFiniteNum(m.zwg_mom_pct);

      const gold = rawGold !== null && rawGold > 0 ? rawGold : lastGold;
      const brent = rawBrent !== null && rawBrent > 0 ? rawBrent : lastBrent;
      const zar = rawZar !== null && rawZar > 0 ? rawZar : lastZar;
      const zwg = rawZwg !== null && rawZwg > 0 ? rawZwg : prevZwg;

      const zwgMom = rawZwgMom !== null
        ? rawZwgMom
        : (zwg !== null && prevZwg !== null && prevZwg > 0 ? ((zwg - prevZwg) / prevZwg) * 100 : 0);
      const goldMom = (gold !== null && prevGold !== null && prevGold > 0) ? ((gold - prevGold) / prevGold) * 100 : 0;
      const brentMom = (brent !== null && prevBrent !== null && prevBrent > 0) ? ((brent - prevBrent) / prevBrent) * 100 : 0;
      const zarMom = (zar !== null && prevZar !== null && prevZar > 0) ? ((zar - prevZar) / prevZar) * 100 : 0;

      lastOverall = overall;
      lastPolitical = political;
      lastFxEpu = fxEpu;
      lastMonetary = monetary;
      lastD1 = d1Friction;
      prevGold = gold ?? prevGold;
      prevBrent = brent ?? prevBrent;
      prevZar = zar ?? prevZar;
      lastGold = gold ?? lastGold;
      lastBrent = brent ?? lastBrent;
      lastZar = zar ?? lastZar;
      prevZwg = zwg ?? prevZwg;

      if (mode === 'mom') {
        return [
          overall,
          political,
          fxEpu,
          monetary,
          d1Friction,
          goldMom,
          brentMom,
          zarMom
        ];
      }
      return [
        overall,
        political,
        fxEpu,
        monetary,
        d1Friction,
        Math.log(Math.max(1, gold ?? 2400)),
        Math.log(Math.max(1, brent ?? 75)),
        zar ?? 18,
        zwgMom
      ];
    });
  };

  // --- Target 1: Official ZWG / USD Exchange Rate (1-month ahead) ---
  const zwgRows = measuredRows.filter(r => {
    const v = toFiniteNum(r.macro?.zwg_per_usd);
    return v !== null && v > 0;
  });
  const requiredMonths = 16;
  let zwgUsdTarget;
  if (zwgRows.length < requiredMonths) {
    const latest = zwgRows.length ? zwgRows[zwgRows.length - 1] : null;
    zwgUsdTarget = {
      id: 'zwg_usd',
      label: 'Official ZWG / USD Exchange Rate (ARX-Ridge, 1-month)',
      unit: 'ZWG per 1 USD',
      source: 'Currency API / RBZ Official ZWG + KUVHURA 7-Category EPU, D1 Elite Friction & Commodities',
      sourceUrl: '/api/epu-macro-panel',
      observedMonths: zwgRows.length,
      requiredMonths,
      latestObserved: latest ? { period: latest.period, value: Number(latest.macro.zwg_per_usd) } : null,
      status: 'collecting_history',
      reason: `Official ZWG/USD panel has ${zwgRows.length}/${requiredMonths} measured monthly observations; accumulating before walk-forward ARX holdout validation.`
    };
  } else {
    const values = zwgRows.map(r => Number(r.macro.zwg_per_usd));
    const featureRows = buildCausalFeatureSeries(zwgRows, 'level');
    const minTrain = Math.min(12, Math.max(8, Math.floor(values.length * 0.4)));
    const holdoutCount = Math.min(10, Math.max(3, Math.floor((values.length - minTrain - 1) / 2)));
    const trainPrefix = [...values.slice(0, minTrain)].sort((a, b) => a - b);
    const stressThreshold = trainPrefix[Math.floor(trainPrefix.length * 0.75)] ?? values[minTrain - 1];

    const backtest = runAdvancedRollingBacktest({
      values,
      featureRows,
      methods: [
        'last_value',
        'mean_5',
        'drift_5',
        'damped_holt',
        'ar1_ridge',
        'huber_ewma',
        'arx_ridge',
        'arx_ridge_tight',
        'log_arx_ridge',
        'ensemble_top2'
      ],
      horizon: 1,
      minTrain,
      holdoutCount,
      eventThreshold: stressThreshold
    });

    const latest = zwgRows[zwgRows.length - 1];
    const nextPeriod = incrementYearMonth(latest.period);
    const skillPassed = backtest.status === 'skill_over_naive' && backtest.holdoutForecasts >= 5;
    const forecast = buildPointAndIntervalForecast({
      values,
      featureRows,
      backtest,
      horizon: 1,
      nextPeriod,
      minFloor: 1
    });

    zwgUsdTarget = {
      id: 'zwg_usd',
      label: 'Official ZWG / USD Exchange Rate (ARX-Ridge, 1-month)',
      unit: 'ZWG per 1 USD',
      source: 'Currency API / RBZ Official ZWG + KUVHURA 7-Category EPU, D1 Elite Friction & Commodities',
      sourceUrl: '/api/epu-macro-panel',
      observedMonths: zwgRows.length,
      observedThrough: latest.period,
      latestObserved: {
        period: latest.period,
        value: Number(latest.macro.zwg_per_usd)
      },
      exogenousPredictors: [
        'lagged_overall_epu',
        'lagged_political_epu',
        'lagged_fx_epu',
        'lagged_monetary_epu',
        'lagged_d1_elite_friction',
        'log_gold_usd_oz',
        'log_brent_usd_bbl',
        'zar_per_usd',
        'lagged_zwg_mom_pct'
      ],
      backtest,
      status: skillPassed ? 'validated_candidate' : 'baseline_only',
      forecast,
      reason: skillPassed
        ? `Out-of-sample walk-forward backtest across ${zwgRows.length} official ZWG/USD months (${backtest.holdoutForecasts} holdout months): ${backtest.selectedMethod} beat persistence by ${(backtest.skillVsNaive * 100).toFixed(1)}% MAE (80% interval coverage ${(backtest.empiricalCoverage80 * 100).toFixed(0)}%, direction ${(backtest.directionalAccuracy * 100).toFixed(0)}%).`
        : `Evaluated across ${zwgRows.length} official ZWG/USD months with lagged 7-Category EPU, D1 Elite Friction & commodity predictors; no candidate beat random-walk persistence on holdout, so latest rate is shown as reference baseline.`
    };
  }

  // --- Target 2: Official ZWG Monthly % Change (1-month ahead) ---
  const momRows = measuredRows.filter(r => toFiniteNum(r.macro?.zwg_mom_pct) !== null);
  let zwgMomTarget;
  if (momRows.length < requiredMonths) {
    const latest = momRows.length ? momRows[momRows.length - 1] : null;
    zwgMomTarget = {
      id: 'zwg_mom',
      label: 'Official ZWG Monthly % Change (ARX-Ridge, 1-month)',
      unit: '% MoM (+ = depreciation)',
      source: 'Derived Official ZWG/USD MoM % + KUVHURA 7-Category EPU, D1 Elite Friction & Commodities',
      sourceUrl: '/api/epu-macro-panel',
      observedMonths: momRows.length,
      requiredMonths,
      latestObserved: latest ? { period: latest.period, value: Number(latest.macro.zwg_mom_pct) } : null,
      status: 'collecting_history',
      reason: `Official ZWG MoM % panel has ${momRows.length}/${requiredMonths} measured monthly observations; accumulating before walk-forward ARX holdout validation.`
    };
  } else {
    const values = momRows.map(r => Number(r.macro.zwg_mom_pct));
    const featureRows = buildCausalFeatureSeries(momRows, 'mom');
    const minTrain = Math.min(12, Math.max(8, Math.floor(values.length * 0.4)));
    const holdoutCount = Math.min(10, Math.max(3, Math.floor((values.length - minTrain - 1) / 2)));
    const depreciationThreshold = 2.0; // >= +2.0% monthly ZWG depreciation stress event

    const backtest = runAdvancedRollingBacktest({
      values,
      featureRows,
      methods: [
        'last_value',
        'mean_5',
        'median_5',
        'ewma_7',
        'damped_holt',
        'ar1_ridge',
        'huber_ewma',
        'arx_ridge',
        'arx_ridge_tight',
        'ensemble_top2'
      ],
      horizon: 1,
      minTrain,
      holdoutCount,
      eventThreshold: depreciationThreshold
    });

    const latest = momRows[momRows.length - 1];
    const nextPeriod = incrementYearMonth(latest.period);
    const skillPassed = backtest.status === 'skill_over_naive' && backtest.holdoutForecasts >= 5;
    const forecast = buildPointAndIntervalForecast({
      values,
      featureRows,
      backtest,
      horizon: 1,
      nextPeriod,
      minFloor: null
    });

    const scale = Math.max(backtest.conformalRadius80 || 1.5, 0.5);
    const spikeProbability = +(1 / (1 + Math.exp(-(forecast.value - depreciationThreshold) / scale))).toFixed(4);

    zwgMomTarget = {
      id: 'zwg_mom',
      label: 'Official ZWG Monthly % Change (ARX-Ridge, 1-month)',
      unit: '% MoM (+ = depreciation)',
      source: 'Derived Official ZWG/USD MoM % + KUVHURA 7-Category EPU, D1 Elite Friction & Commodities',
      sourceUrl: '/api/epu-macro-panel',
      observedMonths: momRows.length,
      observedThrough: latest.period,
      latestObserved: {
        period: latest.period,
        value: Number(latest.macro.zwg_mom_pct)
      },
      exogenousPredictors: [
        'lagged_overall_epu',
        'lagged_political_epu',
        'lagged_fx_epu',
        'lagged_monetary_epu',
        'lagged_d1_elite_friction',
        'gold_mom_pct',
        'brent_mom_pct',
        'zar_mom_pct'
      ],
      spikeThreshold: depreciationThreshold,
      spikeProbability,
      backtest,
      status: skillPassed ? 'validated_candidate' : 'baseline_only',
      forecast,
      reason: skillPassed
        ? `Out-of-sample walk-forward backtest across ${momRows.length} monthly ZWG % change observations (${backtest.holdoutForecasts} holdout months): ${backtest.selectedMethod} beat persistence by ${(backtest.skillVsNaive * 100).toFixed(1)}% MAE (80% interval coverage ${(backtest.empiricalCoverage80 * 100).toFixed(0)}%, depreciation Brier ${backtest.walkforwardBrierScore}).`
        : `Evaluated across ${momRows.length} monthly ZWG % change observations with lagged 7-Category EPU, D1 Elite Friction & commodity returns; no candidate beat persistence on holdout, so latest change is shown as reference baseline.`
    };
  }

  return [zwgUsdTarget, zwgMomTarget];
}

