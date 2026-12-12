import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyEliteCohesionArticle,
  buildMonthlyEliteFrictionSeries,
  summarizeGdeltIntraStateEliteEvents,
  buildEliteCohesionForecastTarget,
  buildObservableEliteCohesionReport,
} from '../src/lib/elite-cohesion-engine.js';
import { parseGdeltZimbabweDailyCsv } from '../src/lib/predictive-engine.js';

test('classifyEliteCohesionArticle matches cabinet reshuffles and factional clashes while excluding Vision 2030 & sports false positives', () => {
  const hit1 = classifyEliteCohesionArticle({
    title: 'Mnangagwa cabinet reshuffle shakes Presidium amid 2030 agenda clash',
    text: 'Senior ZANU-PF Politburo officials reacted after ministers were reassigned.',
  });
  assert.equal(hit1.matched, true);
  assert.equal(hit1.turnover, true);
  assert.equal(hit1.factional, true);
  assert.equal(hit1.category, 'turnover_and_factional');

  const benignVision = classifyEliteCohesionArticle({
    title: 'ZDF community initiatives reinforce Vision 2030 goals',
    text: 'Cabinet ministers praised infrastructure progress under Vision 2030 national strategy.',
  });
  assert.equal(benignVision.matched, false);

  const sportsFalsePos = classifyEliteCohesionArticle({
    title: 'Dynamos coach sacked after Premier League football defeat',
    text: 'Sports Minister commented on football administration.',
  });
  assert.equal(sportsFalsePos.matched, false);
});

test('parseGdeltZimbabweDailyCsv extracts intra-state GOV<->GOV and GOV<->MIL conflict events', () => {
  const makeRow = (a1c, a1t, a2c, a2t, root, geo) => {
    const cols = new Array(58).fill('');
    cols[7] = a1c;
    cols[12] = a1t;
    cols[17] = a2c;
    cols[22] = a2t;
    cols[28] = root;
    cols[30] = '-4.5';
    cols[31] = '10';
    cols[34] = '-2.1';
    cols[51] = geo;
    return cols.join('\t');
  };
  const csv = [
    makeRow('ZWE', 'GOV', 'ZWE', 'MIL', '13', 'ZI'),
    makeRow('ZWE', 'GOV', 'ZWE', 'GOV', '04', 'ZI'),
    makeRow('ZWE', 'CVL', 'ZWE', 'GOV', '14', 'ZI'),
  ].join('\n');

  const parsed = parseGdeltZimbabweDailyCsv(csv, '2026-12-10');
  assert.equal(parsed.total_events, 3);
  assert.equal(parsed.protest_events, 1);
  assert.equal(parsed.intra_state_elite_events, 2);
  assert.equal(parsed.intra_state_conflict_events, 1);
});

test('buildMonthlyEliteFrictionSeries & buildEliteCohesionForecastTarget compute normalized rates, Brier score, and null-preserved epistemic boundary', () => {
  const rows = [];
  let yr = 2022;
  let mo = 1;
  for (let m = 0; m < 40; m++) {
    const period = `${yr}-${String(mo).padStart(2, '0')}`;
    const hits = (m % 2 === 0) ? 4 : 1;
    for (let i = 0; i < 60; i++) {
      rows.push({
        period,
        title: i < hits ? 'ZANU-PF Politburo succession rift widens over CAB 3' : 'Zimbabwe agriculture harvest update',
        text: i < hits ? 'Cabinet reshuffle rumors grow amid factional infighting.' : 'Farmers deliver grain.',
        source: 'Test Paper',
        url: 'https://example.org/article',
      });
    }
    mo++;
    if (mo > 12) { mo = 1; yr++; }
  }

  const monthly = buildMonthlyEliteFrictionSeries(rows, { minArticlesPerMonth: 50 });
  assert.equal(monthly.measuredMonths, 40);
  assert.ok(monthly.latest && Number.isFinite(monthly.latest.friction_rate_per_1000));
  assert.ok(monthly.recentTurnoverAndFractureLedger.length > 0);

  const fc = buildEliteCohesionForecastTarget(monthly);
  assert.equal(fc.id, 'd1_elite_friction');
  assert.equal(fc.observedMonths, 40);
  assert.ok(['validated_candidate', 'baseline_only'].includes(fc.status));
  assert.ok(fc.forecast && Number.isFinite(fc.forecast.value));
  assert.ok(Number.isFinite(fc.backtest.walkforwardBrierScore));

  const gdeltSum = summarizeGdeltIntraStateEliteEvents([
    { date: '2026-12-09', intra_state_elite_events: 4, intra_state_conflict_events: 1 },
    { date: '2026-12-10', intra_state_elite_events: 3, intra_state_conflict_events: 2 },
  ]);
  assert.equal(gdeltSum.taggedDays, 2);
  assert.equal(gdeltSum.trailing14dConflictEvents, 3);

  const full = buildObservableEliteCohesionReport({ gdeltSeries: [] });
  assert.equal(full.epistemic_boundary.closed_door_factional_alignment, null);
});
