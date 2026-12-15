import test from 'node:test';
import assert from 'node:assert/strict';

import {
  EPU_CATEGORY_DEFINITIONS,
  computeCategoricalEpuFromRows,
  compareEpuCategories,
  formatCategoricalEpuCsv,
} from '../src/lib/epu-categorical-engine.js';

function buildSyntheticMonth(period, specs) {
  const rows = [];
  let idx = 0;
  for (const spec of specs) {
    for (let i = 0; i < spec.count; i += 1) {
      idx += 1;
      rows.push({
        source: idx % 2 === 0 ? 'The Herald' : 'NewsDay',
        period,
        title: spec.title,
        text: spec.text || spec.title,
        is_epu: spec.is_epu,
      });
    }
  }
  return rows;
}

test('computeCategoricalEpuFromRows scores all 7 BBD categories + overall, standardizes mean=100, and preserves sparse months as null', () => {
  const rows = [
    // Sparse month (only 3 articles < 20) -> must be preserved as null, never imputed
    ...buildSyntheticMonth('2025-12', [
      { count: 3, is_epu: 1, title: 'RBZ monetary policy and ZiG exchange rate uncertainty' },
    ]),
    // Measured month 1 (25 articles)
    ...buildSyntheticMonth('2026-01', [
      { count: 15, is_epu: 0, title: 'Local football league match preview in Harare' },
      { count: 3, is_epu: 1, title: 'RBZ raises bank policy rate amid monetary policy uncertainty' },
      { count: 2, is_epu: 1, title: 'Treasury national budget deficit and ZIMRA tax policy concerns' },
      { count: 2, is_epu: 1, title: 'ZiG exchange rate volatility and parallel market premium fears' },
      { count: 1, is_epu: 1, title: 'Customs and excise tariff dispute slows SADC trade policy' },
      { count: 1, is_epu: 1, title: 'ZIDA foreign direct investment uncertainty over mining royalties' },
      { count: 1, is_epu: 1, title: 'Statutory Instrument gazetted creating regulatory compliance uncertainty' },
    ]),
    // Measured month 2 (25 articles): spike in Political & Exchange Rate uncertainty
    ...buildSyntheticMonth('2026-02', [
      { count: 10, is_epu: 0, title: 'Cricket match update from Bulawayo' },
      { count: 6, is_epu: 1, title: 'Constitution amendment and succession political uncertainty pressures ZiG exchange rate' },
      { count: 4, is_epu: 1, title: 'Parallel market forex shortage and RBZ currency devaluation crisis' },
      { count: 2, is_epu: 1, title: 'Treasury fiscal policy and public debt austerity concerns' },
      { count: 1, is_epu: 1, title: 'Import ban and export retention trade policy shock' },
      { count: 1, is_epu: 1, title: 'Investor confidence hit by indigenisation and capital repatriation fears' },
      { count: 1, is_epu: 1, title: 'ZERA and POTRAZ regulatory directive raises compliance uncertainty' },
    ]),
    // Measured month 3 (25 articles): moderate political + exchange rate
    ...buildSyntheticMonth('2026-03', [
      { count: 16, is_epu: 0, title: 'Regional music festival highlights' },
      { count: 3, is_epu: 1, title: 'Elections and cabinet reshuffle political risk hits forex exchange rate' },
      { count: 3, is_epu: 1, title: 'RBZ monetary policy liquidity tightening and repo rate review' },
      { count: 3, is_epu: 1, title: 'Finance Bill VAT and IMTT fiscal uncertainty debate' },
    ]),
  ];

  const report = computeCategoricalEpuFromRows(rows, { minMonthArticles: 20 });
  assert.equal(report.available, true);
  assert.equal(report.categories.length, 8);
  assert.equal(EPU_CATEGORY_DEFINITIONS.length, 8);
  assert.equal(report.measuredMonths, 3);

  const sparse = report.monthly.find((m) => m.period === '2025-12');
  assert.equal(sparse.is_measured, false);
  assert.equal(sparse.indices.overall, null);
  assert.equal(sparse.indices.monetary, null);

  // Mean across measured months for every populated category must equal ~100
  const measured = report.monthly.filter((m) => m.is_measured);
  for (const catId of ['overall', 'monetary', 'fiscal', 'exchange_rate', 'political']) {
    const mean = measured.reduce((s, m) => s + m.indices[catId], 0) / measured.length;
    assert.ok(Math.abs(mean - 100) < 0.25, `Expected ${catId} mean ~100, got ${mean}`);
  }

  // Pairwise comparison: Political vs Exchange Rate
  const comp = compareEpuCategories(report, 'political', 'exchange_rate');
  assert.equal(comp.seriesA.id, 'political');
  assert.equal(comp.seriesB.id, 'exchange_rate');
  assert.equal(comp.sameMonthObservations, 3);
  assert.ok(comp.sameMonthCorrelation > 0.8, `Expected strong positive co-movement, got ${comp.sameMonthCorrelation}`);
  assert.equal(comp.peakJointMonth.period, '2026-02');

  // Formula-safe CSV export for a researcher's selected pair
  const pairCsv = formatCategoricalEpuCsv(report, ['political', 'exchange_rate']);
  const lines = pairCsv.trim().split('\n');
  assert.equal(lines[0], 'period,total_articles,epu_articles,political_index,exchange_rate_index,political_count,exchange_rate_count');
  // Sparse month excluded from measured CSV rows -> 1 header + 3 measured rows
  assert.equal(lines.length, 4);
  assert.ok(lines[2].startsWith('2026-02,25,15,'));
});
