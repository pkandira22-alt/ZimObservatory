import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeBayesianSignalIntensity,
  computeCalibratedBayesianPosterior,
  computeCalibratedMarkovProjection,
  computeProxyCivicResistanceR,
  computeProportionalAdjustedPhi,
  computeSaturatedPraxisYieldPct,
} from '../src/lib/model-calibration.js';

test('Bayesian Phi_bayes does not floor-lock at 5.0 under normal 5-platform volume (~1,078 posts)', () => {
  const intensity1078 = computeBayesianSignalIntensity(1078, 900, { platformCount: 5 });
  assert.ok(intensity1078 > 0.30 && intensity1078 < 0.70, `expected moderate intensity, got ${intensity1078}`);

  const phiNormal = computeCalibratedBayesianPosterior(42.0, 1078, 900, 45.0, { platformCount: 5 });
  assert.ok(phiNormal > 25 && phiNormal < 60, `expected calibrated mid-range Phi, got ${phiNormal}`);

  // Monotonic response across rising social volume
  const phiQuiet = computeCalibratedBayesianPosterior(45.0, 120, 150, 45.0, { platformCount: 5 });
  const phiMid = computeCalibratedBayesianPosterior(45.0, 1078, 900, 45.0, { platformCount: 5 });
  const phiSurge = computeCalibratedBayesianPosterior(45.0, 3500, 5000, 45.0, { platformCount: 5, stressShare: 0.85 });
  assert.ok(phiQuiet > phiMid, `quiet (${phiQuiet}) should exceed normal (${phiMid})`);
  assert.ok(phiMid > phiSurge, `normal (${phiMid}) should exceed acute surge (${phiSurge})`);
  assert.ok(phiSurge > 5.0, `single acute surge (${phiSurge}) must not slam straight to 5.0 floor`);
});

test('Bayesian Phi_bayes remains bounded over 30 calm days and 10 sustained stress days', () => {
  let calmPhi = 45.0;
  for (let i = 0; i < 30; i += 1) {
    calmPhi = computeCalibratedBayesianPosterior(calmPhi, 0, 0, 52.0, { volMid: 12, engMid: 220, stressShare: 0.20 });
  }
  assert.ok(calmPhi > 50 && calmPhi < 80, `30 calm days should stabilize smoothly without 90+ runaway, got ${calmPhi}`);

  let stressPhi = 45.0;
  for (let i = 0; i < 10; i += 1) {
    stressPhi = computeCalibratedBayesianPosterior(stressPhi, 2600, 4200, 35.0, { platformCount: 5, stressShare: 0.82 });
  }
  assert.ok(stressPhi >= 10 && stressPhi < 36, `sustained stress should reflect high fragility without 5.0 lock, got ${stressPhi}`);
});

test('Markov crisis projection responds dynamically to live macro, EPU, and social shocks', () => {
  const calmCrisis = computeCalibratedMarkovProjection(25.0, {
    macroStressProxy: 18,
    signalIntensity: 0.15,
    epuIndex: 75,
    currentPhi: 60
  });
  const neutralCrisis = computeCalibratedMarkovProjection(25.0, {
    macroStressProxy: 35,
    signalIntensity: 0.42,
    epuIndex: 110,
    currentPhi: 42
  });
  const shockCrisis = computeCalibratedMarkovProjection(25.0, {
    macroStressProxy: 65,
    signalIntensity: 0.80,
    epuIndex: 195,
    hansardScore: 70,
    currentPhi: 22
  });

  assert.ok(calmCrisis < neutralCrisis, `calm (${calmCrisis}) must be below neutral (${neutralCrisis})`);
  assert.ok(neutralCrisis < shockCrisis, `neutral (${neutralCrisis}) must be below shock (${shockCrisis})`);
  assert.ok(shockCrisis - calmCrisis >= 15, `expected strong dynamic separation, got calm=${calmCrisis}, shock=${shockCrisis}`);
});

test('Provincial adjustedPhi uses proportional attenuation and avoids 5.0 floor clipping', () => {
  const { adjustedPhi, dragFraction } = computeProportionalAdjustedPhi(15.88, {
    avgIefr: 2.91,
    avgRsr: 2.50,
    avgClp: 0.83
  });
  assert.ok(dragFraction >= 0.05 && dragFraction <= 0.40);
  assert.ok(adjustedPhi > 9.0 && adjustedPhi < 15.0, `expected proportional adjustedPhi ~11.3, got ${adjustedPhi}`);

  const higherStress = computeProportionalAdjustedPhi(15.88, {
    avgIefr: 3.5,
    avgRsr: 3.1,
    avgClp: 0.95
  });
  assert.ok(higherStress.adjustedPhi < adjustedPhi, 'higher structural friction should lower adjustedPhi');
  assert.ok(higherStress.adjustedPhi > 5.0, `extreme friction should still preserve headroom above 5.0, got ${higherStress.adjustedPhi}`);
});

test('Un-surveyed R proxy and Praxis yield % stay responsive without 99.9% ceiling clipping', () => {
  const proxyR = computeProxyCivicResistanceR({
    civicAutonomyShare: 0.14,
    valDB: 8.9,
    valCL: 8.6
  });
  assert.ok(proxyR >= 4.5 && proxyR <= 7.0, `expected calibrated proxy R around 5.8, got ${proxyR}`);

  const higherAutonomyR = computeProxyCivicResistanceR({
    civicAutonomyShare: 0.30,
    valDB: 8.9,
    valCL: 7.0
  });
  assert.ok(higherAutonomyR > proxyR, 'higher civic autonomy & lower coercion should raise proxy R');

  assert.equal(computeSaturatedPraxisYieldPct(1.0), 50.0);
  const yield155 = computeSaturatedPraxisYieldPct(1.55);
  assert.ok(yield155 > 55 && yield155 < 70, `expected smooth yield ~60.8% for praxis=1.55, got ${yield155}`);
  assert.ok(computeSaturatedPraxisYieldPct(3.0) < 95.0, 'high praxis ratio should not clip at 99.9%');
});
