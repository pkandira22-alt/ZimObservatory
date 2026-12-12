import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

function readLedgerSafe(filePath) {
  try {
    if (!filePath || !existsSync(filePath)) return null;
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    if (parsed && Array.isArray(parsed.entries)) return parsed;
  } catch {
    // ignore malformed file
  }
  return null;
}

function writeLedgerSafe(filePath, ledger) {
  try {
    if (!filePath) return false;
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, JSON.stringify(ledger, null, 2) + '\n', 'utf8');
    return true;
  } catch {
    return false;
  }
}

export function loadForecastCalibrationLedger({ repoPath, fallbackPath = null } = {}) {
  const repoLedger = readLedgerSafe(repoPath);
  const fbLedger = fallbackPath && fallbackPath !== repoPath ? readLedgerSafe(fallbackPath) : null;

  const byKey = new Map();
  for (const source of [repoLedger, fbLedger]) {
    if (!source || !Array.isArray(source.entries)) continue;
    for (const entry of source.entries) {
      if (!entry || !entry.key) continue;
      const prev = byKey.get(entry.key);
      // Prefer resolved entry over pending entry when merging repo + runtime fallback
      if (!prev || (entry.status === 'resolved' && prev.status !== 'resolved')) {
        byKey.set(entry.key, entry);
      }
    }
  }

  return {
    schema_version: 'kuvhura_forecast_calibration_v1',
    updated_at: new Date().toISOString(),
    entries: [...byKey.values()].sort((a, b) => String(a.logged_at || '').localeCompare(String(b.logged_at || '')))
  };
}

export function saveForecastCalibrationLedger(ledger, { repoPath, fallbackPath = null } = {}) {
  const payload = {
    schema_version: 'kuvhura_forecast_calibration_v1',
    updated_at: new Date().toISOString(),
    entries: Array.isArray(ledger?.entries) ? ledger.entries.slice(-1500) : []
  };
  let saved = false;
  if (repoPath) saved = writeLedgerSafe(repoPath, payload) || saved;
  if (fallbackPath && fallbackPath !== repoPath) saved = writeLedgerSafe(fallbackPath, payload) || saved;
  return { saved, ledger: payload };
}

/**
 * Append timestamped prospective forecasts from a forecast report + Markov crisis probability.
 * Deduplicates by (target_id, origin_period, target_period) so repeated refreshes do not duplicate.
 */
export function recordProspectiveForecasts(ledger, { forecastReport, latestTimelineEntry = null, nowIso = new Date().toISOString() } = {}) {
  const entries = Array.isArray(ledger?.entries) ? [...ledger.entries] : [];
  const existingKeys = new Set(entries.map(e => e.key));
  let added = 0;

  for (const target of forecastReport?.targets || []) {
    if (!target?.forecast || !Number.isFinite(Number(target.forecast.value))) continue;
    const originPeriod = String(target.latestObserved?.period ?? target.observedThrough ?? nowIso.slice(0, 10));
    const targetPeriod = String(target.forecast.period ?? '');
    if (!targetPeriod) continue;

    const key = `${target.id}::${originPeriod}::${targetPeriod}`;
    if (existingKeys.has(key)) continue;

    const originValue = Number.isFinite(Number(target.latestObserved?.value)) ? Number(target.latestObserved.value) : null;
    const predictedValue = Number(target.forecast.value);
    const interval80 = Array.isArray(target.forecast.interval80) && target.forecast.interval80.length === 2
      ? target.forecast.interval80.map(Number)
      : null;

    entries.push({
      key,
      type: 'point_forecast',
      target_id: target.id,
      target_label: target.label || target.id,
      unit: target.unit || '',
      logged_at: nowIso,
      origin_period: originPeriod,
      origin_value: originValue,
      target_period: targetPeriod,
      predicted_value: +predictedValue.toFixed(4),
      naive_baseline_value: originValue !== null ? +originValue.toFixed(4) : null,
      interval80,
      method: target.forecast.method || 'unknown',
      model_status_at_issue: target.status || 'unknown',
      spike_threshold: Number.isFinite(target.spikeThreshold) ? target.spikeThreshold : (Number.isFinite(target.elevatedThreshold) ? target.elevatedThreshold : null),
      spike_probability: Number.isFinite(target.spikeProbability) ? target.spikeProbability : (Number.isFinite(target.elevatedProbability) ? target.elevatedProbability : null),
      status: 'pending',
      realized_value: null,
      resolved_at: null,
      abs_error: null,
      naive_abs_error: null,
      signed_error: null,
      directional_hit: null,
      within_interval80: null,
      brier_score: null
    });
    existingKeys.add(key);
    added++;
  }

  // Also log prospective binary Markov crisis-state probability for next UTC day
  if (latestTimelineEntry && typeof latestTimelineEntry.date === 'string' && Number.isFinite(Number(latestTimelineEntry.markov_crisis_prob))) {
    const nextDate = new Date(`${latestTimelineEntry.date}T00:00:00Z`);
    nextDate.setUTCDate(nextDate.getUTCDate() + 1);
    const targetDate = nextDate.toISOString().slice(0, 10);
    const key = `markov_crisis_prob::${latestTimelineEntry.date}::${targetDate}`;
    if (!existingKeys.has(key)) {
      const prob = Math.max(0, Math.min(1, Number(latestTimelineEntry.markov_crisis_prob) / 100));
      entries.push({
        key,
        type: 'binary_probability',
        target_id: 'markov_crisis_prob',
        target_label: 'Next-Day Acute Systemic Crisis Risk (Φ < 30)',
        unit: 'probability (0–1)',
        logged_at: nowIso,
        origin_period: latestTimelineEntry.date,
        origin_value: Number.isFinite(Number(latestTimelineEntry.phi)) ? Number(latestTimelineEntry.phi) : null,
        target_period: targetDate,
        predicted_value: +prob.toFixed(4),
        naive_baseline_value: null,
        interval80: null,
        method: 'markov_regime_transition',
        model_status_at_issue: 'prospective_probability',
        status: 'pending',
        realized_value: null,
        resolved_at: null,
        abs_error: null,
        naive_abs_error: null,
        signed_error: null,
        directional_hit: null,
        within_interval80: null,
        brier_score: null
      });
      existingKeys.add(key);
      added++;
    }
  }

  return {
    ledger: {
      ...ledger,
      updated_at: nowIso,
      entries
    },
    added
  };
}

