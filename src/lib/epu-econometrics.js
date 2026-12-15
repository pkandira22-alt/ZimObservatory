/**
 * Exact Bivariate OLS & 0-to-3 Month Lead-Lag Econometric Engine.
 *
 * Implements standard OLS regression Y_{t+h} = alpha + beta * X_t + e_{t+h}
 * with exact Student-t two-tailed p-values (Lanczos log-gamma + Lentz
 * regularized incomplete beta continued fraction) and explicit small-sample
 * (n < 30) statistical-power disclosures.
 */

function round(val, digits = 4) {
  if (!Number.isFinite(val)) return null;
  const f = 10 ** digits;
  return Math.round(val * f) / f;
}

// Lanczos approximation for ln(Gamma(z)), accurate to ~1e-12 for z > 0
function logGamma(z) {
  const g = 7;
  const p = [
    0.99999999999980993,
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm = z - 1;
  let x = p[0];
  for (let i = 1; i < p.length; i++) {
    x += p[i] / (zm + i);
  }
  const t = zm + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

// Lentz continued fraction for regularized incomplete beta I_x(a, b)
function betacf(a, b, x) {
  const MAXIT = 200;
  const EPS = 3e-12;
  const FPMIN = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function regularizedIncompleteBeta(a, b, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

export function studentTTwoTailedPValue(tStat, df) {
  if (!Number.isFinite(tStat) || !Number.isFinite(df) || df <= 0) return null;
  if (tStat === 0) return 1;
  const x = df / (df + tStat * tStat);
  const p = regularizedIncompleteBeta(df / 2, 0.5, x);
  return Math.max(0, Math.min(1, p));
}

export function runBivariateOls(xs, ys) {
  const pairs = [];
  const len = Math.min(Array.isArray(xs) ? xs.length : 0, Array.isArray(ys) ? ys.length : 0);
  for (let i = 0; i < len; i++) {
    const x = Number(xs[i]);
    const y = Number(ys[i]);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      pairs.push([x, y]);
    }
  }
  const n = pairs.length;
  if (n < 4) {
    return {
      n,
      df: Math.max(0, n - 2),
      alpha: null,
      beta: null,
      betaPer10: null,
      stdError: null,
      tStat: null,
      pValue: null,
      rSquared: null,
      pearsonR: null,
      residualStdError: null,
      smallSampleWarning: true
    };
  }

  const meanX = pairs.reduce((s, p) => s + p[0], 0) / n;
  const meanY = pairs.reduce((s, p) => s + p[1], 0) / n;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const [x, y] of pairs) {
    const dx = x - meanX;
    const dy = y - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }

  if (sxx <= 1e-12 || syy <= 1e-12) {
    return {
      n,
      df: n - 2,
      alpha: round(meanY, 4),
      beta: 0,
      betaPer10: 0,
      stdError: null,
      tStat: null,
      pValue: null,
      rSquared: 0,
      pearsonR: 0,
      residualStdError: 0,
      smallSampleWarning: n < 30
    };
  }

  const beta = sxy / sxx;
  const alpha = meanY - beta * meanX;
  const pearsonR = sxy / Math.sqrt(sxx * syy);
  const rSquared = pearsonR * pearsonR;
  const stdX = Math.sqrt(sxx / (n - 1));
  const stdY = Math.sqrt(syy / (n - 1));
  const betaPerSd = beta * stdX;

  let rss = 0;
  for (const [x, y] of pairs) {
    const resid = y - (alpha + beta * x);
    rss += resid * resid;
  }
  const df = n - 2;
  const residualVar = rss / df;
  const residualStdError = Math.sqrt(Math.max(0, residualVar));
  const stdError = Math.sqrt(Math.max(0, residualVar / sxx));
  const tStat = stdError > 1e-12 ? beta / stdError : (beta === 0 ? 0 : Math.sign(beta) * 999);
  const pValue = studentTTwoTailedPValue(tStat, df);

  return {
    n,
    df,
    alpha: round(alpha, 4),
    beta: round(beta, 5),
    betaPer10: round(beta * 10, 4),
    betaPerSd: round(betaPerSd, 4),
    betaStd: round(pearsonR, 4),
    stdX: round(stdX, 4),
    stdY: round(stdY, 4),
    stdError: round(stdError, 5),
    stdErrorPer10: round(stdError * 10, 4),
    stdErrorPerSd: round(stdError * stdX, 4),
    tStat: round(tStat, 3),
    pValue: round(pValue, 4),
    rSquared: round(rSquared, 4),
    pearsonR: round(pearsonR, 3),
    residualStdError: round(residualStdError, 4),
    smallSampleWarning: n < 30
  };
}

/**
 * Evaluate Y_{t+h} = alpha + beta * X_t across horizons h in lags (default -1, 0, +1, +2, +3).
 */
export function runLeadLagOls(rows, getX, getY, { lags = [-1, 0, 1, 2, 3] } = {}) {
  const ordered = Array.isArray(rows) ? rows : [];
  const horizons = lags.map(h => {
    const xs = [];
    const ys = [];
    for (let i = 0; i < ordered.length; i++) {
      const targetIdx = i + h;
      if (targetIdx < 0 || targetIdx >= ordered.length) continue;
      const x = getX(ordered[i]);
      const y = getY(ordered[targetIdx]);
      if (x !== null && x !== undefined && y !== null && y !== undefined) {
        const nx = Number(x);
        const ny = Number(y);
        if (Number.isFinite(nx) && Number.isFinite(ny)) {
          xs.push(nx);
          ys.push(ny);
        }
      }
    }
    const ols = runBivariateOls(xs, ys);
    const label = h === 0
      ? 'Same month (h = 0)'
      : (h > 0 ? `+${h} month${h === 1 ? '' : 's'} lead (h = +${h})` : `${h} month reverse (h = ${h})`);
    return { lag: h, label, ...ols };
  });

  const forward = horizons.filter(h => h.lag >= 0 && Number.isFinite(h.tStat));
  let strongestForward = null;
  for (const item of forward) {
    if (!strongestForward || Math.abs(item.tStat) > Math.abs(strongestForward.tStat)) {
      strongestForward = item;
    }
  }

  const maxN = horizons.reduce((m, h) => Math.max(m, h.n || 0), 0);
  const isSmallSample = maxN < 30;

  return {
    modelSpec: 'Y(t+h) = alpha + beta * X(t) + e(t+h) [Bivariate OLS]',
    smallSampleThreshold: 30,
    maxObservations: maxN,
    isSmallSample,
    caveat: isSmallSample
      ? `Exploratory sample (n = ${maxN} < 30): treat t-statistics and p-values as indicative associations, not causal proof. Upload a longer historical CSV or wait for archive expansion for formal VAR inference.`
      : 'Bivariate OLS measures predictive association across lags; control for confounders in Stata/R/Python for causal identification.',
    strongestForwardLag: strongestForward,
    horizons
  };
}
