#!/usr/bin/env node

/**
 * Bayesian Posterior Threshold Tuning Diagnostic
 * 
 * This tool analyzes your historical social feed data to recommend
 * optimal THRESHOLDS for the computeBayesianPosterior function.
 * 
 * Usage:
 *   node bayesian-tuning-diagnostic.js
 *   
 * Or integrate into your telemetry collection:
 *   const diagnostic = require('./bayesian-tuning-diagnostic.js');
 *   const report = diagnostic.analyzeThresholds(telemetryData);
 */

function analyzeThresholds(telemetryDataPoints) {
  if (!Array.isArray(telemetryDataPoints) || telemetryDataPoints.length === 0) {
    console.error('❌ No telemetry data provided');
    return null;
  }

  const volumes = telemetryDataPoints.map(d => d.socialVolume || 0).filter(v => v > 0);
  const engagements = telemetryDataPoints.map(d => d.engagementScore || 0).filter(e => e > 0);

  if (volumes.length === 0 || engagements.length === 0) {
    console.error('❌ Insufficient data: no volumes or engagements found');
    return null;
  }

  // Calculate percentiles
  const sortAsc = (arr) => [...arr].sort((a, b) => a - b);
  const percentile = (arr, p) => {
    const sorted = sortAsc(arr);
    const idx = Math.ceil((p / 100) * sorted.length) - 1;
    return sorted[Math.max(0, idx)];
  };

  const volSorted = sortAsc(volumes);
  const engSorted = sortAsc(engagements);

  const volP25 = percentile(volumes, 25);
  const volP50 = percentile(volumes, 50);
  const volP75 = percentile(volumes, 75);
  const volP95 = percentile(volumes, 95);

  const engP25 = percentile(engagements, 25);
  const engP50 = percentile(engagements, 50);
  const engP75 = percentile(engagements, 75);
  const engP95 = percentile(engagements, 95);

  // Recommended thresholds based on percentile analysis
  const recommendedThresholds = {
    VOL_LOW: Math.round(volP25),
    VOL_MODERATE: Math.round(volP50),
    VOL_HIGH: Math.round(volP75),
    ENG_LOW: Math.round(engP25),
    ENG_MODERATE: Math.round(engP50),
    ENG_HIGH: Math.round(engP75),
  };

  // Current defaults
  const defaultThresholds = {
    VOL_LOW: 25,
    VOL_MODERATE: 50,
    VOL_HIGH: 80,
    ENG_LOW: 400,
    ENG_MODERATE: 800,
    ENG_HIGH: 1200,
  };

  // Analysis
  const report = {
    dataPoints: telemetryDataPoints.length,
    volumeStats: {
      min: Math.min(...volumes),
      max: Math.max(...volumes),
      mean: (volumes.reduce((a, b) => a + b, 0) / volumes.length).toFixed(2),
      median: volP50,
      p25: volP25,
      p75: volP75,
      p95: volP95,
    },
    engagementStats: {
      min: Math.min(...engagements),
      max: Math.max(...engagements),
      mean: (engagements.reduce((a, b) => a + b, 0) / engagements.length).toFixed(2),
      median: engP50,
      p25: engP25,
      p75: engP75,
      p95: engP95,
    },
    defaultThresholds,
    recommendedThresholds,
    changes: {
      VOL_LOW: recommendedThresholds.VOL_LOW !== defaultThresholds.VOL_LOW,
      VOL_MODERATE: recommendedThresholds.VOL_MODERATE !== defaultThresholds.VOL_MODERATE,
      VOL_HIGH: recommendedThresholds.VOL_HIGH !== defaultThresholds.VOL_HIGH,
      ENG_LOW: recommendedThresholds.ENG_LOW !== defaultThresholds.ENG_LOW,
      ENG_MODERATE: recommendedThresholds.ENG_MODERATE !== defaultThresholds.ENG_MODERATE,
      ENG_HIGH: recommendedThresholds.ENG_HIGH !== defaultThresholds.ENG_HIGH,
    },
  };

  return report;
}

