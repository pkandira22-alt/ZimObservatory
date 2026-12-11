import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parsePeriodYYYYMM,
  monthSequence,
  validateCausalRelationship,
  prepareAndAuditStep1,
  auditPanel,
  fitEventStudyOLS,
  buildLiveCausalTelemetry,
} from '../src/lib/causal-telemetry.js';

test('parsePeriodYYYYMM and monthSequence align months cleanly across calendar-year boundaries', () => {
  assert.equal(parsePeriodYYYYMM('2026-07'), 202607);
  assert.equal(parsePeriodYYYYMM('2026-08-15'), 202608);
  assert.equal(parsePeriodYYYYMM(202612), 202612);
  assert.equal(parsePeriodYYYYMM(202613), null);
  assert.equal(parsePeriodYYYYMM(202607.5), null);
  assert.equal(parsePeriodYYYYMM(null), null);
  assert.equal(monthSequence(202701) - monthSequence(202612), 1);
});

test('prepareAndAuditStep1 enforces n>=5 survey gate and preserves nulls without imputation', () => {
  const raw = [
    { sector_id: 'a', obs_date: '2026-06-15', survey_n: 5, survey_value: 1.0, phi_adj: 0.2 },
    { sector_id: 'a', obs_date: '2026-07-15', survey_n: 4, survey_value: 2.0, phi_adj: 0.3 },
    { sector_id: 'b', obs_date: 'invalid', survey_n: 10, survey_value: 3.0, phi_adj: 0.4 },
    { sector_id: 'b', obs_date: '2026-08-01', survey_n: null, survey_value: 4.0, phi_adj: 0.5 },
  ];
  const { alignedRows, report } = prepareAndAuditStep1(raw, {
    survey_gated_cols: ['survey_value'],
    composite_ratio_cols: ['phi_adj'],
  });
  assert.equal(alignedRows[0].period, 202606);
  assert.equal(alignedRows[1].period, 202607);
  assert.equal(alignedRows[2].period, null);
  assert.equal(alignedRows[3].period, 202608);
  assert.equal(alignedRows[0].survey_value, 1.0);
  assert.equal(alignedRows[1].survey_value, null);
  assert.equal(alignedRows[2].survey_value, 3.0);
  assert.equal(alignedRows[3].survey_value, null);
  assert.equal(report.survey_rows_gated_to_nan.survey_value, 2);
  assert.equal(report.unaligned_or_null_periods, 1);
  assert.deepEqual(report.composite_ratios_flagged_do_not_treat_as_single_cause, ['phi_adj']);
});

test('validateCausalRelationship rejects overlapping DAG roles and unsupported estimators', () => {
  assert.throws(() => validateCausalRelationship({
    edge_id: 'bad',
    treatment_col: 't',
    outcome_col: 'y',
    confounders: ['x'],
    mediators: ['x'],
  }), /Invalid DAG roles/);

  assert.throws(() => validateCausalRelationship({
    edge_id: 'bad2',
    treatment_col: 't',
    outcome_col: 'y',
    estimator: 'ols_invalid',
  }), /Unsupported estimator/);
});

test('fitEventStudyOLS recovers post-treatment event effects and computes pre-trend Wald test', () => {
  const periods = [202610, 202611, 202612, 202701, 202702, 202703];
  const rows = [];
  for (let u = 0; u < 8; u++) {
    const treated = u < 4 ? 1 : 0;
    for (let idx = 0; idx < periods.length; idx++) {
      const rel = treated ? idx - 3 : null;
      const effect = rel !== null && rel >= 0 ? 1.5 + 0.5 * rel : 0;
      const noise = ((u * 7 + idx * 13) % 5 - 2) * 0.02;
      rows.push({
        sector_id: `u${u}`,
        period: periods[idx],
        outcome: 2.0 + u * 0.3 + idx * 0.2 + effect + noise,
        rel_k_m2: rel === -2 ? 1 : 0,
        rel_k_0: rel === 0 ? 1 : 0,
        rel_k_1: rel === 1 ? 1 : 0,
        rel_k_2: rel === 2 ? 1 : 0,
      });
    }
  }
  const res = fitEventStudyOLS({
    rows,
    outcomeCol: 'outcome',
    eventCols: ['rel_k_m2', 'rel_k_0', 'rel_k_1', 'rel_k_2'],
    leadCols: ['rel_k_m2'],
    lagCols: ['rel_k_0', 'rel_k_1', 'rel_k_2'],
    useEntityFE: true,
    useTimeFE: true,
  });
  assert.equal(res.ok, true);
  assert.ok(Math.abs(res.event_study_params.rel_k_0 - 1.5) < 0.15);
  assert.ok(Math.abs(res.event_study_params.rel_k_1 - 2.0) < 0.15);
  assert.ok(Math.abs(res.event_study_params.rel_k_m2) < 0.15);
  assert.ok(res.pretrend_joint_wald && Number.isFinite(res.pretrend_joint_wald.pval));
  assert.ok(res.post_att && res.post_att.att > 1.5);
  assert.ok(res.honest_did_grid['0'] && res.honest_did_grid['1']);
});

