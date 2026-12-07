/**
 * KUVHURA Model Calibration Utilities
 *
 * Calibrated mathematical engines for:
 *  1. Multi-platform Bayesian posterior durability (Phi_bayes)
 *  2. Stress-conditioned Markov crisis projection
 *  3. Un-surveyed civic mobilization proxy (R), proportional provincial
 *     structural durability attenuation (adjustedPhi), and bounded Praxis yield (%)
 */

const DEFAULT_MARKOV_TRANSITION_MATRIX = [
  [0.75, 0.20, 0.05],
  [0.15, 0.60, 0.25],
  [0.05, 0.30, 0.65]
];

function clampNumber(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function roundTo(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Computes a smooth, non-saturating stress signal intensity in [0.0, 1.0].
 *
 * Uses Hill-style midpoint saturation `x / (x + mid)` scaled to either the
 * multi-platform social stream (default ~220 posts / ~360 engagement per
 * active platform) or an explicit daily press archive scale via `options`.
 *
 * When `stressShare` (fraction of posts/articles matching crisis/stress
 * keywords, 0..1) is provided, it blends with volume/engagement so high
 * ambient chatter does not falsely trigger crisis saturation.
 *
 * @param {number} socialVolume
 * @param {number} engagementScore
 * @param {object} [options]
 * @param {number} [options.platformCount=5]
 * @param {number} [options.volMid]
 * @param {number} [options.engMid]
 * @param {number} [options.stressShare]
 * @returns {number} Intensity in [0, 1]
 */
export function computeBayesianSignalIntensity(socialVolume, engagementScore, options = {}) {
  const vol = Math.max(0, Number(socialVolume) || 0);
  const eng = Math.max(0, Number(engagementScore) || 0);

  const platformCount = clampNumber(Number(options.platformCount) || 5, 1, 12);
  const volMid = Number.isFinite(Number(options.volMid)) && Number(options.volMid) > 0
    ? Number(options.volMid)
    : Math.max(300, platformCount * 220); // 5 platforms -> 1,100 posts midpoint
  const engMid = Number.isFinite(Number(options.engMid)) && Number(options.engMid) > 0
    ? Number(options.engMid)
    : Math.max(450, platformCount * 360); // 5 platforms -> 1,800 engagement midpoint

  const volIntensity = vol / (vol + volMid);
  const engIntensity = eng / (eng + engMid);
  const activityIntensity = (0.55 * volIntensity) + (0.45 * engIntensity);

  if (options.stressShare !== undefined && options.stressShare !== null && Number.isFinite(Number(options.stressShare))) {
    const stressShare = clampNumber(Number(options.stressShare), 0, 1);
    return clampNumber((0.55 * activityIntensity) + (0.45 * stressShare), 0, 1);
  }

  return clampNumber(activityIntensity, 0, 1);
}

/**
 * Computes the calibrated real-time Bayesian posterior durability (Phi_bayes).
 *
 * Replaces legacy `VOL_HIGH = 80` binary step saturation with:
 *  - Smooth multi-platform Hill normalization (`computeBayesianSignalIntensity`)
 *  - Continuous tempered likelihoods P(E|Crisis) ∈ [0.32, 0.74]
 *  - Damped Bayesian innovation + structural/macro anchor pull (18%) to avoid
 *    artificial 5.0 floor lock or 90+ runaway over multi-week windows.
 *
 * @param {number} priorPhi
 * @param {number} socialVolume
 * @param {number} engagementScore
 * @param {number} [baselinePhi=45.0]
 * @param {object} [options]
 * @returns {number} Posterior durability in [5.0, 95.0]
 */
export function computeCalibratedBayesianPosterior(
  priorPhi,
  socialVolume,
  engagementScore,
  baselinePhi = 45.0,
  options = {}
) {
  const prevPhi = Number.isFinite(Number(priorPhi)) ? clampNumber(Number(priorPhi), 5.0, 95.0) : 45.0;
  const anchorPhi = Number.isFinite(Number(baselinePhi)) ? clampNumber(Number(baselinePhi), 10.0, 85.0) : 45.0;
  const signalIntensity = computeBayesianSignalIntensity(socialVolume, engagementScore, options);

  // Continuous, tempered likelihoods centered near 0.50 around normal operational flow
  const pEvidenceGivenCrisis = 0.32 + (0.42 * signalIntensity);
  const pEvidenceGivenStable = 1.0 - pEvidenceGivenCrisis;

  const priorCrisisProb = clampNumber((100.0 - prevPhi) / 100.0, 0.04, 0.96);
  const priorStableProb = 1.0 - priorCrisisProb;

  const pEvidence = (pEvidenceGivenCrisis * priorCrisisProb) + (pEvidenceGivenStable * priorStableProb);
  const posteriorCrisisProb = (pEvidenceGivenCrisis * priorCrisisProb) / pEvidence;
  const rawUpdatedPhi = (1.0 - posteriorCrisisProb) * 100.0;

  // Damped step + structural anchor pull prevents runaway floor/ceiling lock
  const innovationRate = Number.isFinite(Number(options.innovationRate))
    ? clampNumber(Number(options.innovationRate), 0.15, 1.0)
    : 0.55;
  const anchorWeight = Number.isFinite(Number(options.anchorWeight))
    ? clampNumber(Number(options.anchorWeight), 0.0, 0.45)
    : 0.18;

  const steppedPhi = prevPhi + (innovationRate * (rawUpdatedPhi - prevPhi));
  const updatedPhi = ((1.0 - anchorWeight) * steppedPhi) + (anchorWeight * anchorPhi);

  return roundTo(clampNumber(updatedPhi, 5.0, 95.0), 2);
}

/**
 * Computes a stress-conditioned Markov 1-step crisis probability projection (%).
 *
 * Replaces the fixed `[1 - p/50, 0.5, p/100]` vector and unconditioned matrix
 * (which collapsed mechanically to ~25.03%) with:
 *  - A normalized 3-state distribution [Stable, Friction, Crisis] informed by
 *    `lastCrisisProb` and live `currentPhi`
 *  - Row-stochastic transition matrix shifts conditioned on live macro stress,
 *    social/press signal intensity, EPU index, and institutional friction.
 *
 * @param {number} lastCrisisProb - Previous crisis probability in [0, 100]
 * @param {object} [context]
 * @param {number|null} [context.macroStressProxy] - Macro stress index (0..100)
 * @param {number|null} [context.signalIntensity] - Normalized social/press stress (0..1)
 * @param {number|null} [context.currentPhi] - Current durability score (5..95)
 * @param {number|null} [context.epuIndex] - Live BBD EPU index (~50..300)
 * @param {number|null} [context.hansardScore] - Parliamentary friction score (0..100)
 * @param {number|null} [context.treasuryScore] - Treasury fiscal stress score (0..100)
 * @param {number[][]} [baseMatrix]
 * @returns {number} Projected crisis probability (%) in [3.0, 92.0]
 */
export function computeCalibratedMarkovProjection(
  lastCrisisProb,
  context = {},
  baseMatrix = DEFAULT_MARKOV_TRANSITION_MATRIX
) {
  const cProb = clampNumber((Number.isFinite(Number(lastCrisisProb)) ? Number(lastCrisisProb) : 25.0) / 100.0, 0.03, 0.90);

  // Build normalized 3-state vector [Stable, Friction, Crisis] without hardcoded 0.5 bias
  const phiNorm = Number.isFinite(Number(context?.currentPhi))
    ? clampNumber(Number(context.currentPhi) / 100.0, 0.05, 0.95)
    : clampNumber(1.0 - (cProb * 1.4), 0.15, 0.85);
  const pCrisis = cProb;
  const remaining = Math.max(0.05, 1.0 - pCrisis);
  const pStable = remaining * clampNumber(phiNorm * 0.85, 0.10, 0.82);
  const pFriction = Math.max(0.0, 1.0 - pCrisis - pStable);
  const vec = [pStable, pFriction, pCrisis];

  // Aggregate live stress shocks around neutral reference baselines
  let shock = 0;
  let hasContext = false;

  if (context?.macroStressProxy !== undefined && context?.macroStressProxy !== null && Number.isFinite(Number(context.macroStressProxy))) {
    shock += (Number(context.macroStressProxy) - 35.0) / 160.0;
    hasContext = true;
  }
  if (context?.signalIntensity !== undefined && context?.signalIntensity !== null && Number.isFinite(Number(context.signalIntensity))) {
    shock += (clampNumber(Number(context.signalIntensity), 0, 1) - 0.42) * 0.24;
    hasContext = true;
  }
  if (context?.epuIndex !== undefined && context?.epuIndex !== null && Number.isFinite(Number(context.epuIndex))) {
    shock += (Number(context.epuIndex) - 110.0) / 420.0;
    hasContext = true;
  }
  if (context?.hansardScore !== undefined && context?.hansardScore !== null && Number.isFinite(Number(context.hansardScore))) {
    shock += (Number(context.hansardScore) - 50.0) / 280.0;
    hasContext = true;
  }
  if (context?.treasuryScore !== undefined && context?.treasuryScore !== null && Number.isFinite(Number(context.treasuryScore))) {
    shock += (Number(context.treasuryScore) - 50.0) / 280.0;
    hasContext = true;
  }
  if (context?.structuralPhi !== undefined && context?.structuralPhi !== null && Number.isFinite(Number(context.structuralPhi))) {
    shock += (40.0 - clampNumber(Number(context.structuralPhi), 5.0, 95.0)) / 180.0;
    hasContext = true;
  }
  if (!hasContext && Number.isFinite(Number(context?.currentPhi))) {
    shock += (45.0 - Number(context.currentPhi)) / 180.0;
  }

  const clampedShock = clampNumber(shock, -0.15, 0.28);

  // Condition each row of the transition matrix while preserving row-stochasticity
  const crisisWeights = [0.55, 0.90, 0.70];
  const stableWeights = [0.85, 0.45, 0.25];
  const conditionedCrisisCol = baseMatrix.map((row, idx) => {
    let p2 = clampNumber(row[2] + (clampedShock * crisisWeights[idx]), 0.02, 0.90);
    let p0 = clampNumber(row[0] - (clampedShock * stableWeights[idx]), 0.02, 0.90);
    let p1 = 1.0 - p0 - p2;
    if (p1 < 0.02) {
      const excess = 0.02 - p1;
      const denom = p0 + p2;
      if (denom > 0) {
        p0 = Math.max(0.02, p0 - excess * (p0 / denom));
        p2 = Math.max(0.02, p2 - excess * (p2 / denom));
      }
    }
    return p2;
  });

  const nextCrisis = (vec[0] * conditionedCrisisCol[0])
    + (vec[1] * conditionedCrisisCol[1])
    + (vec[2] * conditionedCrisisCol[2]);

  return roundTo(clampNumber(nextCrisis * 100.0, 3.0, 92.0), 2);
}

/**
 * Dynamic proxy for civic resistance / mobilization capacity (R) when
 * field questionnaire responseCount === 0.
 *
 * Replaces static hardcoded `8.0` with a bounded empirical proxy derived
 * from live civic autonomy discourse share, diaspora buffer (DB), and
 * coercive friction headwind (CL).
 *
 * @param {object} params
 * @param {number} params.civicAutonomyShare - Fraction of posts in civic/autonomy bucket (0..1)
 * @param {number} params.valDB - Diaspora decoupling score (1.5..9.8)
 * @param {number} params.valCL - Coercive enforcement score (1.5..9.9)
 * @returns {number} Proxy R in [2.5, 8.2]
 */
export function computeProxyCivicResistanceR({ civicAutonomyShare = 0.14, valDB = 7.0, valCL = 7.5 } = {}) {
  const autonomy = clampNumber(Number.isFinite(Number(civicAutonomyShare)) ? Number(civicAutonomyShare) : 0.14, 0, 1);
  const db = clampNumber(Number.isFinite(Number(valDB)) ? Number(valDB) : 7.0, 1.0, 10.0);
  const cl = clampNumber(Number.isFinite(Number(valCL)) ? Number(valCL) : 7.5, 1.0, 10.0);

  const rawR = 4.6 + (autonomy * 6.5) + ((db - 6.5) * 0.25) - ((cl - 7.5) * 0.25);
  return roundTo(clampNumber(rawR, 2.5, 8.2), 2);
}

/**
 * Computes proportionally attenuated structural durability (`adjustedPhi`).
 *
 * Replaces flat additive drag (`basePhi - 11..22`, which floor-clipped at 5.0
 * whenever real remittances lowered `basePhi` into the teens) with a
 * proportional discount `basePhi * (1 - dragFraction)` where `dragFraction`
 * spans [5%, 40%] based on provincial IEFR, RSR, and CLP.
 *
 * @param {number|null} basePhi
 * @param {object} metrics
 * @param {number} metrics.avgIefr
 * @param {number} metrics.avgRsr
 * @param {number} metrics.avgClp
 * @returns {{ adjustedPhi: number|null, dragFraction: number }}
 */
export function computeProportionalAdjustedPhi(basePhi, { avgIefr = 2.0, avgRsr = 1.5, avgClp = 0.5 } = {}) {
  const iefr = Number.isFinite(Number(avgIefr)) ? Number(avgIefr) : 2.0;
  const rsr = Number.isFinite(Number(avgRsr)) ? Number(avgRsr) : 1.5;
  const clp = Number.isFinite(Number(avgClp)) ? Number(avgClp) : 0.5;

  const dragFraction = roundTo(
    clampNumber(
      ((iefr - 1.8) * 0.10) + ((rsr - 1.4) * 0.08) + ((clp - 0.45) * 0.24),
      0.05,
      0.40
    ),
    4
  );

  if (basePhi === null || basePhi === undefined || !Number.isFinite(Number(basePhi))) {
    return { adjustedPhi: null, dragFraction };
  }

  const adjustedPhi = roundTo(clampNumber(Number(basePhi) * (1.0 - dragFraction), 5.0, 95.0), 2);
  return { adjustedPhi, dragFraction };
}

/**
 * Maps raw Praxis mobilization ratio `(R * A) / (P + I + C)` to a smooth
 * bounded percentage yield via Michaelis-Menten saturation `r / (r + 1) * 100`.
 *
 * Replaces `clamp(praxis * 100, 5, 99.9)`, which clipped every ratio >= 1.0
 * onto 99.9%. Under this mapping, `praxis = 1.0` (exact mobilization/friction
 * parity) cleanly equals 50.0%, and higher ratios approach 95% asymptotically
 * without clipping.
 *
 * @param {number} praxisRatio
 * @returns {number} Bounded yield percentage in [5.0, 95.0]
 */
export function computeSaturatedPraxisYieldPct(praxisRatio) {
  const ratio = Number.isFinite(Number(praxisRatio)) ? Math.max(0, Number(praxisRatio)) : 0.89;
  const pct = (ratio / (ratio + 1.0)) * 100.0;
  return roundTo(clampNumber(pct, 5.0, 95.0), 1);
}

export { DEFAULT_MARKOV_TRANSITION_MATRIX };