/**
 * Reconcile pending prospective forecasts against newly realized observations.
 * realizedMaps: {
 *   gdp: Map<periodStr, number>,
 *   inflation: Map<periodStr, number>,
 *   gold: Map<periodStr, number>,
 *   gdelt_unrest: Map<periodStr, number>,
 *   protests: Map<periodStr, number>,
 *   phi: Map<periodStr, number>
 * }
 */
export function reconcileForecastLedger(ledger, realizedMaps = {}, nowIso = new Date().toISOString()) {
  const entries = Array.isArray(ledger?.entries) ? ledger.entries.map(e => ({ ...e })) : [];
  let resolvedNow = 0;

  for (const entry of entries) {
    if (entry.status === 'resolved') continue;
    const periodKey = String(entry.target_period || '');
    if (!periodKey) continue;

    if (entry.type === 'binary_probability' && entry.target_id === 'markov_crisis_prob') {
      const phiMap = realizedMaps.phi;
      if (phiMap && phiMap.has(periodKey)) {
        const realizedPhi = Number(phiMap.get(periodKey));
        if (Number.isFinite(realizedPhi)) {
          const outcome = realizedPhi < 30 ? 1 : 0;
          const p = Number(entry.predicted_value);
          entry.realized_value = outcome;
          entry.realized_phi = +realizedPhi.toFixed(2);
          entry.brier_score = +((p - outcome) ** 2).toFixed(4);
          entry.abs_error = +Math.abs(p - outcome).toFixed(4);
          entry.status = 'resolved';
          entry.resolved_at = nowIso;
          resolvedNow++;
        }
      }
      continue;
    }

    const map = realizedMaps[entry.target_id];
    if (!map || !map.has(periodKey)) continue;
    const actual = Number(map.get(periodKey));
    if (!Number.isFinite(actual)) continue;

    const pred = Number(entry.predicted_value);
    const signedErr = pred - actual;
    const absErr = Math.abs(signedErr);
    entry.realized_value = +actual.toFixed(4);
    entry.signed_error = +signedErr.toFixed(4);
    entry.abs_error = +absErr.toFixed(4);

    if (Number.isFinite(entry.naive_baseline_value)) {
      entry.naive_abs_error = +Math.abs(entry.naive_baseline_value - actual).toFixed(4);
      const actualDir = Math.sign(actual - entry.naive_baseline_value);
      const predDir = Math.sign(pred - entry.naive_baseline_value);
      entry.directional_hit = actualDir === 0 ? null : actualDir === predDir;
    }

    if (Array.isArray(entry.interval80) && entry.interval80.length === 2) {
      entry.within_interval80 = actual >= entry.interval80[0] && actual <= entry.interval80[1];
    }

    if (Number.isFinite(entry.spike_threshold) && Number.isFinite(entry.spike_probability)) {
      const spikeOutcome = actual >= entry.spike_threshold ? 1 : 0;
      entry.brier_score = +((entry.spike_probability - spikeOutcome) ** 2).toFixed(4);
    }

    entry.status = 'resolved';
    entry.resolved_at = nowIso;
    resolvedNow++;
  }

  return {
    ledger: {
      ...ledger,
      updated_at: nowIso,
      entries
    },
    resolvedNow
  };
}