test('buildLiveCausalTelemetry enforces honest readiness gates and estimates multi-period live panels', () => {
  const papers = ['The Herald', 'The Chronicle', 'NewsDay', 'Daily News', 'Business Weekly', 'The Financial Gazette', 'Zimbabwe Independent'];
  const months = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
  const epuPayload = {
    sources: papers,
    series: months.map((period, mIdx) => {
      const counts = {};
      papers.forEach((p, pIdx) => {
        const isInd = pIdx >= 2;
        const post = mIdx >= 4;
        counts[p] = { total: 40 + pIdx * 5, epu: isInd && post ? 8 + pIdx : 2 + (pIdx % 2) };
      });
      return { period, counts };
    }),
  };
  const timeline = Array.from({ length: 15 }, (_, i) => ({
    date: `2026-11-${String(i + 10).padStart(2, '0')}`,
    phi: 45 + i * 0.2,
    markov_crisis_prob: i >= 9 ? 32 + (i - 9) : 18 + (i % 3),
    fsi: 30 + (i % 4),
    macro_volatility_proxy: i === 9 ? 65 : 22,
    hansard_friction: 40,
  }));
  const payload = buildLiveCausalTelemetry({
    epuPayload,
    timeline,
    provincialTelemetry: { provinces: [{ id: 'harare', name: 'Harare', iefr: 3.7, fewsIpcMean: 2.6, miningReportsCount: 1 }] },
    surveyTelemetry: { responseCount: 2 },
  });
  assert.equal(payload.available, true);
  assert.equal(payload.edges.length, 5);
  const epuEdge = payload.edges.find(e => e.edge_id === 'epu_independent_press_divergence');
  assert.equal(epuEdge.status, 'estimated');
  assert.ok(epuEdge.estimation.post_att.att > 0);
  const devEdge = payload.edges.find(e => e.edge_id === 'devolution_to_praxis_yield');
  assert.equal(devEdge.status, 'withheld_blind_spot');
  assert.equal(payload.engine.epistemicGuardrails.surveyGatePassed, false);
});

test('summarizeFullObservatoryForCopilot exposes causalRelationshipsTelemetry with ATT, HonestDiD, and guardrails', async () => {
  const { summarizeFullObservatoryForCopilot } = await import('../src/lib/copilot-hypothesis.js');
  const papers = ['The Herald', 'The Chronicle', 'NewsDay', 'Daily News', 'Business Weekly'];
  const months = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
  const epuPayload = {
    sources: papers,
    series: months.map((period, mIdx) => {
      const counts = {};
      papers.forEach((p, pIdx) => {
        counts[p] = { total: 50, epu: pIdx >= 2 && mIdx >= 4 ? 10 : 3 };
      });
      return { period, counts };
    }),
  };
  const causalTelemetry = buildLiveCausalTelemetry({
    epuPayload,
    timeline: [],
    surveyTelemetry: { responseCount: 0 },
  });
  const obs = summarizeFullObservatoryForCopilot({ causalTelemetry });
  assert.ok(obs?.causalRelationshipsTelemetry);
  assert.equal(obs.causalRelationshipsTelemetry.edges.length, 5);
  const epuEdge = obs.causalRelationshipsTelemetry.edges.find(e => e.edgeId === 'epu_independent_press_divergence');
  assert.equal(epuEdge.status, 'estimated');
  assert.ok(typeof epuEdge.postAtt?.att === 'number');
  assert.ok(Array.isArray(epuEdge.honestDidGrid) && epuEdge.honestDidGrid.length === 5);
  assert.equal(obs.causalRelationshipsTelemetry.epistemicGuardrails.surveyGateMinN, 5);
  assert.equal(obs.causalRelationshipsTelemetry.epistemicGuardrails.nullImputationAllowed, false);
});