function printReport(report) {
  if (!report) return;

  console.log('\n╔════════════════════════════════════════════════════════════════╗');
  console.log('║   BAYESIAN POSTERIOR THRESHOLD TUNING DIAGNOSTIC REPORT        ║');
  console.log('╚════════════════════════════════════════════════════════════════╝\n');

  console.log(`📊 Data Analysis: ${report.dataPoints} telemetry data points\n`);

  // Volume Statistics
  console.log('📈 SOCIAL VOLUME STATISTICS:');
  console.log('  ├─ Min:     ', report.volumeStats.min);
  console.log('  ├─ P25:     ', report.volumeStats.p25, '(25th percentile)');
  console.log('  ├─ Median:  ', report.volumeStats.median);
  console.log('  ├─ P75:     ', report.volumeStats.p75, '(75th percentile)');
  console.log('  ├─ P95:     ', report.volumeStats.p95, '(95th percentile)');
  console.log('  ├─ Mean:    ', report.volumeStats.mean);
  console.log('  └─ Max:     ', report.volumeStats.max);

  // Engagement Statistics
  console.log('\n📊 ENGAGEMENT SCORE STATISTICS:');
  console.log('  ├─ Min:     ', report.engagementStats.min);
  console.log('  ├─ P25:     ', report.engagementStats.p25, '(25th percentile)');
  console.log('  ├─ Median:  ', report.engagementStats.median);
  console.log('  ├─ P75:     ', report.engagementStats.p75, '(75th percentile)');
  console.log('  ├─ P95:     ', report.engagementStats.p95, '(95th percentile)');
  console.log('  ├─ Mean:    ', report.engagementStats.mean);
  console.log('  └─ Max:     ', report.engagementStats.max);

  // Threshold Comparison
  console.log('\n⚙️  THRESHOLD COMPARISON:\n');
  console.log('  VOLUME THRESHOLDS:');
  console.log('  ┌─ VOL_LOW');
  console.log(`  │  Current:      ${report.defaultThresholds.VOL_LOW}`);
  console.log(`  │  Recommended:  ${report.recommendedThresholds.VOL_LOW} ${report.changes.VOL_LOW ? '⚠️  CHANGE' : '✓ OK'}`);
  console.log('  │');
  console.log('  ├─ VOL_MODERATE');
  console.log(`  │  Current:      ${report.defaultThresholds.VOL_MODERATE}`);
  console.log(`  │  Recommended:  ${report.recommendedThresholds.VOL_MODERATE} ${report.changes.VOL_MODERATE ? '⚠️  CHANGE' : '✓ OK'}`);
  console.log('  │');
  console.log('  └─ VOL_HIGH (crisis threshold)');
  console.log(`     Current:      ${report.defaultThresholds.VOL_HIGH}`);
  console.log(`     Recommended:  ${report.recommendedThresholds.VOL_HIGH} ${report.changes.VOL_HIGH ? '⚠️  CHANGE' : '✓ OK'}`);

  console.log('\n  ENGAGEMENT THRESHOLDS:');
  console.log('  ┌─ ENG_LOW');
  console.log(`  │  Current:      ${report.defaultThresholds.ENG_LOW}`);
  console.log(`  │  Recommended:  ${report.recommendedThresholds.ENG_LOW} ${report.changes.ENG_LOW ? '⚠️  CHANGE' : '✓ OK'}`);
  console.log('  │');
  console.log('  ├─ ENG_MODERATE');
  console.log(`  │  Current:      ${report.defaultThresholds.ENG_MODERATE}`);
  console.log(`  │  Recommended:  ${report.recommendedThresholds.ENG_MODERATE} ${report.changes.ENG_MODERATE ? '⚠️  CHANGE' : '✓ OK'}`);
  console.log('  │');
  console.log('  └─ ENG_HIGH (crisis threshold)');
  console.log(`     Current:      ${report.defaultThresholds.ENG_HIGH}`);
  console.log(`     Recommended:  ${report.recommendedThresholds.ENG_HIGH} ${report.changes.ENG_HIGH ? '⚠️  CHANGE' : '✓ OK'}`);

  // Recommendation
  const hasChanges = Object.values(report.changes).some(c => c);
  console.log('\n📋 RECOMMENDATION:');
  if (hasChanges) {
    console.log('  ⚠️  THRESHOLDS MAY NEED ADJUSTMENT');
    console.log('\n  Suggested configuration for server.js (line 2341):');
    console.log('  ```javascript');
    console.log('  const THRESHOLDS = {');
    console.log(`    VOL_LOW: ${report.recommendedThresholds.VOL_LOW},`);
    console.log(`    VOL_MODERATE: ${report.recommendedThresholds.VOL_MODERATE},`);
    console.log(`    VOL_HIGH: ${report.recommendedThresholds.VOL_HIGH},`);
    console.log(`    ENG_LOW: ${report.recommendedThresholds.ENG_LOW},`);
    console.log(`    ENG_MODERATE: ${report.recommendedThresholds.ENG_MODERATE},`);
    console.log(`    ENG_HIGH: ${report.recommendedThresholds.ENG_HIGH},`);
    console.log('  };');
    console.log('  ```');
  } else {
    console.log('  ✅ DEFAULT THRESHOLDS ARE WELL-TUNED');
    console.log('  No changes recommended at this time.');
  }

  console.log('\n');
}

// Example usage for testing
function runDiagnostic() {
  // Sample data: 7 days of social feed monitoring
  const exampleData = [
    { socialVolume: 12, engagementScore: 180 },   // Day 1: Calm
    { socialVolume: 15, engagementScore: 220 },   // Day 2: Calm
    { socialVolume: 42, engagementScore: 650 },   // Day 3: Friction
    { socialVolume: 48, engagementScore: 720 },   // Day 4: Friction
    { socialVolume: 85, engagementScore: 1420 },  // Day 5: Acute event
    { socialVolume: 92, engagementScore: 1580 },  // Day 6: Acute event
    { socialVolume: 25, engagementScore: 350 },   // Day 7: Recovery
  ];

  const report = analyzeThresholds(exampleData);
  printReport(report);
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  runDiagnostic();
}

export {
  analyzeThresholds,
  printReport,
};