/**
 * Produce a clean calibration summary separating prospective live forecasts from
 * historical walk-forward holdout diagnostics.
 */
export function summarizeCalibrationLedger(ledger, forecastReport = null) {
  const entries = Array.isArray(ledger?.entries) ? ledger.entries : [];
  const pending = entries.filter(e => e.status !== 'resolved');
  const resolved = entries.filter(e => e.status === 'resolved');

  const byTarget = {};
  for (const e of entries) {
    if (!byTarget[e.target_id]) {
      byTarget[e.target_id] = {
        target_id: e.target_id,
        target_label: e.target_label,
        total_logged: 0,
        pending: 0,
        resolved: 0,
        prospective_mae: null,
        prospective_naive_mae: null,
        prospective_skill_vs_naive: null,
        prospective_brier_score: null,
        prospective_interval80_coverage: null,
        latest_logged_target_period: null
      };
    }
    const bucket = byTarget[e.target_id];
    bucket.total_logged++;
    if (e.status === 'resolved') bucket.resolved++;
    else bucket.pending++;
    bucket.latest_logged_target_period = e.target_period;
  }

  for (const [tid, bucket] of Object.entries(byTarget)) {
    const resEntries = resolved.filter(e => e.target_id === tid);
    if (!resEntries.length) continue;
    const maeVals = resEntries.map(e => e.abs_error).filter(Number.isFinite);
    const naiveVals = resEntries.map(e => e.naive_abs_error).filter(Number.isFinite);
    const brierVals = resEntries.map(e => e.brier_score).filter(Number.isFinite);
    const covVals = resEntries.map(e => e.within_interval80).filter(v => typeof v === 'boolean');

    if (maeVals.length) {
      bucket.prospective_mae = +(maeVals.reduce((s, v) => s + v, 0) / maeVals.length).toFixed(4);
    }
    if (naiveVals.length) {
      bucket.prospective_naive_mae = +(naiveVals.reduce((s, v) => s + v, 0) / naiveVals.length).toFixed(4);
      if (bucket.prospective_mae !== null && bucket.prospective_naive_mae > 0) {
        bucket.prospective_skill_vs_naive = +(1 - bucket.prospective_mae / bucket.prospective_naive_mae).toFixed(4);
      }
    }
    if (brierVals.length) {
      bucket.prospective_brier_score = +(brierVals.reduce((s, v) => s + v, 0) / brierVals.length).toFixed(4);
    }
    if (covVals.length) {
      bucket.prospective_interval80_coverage = +(covVals.filter(Boolean).length / covVals.length).toFixed(4);
    }
  }

  const walkforwardAudit = (forecastReport?.targets || [])
    .filter(t => t?.backtest && Number.isFinite(t.backtest.holdoutMAE))
    .map(t => ({
      target_id: t.id,
      label: t.label,
      status: t.status,
      selected_method: t.backtest.selectedMethod,
      holdout_mae: t.backtest.holdoutMAE,
      naive_holdout_mae: t.backtest.naiveHoldoutMAE,
      skill_vs_naive: t.backtest.skillVsNaive,
      directional_accuracy: t.backtest.directionalAccuracy ?? null,
      empirical_coverage_80: t.backtest.empiricalCoverage80 ?? null,
      walkforward_brier_score: t.backtest.walkforwardBrierScore ?? null,
      holdout_forecasts: t.backtest.holdoutForecasts
    }));

  return {
    schema_version: 'kuvhura_forecast_calibration_v1',
    updated_at: ledger?.updated_at || new Date().toISOString(),
    prospective_summary: {
      total_logged: entries.length,
      pending: pending.length,
      resolved: resolved.length,
      epistemic_note: resolved.length === 0
        ? 'Prospective live forecasts are now timestamped and locked; realized MAE and live Brier scores populate automatically as future target dates arrive.'
        : `${resolved.length} prospective live forecasts have been scored against realized outcomes.`
    },
    prospective_by_target: Object.values(byTarget),
    recent_entries: entries.slice(-15).reverse(),
    walkforward_backtest_audit: walkforwardAudit
  };
}
