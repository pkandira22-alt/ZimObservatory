const STRESS_WEIGHTS = { fParl: 0.30, volatility: 0.30, extraction: 0.20, patronage: 0.20 };
const INTENSITY_WEIGHTS = { E: 0.20, CL: 0.20, IEFR: 0.25, RSR: 0.20, CLP: 0.15 };

function bounded(value, min, max, name) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${name} must be a finite number in [${min}, ${max}]`);
  }
  return value;
}

function weightedMean(values, weights) {
  let total = 0;
  let weight = 0;
  for (const [key, w] of Object.entries(weights)) {
    if (values[key] !== null) {
      total += values[key] * w;
      weight += w;
    }
  }
  return weight ? total / weight : null;
}

export function resolveDurabilityLambda(value) {
  if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) return 0.25;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0.25;
}

/**
 * One daily step. Missing inputs are null; invalid numbers are rejected.
 * The first available target is the seed, rather than a synthetic prior.
 */
export function computeRegimeDurability({ stress = {}, intensity = {}, previousBase = null, lambda = 0.25, alpha = 0.20 } = {}) {
  bounded(alpha, 0, 1, 'alpha');
  if (typeof lambda !== 'number' || !Number.isFinite(lambda) || lambda < 0) {
    throw new RangeError('lambda must be finite and nonnegative');
  }
  if (previousBase !== null) bounded(previousBase, 0, 100, 'previousBase');
  const stressInputs = {};
  for (const key of Object.keys(STRESS_WEIGHTS)) {
    const value = stress[key] ?? null;
    stressInputs[key] = value === null ? null : bounded(value, 0, 100, `stress.${key}`);
  }
  const raw = {};
  const normalized = {};
  for (const key of Object.keys(INTENSITY_WEIGHTS)) {
    const value = intensity[key] ?? null;
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value))) {
      throw new RangeError(`intensity.${key} must be finite or null`);
    }
    raw[key] = value;
    const scaled = key === 'E' || key === 'CL' ? (value - 1) / 9
      : key === 'IEFR' ? value / 4 : key === 'RSR' ? value / 3 : value;
    normalized[key] = value === null ? null : Math.max(0, Math.min(1, scaled));
  }
  const stressLoad = weightedMean(stressInputs, STRESS_WEIGHTS);
  const intensityMean = weightedMean(normalized, INTENSITY_WEIGHTS);
  const coerciveIntensity = intensityMean === null ? null : Math.max(0, Math.min(1, intensityMean));
  if (stressLoad === null || coerciveIntensity === null) {
    return { available: false, reason: 'Missing stress or coercive intensity inputs', basePhi: null,
      deltaDamp: null, coerciveIntensity, adjustedPhi: null, lambda, alpha,
      previousBase, stressInputs, stressLoad, intensityComponents: { raw, normalized } };
  }
  const targetPhi = Math.max(0, Math.min(100, 100 - stressLoad));
  const prior = previousBase ?? targetPhi;
  const basePhi = bounded(Math.max(0, Math.min(100, prior + alpha * (targetPhi - prior))), 0, 100, 'basePhi');
  // Avoid overflow for large, valid lambda while retaining a positive multiplier.
  const deltaDamp = coerciveIntensity === 0 ? 1 : (1 / (1 + lambda * coerciveIntensity));
  if (!(deltaDamp > 0 && deltaDamp <= 1)) throw new RangeError('deltaDamp must be in (0, 1]');
  const adjustedPhi = bounded(basePhi * deltaDamp, 0, 100, 'adjustedPhi');
  return { available: true, basePhi, deltaDamp, coerciveIntensity, adjustedPhi, lambda, alpha,
    previousBase, targetPhi, stressInputs, stressLoad, intensityComponents: { raw, normalized } };
}
