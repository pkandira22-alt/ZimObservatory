/**
 * KUVHURA Observatory — Master Google Sheets Codebook & Working Document Definitions.
 *
 * Aligned verbatim with Sheet 1 ("Executive Summary & Framework Overview") of the user's
 * KUVHURA Google Sheets working document, plus full definitions for all Policy Administration,
 * 5-Tier Governance Hierarchy, 4W System Dynamics, Deterministic Problem Naming, Operating Units,
 * Provinces, Municipalities, and Research Pillar updates.
 */

import {
  MINISTRY_CATALOG,
  MINISTRY_OPERATING_UNITS,
  ZIM_MUNICIPALITIES_CATALOG,
  PROBLEM_TAXONOMY,
  getMinistryCluster,
} from '../../component_9_server_integration.js';

export const CODEBOOK_VERSION = 'codebook_v2026_12_10';

export const ANALYTICAL_PILLARS = Object.freeze([
  {
    code: 'PILLAR I',
    designation: 'Regime Durability Model (Φ)',
    framework: 'Autocratic Cohesion vs. Vulnerability',
    equation: 'Φ = (E * Pr * CL) / (AL * DB); Φ_adj = Φ * S_m',
    purpose: 'Computes a model-defined proxy ratio from rent extraction, patronage, coercive leverage, legitimacy, and remittance inputs; it is not a validated survival forecast.',
  },
  {
    code: 'PILLAR II',
    designation: 'Praxis Yield Model (Yp)',
    framework: 'Citizen Agency vs. Structural Captivity',
    equation: 'Yp = (R * A) / (P + I + C)',
    purpose: 'Produces a model output for agency-related inputs relative to friction; it is survey-informed only when sample requirements are met, not a measured citizen-efficiency rate.',
  },
  {
    code: 'PILLAR III',
    designation: 'Empirical Evidence & Audit Series',
    framework: 'Public Asset Theft & Impunity Tracking',
    equation: 'Longitudinal OAG Ledgers & Whistleblower Dossiers',
    purpose: 'Documents sovereign leakages ($2.08B+), repeat audit impunity (88.7%), and localized citizen extortion ($30.9K).',
  },
  {
    code: 'PILLAR IV',
    designation: 'Policy Administration & Multi-Tier Governance',
    framework: '5-Tier Zimbabwe State Hierarchy & 4W System Dynamics',
    equation: 'Z = (x - μ) / σ; Deterministic Empirical Problem Naming v1 (R1 / R2 / D1 / B1)',
    purpose: 'Tracks statutory directives, operating-unit execution, sub-national devolution, and evidence-grounded problem identification across 22 ministries, parastatals, 10 provinces, and 92 local authorities.',
  },
]);

export const SHEET_TAB_DEFINITIONS = Object.freeze([
  // Core Working Document Sheets (Sheets 1–10 from Executive Summary & Framework Overview)
  { tab: 'Executive Summary & Framework Overview', category: 'Sheet 1 · Base Working Document', unit: 'KPI scorecards & directory', purpose: 'Synthesis of observatory pillars (I–IV), structural predictors (IEFR, RSR, CLP), master KPI scorecards, and workbook navigation.' },
  { tab: 'Regime Durability Model Phi', category: 'Sheet 2 · Core Model', unit: 'Ratio (Φ, Φ_adj)', purpose: 'Mathematical model of autocratic survival, structural friction, and elite cohesion: Φ = (E * Pr * CL) / (AL * DB); Φ_adj = Φ * S_m.' },
  { tab: 'Realized Praxis Yield Model', category: 'Sheet 3 · Core Model', unit: 'Percentage / Yield (Yp)', purpose: 'Sociological model of citizen agency versus structural captivity: Yp = (R * A) / (P + I + C).' },
  { tab: 'Auditor-General Audit Series', category: 'Sheet 4 · Empirical Audit', unit: 'USD ($) / Percentage', purpose: 'Longitudinal audit of state financial leakages (2018–2027), recovery tracking, and weighted audit impunity rate.' },
  { tab: 'Whistleblower & Corruption Dossier', category: 'Sheet 5 · Field Evidence', unit: 'USD ($) / Incidents', purpose: 'Granular verified evidence of grassroots citizen extortion linked to Praxis parameters (P, I, C); never published publicly.' },
  { tab: 'Socio-Economic Sectoral Matrix', category: 'Sheet 6 · Sectoral Analysis', unit: 'Percentage / Yield', purpose: 'Comparative analysis of 5 core labor groups and livelihoods from Artisanal Miners to Civil Servants.' },
  { tab: 'AI Copilot & Policy Action Blueprints', category: 'Sheet 7 · Action Blueprints', unit: 'USD ($) / Triggers', purpose: 'Actionable countermeasures, mutual-aid strike fund sizing ($8.7M), early warning triggers, and statutory reform roadmaps.' },
  { tab: 'SocialTelemetry', category: 'Sheet 8 · Digital Telemetry', unit: 'Mentions / Velocity / Index', purpose: 'Chronological multi-vector event and digital telemetry tracking sentiment, narrative velocity, and polarization.' },
  { tab: 'Dual-Engine Telemetry', category: 'Sheet 9 · Longitudinal Risk', unit: 'Ratio / Model Output / Index', purpose: 'Bayesian posterior Phi, model-implied Markov crisis-state output, macro volatility, and FSI; outputs are not independently validated forecasts.' },
  { tab: 'Zimbabwe EPU Index', category: 'Sheet 10 · BBD-Inspired Estimate', unit: 'Normalized Index (Base 100)', purpose: 'KUVHURA local news-frequency estimate using a BBD-inspired method; not the official Baker-Bloom-Davis Zimbabwe series.' },

  // Live Synced Telemetry & Codebook Tabs (24 automated bridge tabs)
  { tab: 'Telemetry_Executive_Summary', category: 'Live Sync · Core Model', unit: 'index / ratio', purpose: 'Synced live values for E, Pr, CL, AL, DB and Praxis friction vector P, I, C.' },
  { tab: 'Telemetry_Regime_Durability', category: 'Live Sync · Core Model', unit: 'Ratio / Category', purpose: 'Synced Regime Durability Index (Phi) and systemic equilibrium regimeState.' },
  { tab: 'Telemetry_Phi_Praxis', category: 'Live Sync · Core Model', unit: 'Ratio / Yield', purpose: 'Paired modelled Phi and praxis-yield proxy; survey blending is withheld when field survey n < 5.' },
  { tab: 'Telemetry_EPU_Sample', category: 'Live Sync · EPU', unit: 'sample index / articles', purpose: 'Live Zimbabwe EPU RSS sample index, 3-month MA, alert flag, regime, and per-outlet article counts.' },
  { tab: 'Telemetry_Audit_Log', category: 'Live Sync · EPU', unit: 'articles', purpose: 'Per-outlet EPU article audit breakdown by scoring scope, origin type, and EPU flag.' },
  { tab: 'Telemetry_Pipeline_Health', category: 'Live Sync · Operations', unit: 'status / count / sec', purpose: 'Live availability status of every telemetry source and EPU collector run metrics.' },
  { tab: 'Telemetry_Social', category: 'Live Sync · Discourse', unit: 'posts', purpose: 'Public social post volume by source, political-economy hashtags, and total scanned posts.' },
  { tab: 'Telemetry_Dual_Engine', category: 'Live Sync · Dual-Engine', unit: 'Ratio / Model Output / Index', purpose: 'Daily synced model series: phi, FSI, Markov model output, social volume, Hansard & Treasury friction.' },
  { tab: 'Telemetry_Depth', category: 'Live Sync · Empirical Depth', unit: 'reported unit / index', purpose: 'Verified empirical depth records and stochastic smoothed streams with volatility regimes.' },
  { tab: 'Telemetry_Spatial', category: 'Live Sync · Provincial', unit: 'Ratio / Index / Counts', purpose: 'Provincial telemetry across all 10 Zimbabwe provinces (IEFR, RSR, CLP, socialMentions, landPortalMatches).' },
  { tab: 'Telemetry_Treasury', category: 'Live Sync · Oversight', unit: 'score (0-100) / portals', purpose: 'Ministry of Finance / ZimTreasury portal accessibility and fiscal transparency score (F_treas).' },
  { tab: 'Telemetry_Audit_Oversight', category: 'Live Sync · Oversight', unit: 'documents', purpose: 'Live public document counts from Office of the Auditor-General (OAG) PDF library and PRAZ portal.' },
  { tab: 'Telemetry_Land', category: 'Live Sync · Agrarian', unit: 'reported unit', purpose: 'Land Portal & agrarian tenure governance signals.' },
  { tab: 'Telemetry_Time_Series', category: 'Live Sync · Historical', unit: 'reported unit', purpose: 'Longitudinal macroeconomic, fiscal, and governance observations.' },
  { tab: 'Telemetry_Forecast', category: 'Live Sync · Forecast', unit: 'reported unit', purpose: 'Backtested out-of-sample forecast values and methods for GDP, inflation, gold, and core targets.' },
  { tab: 'Telemetry_Parliament', category: 'Live Sync · Oversight', unit: 'score (0-100) / portals', purpose: 'Parliament of Zimbabwe (ParlZim / Hansard) portal availability and oversight score (F_parl).' },
  { tab: 'Telemetry_Macro', category: 'Live Sync · Macro', unit: 'percent (%)', purpose: 'World Bank / verified baseline macroeconomic indicators (GDP Growth, Inflation, Debt/GNI).' },
  { tab: 'Telemetry_ZIMSTAT_Spatial', category: 'Live Sync · Sub-National', unit: 'reported unit', purpose: 'ZIMSTAT & ZimLAC sub-national spatial reports preserving null when no empirical quantity is reported.' },
  { tab: 'Telemetry_Policy_Admin', category: 'Live Sync · Policy Admin', unit: 'signals / count / sigma', purpose: 'Live 22-ministry statutory instrument, bill, and policy RSS counts, z-scores, anomalies, friction score, and blind spots.' },
  { tab: 'Telemetry_Policy_4W_Diagnosis', category: 'Live Sync · System Dynamics', unit: 'problems / stress_index / sigma', purpose: '4W (WHO/WHERE/WHAT/WHEN) diagnostic records, sector cluster stress scores, and R1/R2/D1 causal loop assignments.' },
  { tab: 'Telemetry_Policy_Named_Problems', category: 'Live Sync · Problem Naming', unit: 'signals / priority_score / pct', purpose: 'Live ranked empirical problems named by deterministic_empirical_problem_naming_v1 across Tier 1 (National) and active Ministries.' },
  { tab: 'Codebook_Elements_Units', category: 'Codebook · Master Dictionary', unit: 'definition', purpose: 'Master codebook defining every KUVHURA equation, parameter, unit, threshold, epistemic tag, loop code, research pillar & tab.' },
  { tab: 'Codebook_Ministries_Units', category: 'Codebook · State Hierarchy', unit: 'hierarchy', purpose: 'Complete institutional directory of all 22 Zimbabwe Ministries, 4 Sector Clusters, Operating Units/Parastatals, 10 Provinces & Councils.' },
  { tab: 'Codebook_Problem_Taxonomy', category: 'Codebook · Problem Rules', unit: 'taxonomy_rule', purpose: 'Complete definitions of all 17 empirical problem themes + 3 surge/blind-spot codes, causal loops, keywords & false-positive guards.' },
]);

export const ELEMENT_UNIT_DEFINITIONS = Object.freeze([
  // 1. Pillar I — Regime Durability Model (Φ) & Structural Predictors (Verbatim from Sheet 1 & Sheet 2)
  { group: 'Pillar I · Regime Durability', code: 'E', label: 'Rent Extraction Intensity', scale: 'Model Parameter', unit: 'index / parameter', target: 'Telemetry_Executive_Summary', definition: 'Numerator component in Φ = (E * Pr * CL) / (AL * DB); captures elite/state rent extraction across minerals, parastatals, and fiscal flows.' },
  { group: 'Pillar I · Regime Durability', code: 'Pr', label: 'Patronage Retention Efficiency', scale: 'Model Parameter', unit: 'index / parameter', target: 'Telemetry_Executive_Summary', definition: 'Numerator component in Φ = (E * Pr * CL) / (AL * DB); capacity to convert rents into elite coalition cohesion.' },
  { group: 'Pillar I · Regime Durability', code: 'CL', label: 'Coercive Leverage', scale: 'Model Parameter', unit: 'index / parameter', target: 'Telemetry_Executive_Summary', definition: 'Numerator component in Φ = (E * Pr * CL) / (AL * DB); structural security, legal, and administrative coercive leverage.' },
  { group: 'Pillar I · Regime Durability', code: 'AL', label: 'Administrative Legitimacy', scale: 'Model Parameter', unit: 'index / parameter', target: 'Telemetry_Executive_Summary', definition: 'Denominator component in Φ = (E * Pr * CL) / (AL * DB); institutional effectiveness and public legitimacy.' },
  { group: 'Pillar I · Regime Durability', code: 'DB', label: 'Diaspora Remittance Buffer', scale: 'Model Parameter', unit: 'index / parameter', target: 'Telemetry_Executive_Summary', definition: 'Denominator component in Φ = (E * Pr * CL) / (AL * DB); external household survival cushion dampening acute subsistence shocks.' },
  { group: 'Pillar I · Regime Durability', code: 'Phi (Φ)', label: 'Base Regime Durability Proxy', scale: '< 25 low / 25–60 intermediate / > 60 high (heuristic bands)', unit: 'Ratio', target: 'Telemetry_Regime_Durability', definition: 'Governing equation: Φ = (E * Pr * CL) / (AL * DB). The ratio and its model-defined bands are descriptive heuristics, not validated probabilities or forecasts of political outcomes.' },
  { group: 'Pillar I · Regime Durability', code: 'Phi_adj (Φ_adj)', label: 'Adjusted Regime Durability Proxy', scale: 'No independently validated outcome bands', unit: 'Ratio', target: 'Telemetry_Regime_Durability', definition: 'Proportional structural attenuation Φ_adj = Φ * (1 - dragFraction), where dragFraction ∈ [0.05, 0.40] scales with provincial IEFR, RSR, and CLP. The adjustment is a model proxy, not a forecast.' },
  { group: 'Pillar I · Regime Durability', code: 'IEFR', label: 'Informal Extraction Friction Ratio', scale: '< 1.00 (Sustainable Extraction)', unit: 'Ratio', target: 'Telemetry_Spatial', definition: 'Structural predictor measuring informal/extractive rent friction (> 1.00 signals severe extraction friction; grounded across all 10 provinces via FEWS NET IPC, mining feeds & ZACC cases).' },
  { group: 'Pillar I · Regime Durability', code: 'RSR', label: 'Resource Securitization Ratio', scale: '< 1.20 (Sovereign Control)', unit: 'Ratio', target: 'Telemetry_Spatial', definition: 'Structural predictor measuring enclave/concession securitization relative to sovereign fiscal control across Zimbabwe provinces.' },
  { group: 'Pillar I · Regime Durability', code: 'CLP', label: 'Coercive Logistical Penetration', scale: '< 0.40 (Demilitarized)', unit: 'Ratio / Index', target: 'Telemetry_Spatial', definition: 'Structural predictor quantifying territorial security embedding and coercive administrative penetration across provinces.' },

  // 2. Pillar II — Realized Praxis Yield Model (Yp) (Verbatim from Sheet 1 & Sheet 3)
  { group: 'Pillar II · Realized Praxis', code: 'R', label: 'Critical Reflection', scale: 'Survey / Dynamic Proxy (2.5–8.2)', unit: 'index / score', target: 'Telemetry_Phi_Praxis', definition: 'Recalibrated 2026-12-07: numerator in Yp = (R * A) / (P + I + C). Uses empirical field survey R when n > 0; otherwise dynamic proxy from civic autonomy discourse, diaspora buffer DB, and coercive headwind CL (replaces hardcoded 8.0).' },
  { group: 'Pillar II · Realized Praxis', code: 'A', label: 'Collective Action Capacity', scale: 'Survey / Proxy Parameter', unit: 'index / score', target: 'Telemetry_Phi_Praxis', definition: 'Numerator component in Yp = (R * A) / (P + I + C); organized capacity to convert consciousness into democratic contention.' },
  { group: 'Pillar II · Realized Praxis', code: 'P', label: 'Power Asymmetry Friction', scale: 'Friction Parameter', unit: 'index / score', target: 'Telemetry_Executive_Summary', definition: 'Denominator friction component in Yp = (R * A) / (P + I + C); institutional and economic power asymmetry.' },
  { group: 'Pillar II · Realized Praxis', code: 'I', label: 'Institutional Insulation / Influence Friction', scale: 'Friction Parameter', unit: 'index / score', target: 'Telemetry_Executive_Summary', definition: 'Denominator friction component in Yp = (R * A) / (P + I + C); state/media insulation against accountability.' },
  { group: 'Pillar II · Realized Praxis', code: 'C', label: 'Coercive Friction', scale: 'Friction Parameter', unit: 'index / score', target: 'Telemetry_Executive_Summary', definition: 'Denominator friction component in Yp = (R * A) / (P + I + C); personal, legal, and livelihood cost of resistance.' },
  { group: 'Pillar II · Praxis Model', code: 'Yp (praxis)', label: 'Praxis Yield Proxy / Survey-Based Estimate', scale: '50.0% corresponds to raw model ratio 1.0; not a measured efficiency rate', unit: 'Ratio / Saturation %', target: 'Telemetry_Phi_Praxis', definition: 'Raw model ratio Yp = (R * A) / (P + I + C) mapped to a bounded percentage via Yp% = [Yp / (Yp + 1)] * 100. This transformation does not make the result a direct citizen-level measurement.' },
  { group: 'Pillar II · Realized Praxis', code: 'survey_n_gate', label: 'Field Survey Minimum N Threshold', scale: 'n >= 5 responses', unit: 'responses', target: 'Form responses 1', definition: 'Epistemic & privacy safeguard: survey-driven model outputs are withheld (status = withheld_or_unavailable) when n < 5; private dossiers are never exported.' },

  // 3. Pillar III — Empirical Evidence, Audit, Macro, Dual-Engine & BBD EPU
  { group: 'Pillar III · Audit & Risk', code: 'OAG_Leakages', label: 'Cumulative OAG Leakages', scale: '< $100,000,000 benchmark', unit: 'USD ($)', target: 'Auditor-General Audit Series', definition: 'Documented sovereign financial leakages synthesized from longitudinal OAG audit series (2018–2027).' },
  { group: 'Pillar III · Audit & Risk', code: 'Audit_Impunity_Rate', label: 'Weighted Audit Impunity Rate', scale: '< 15.0% benchmark', unit: 'Percentage', target: 'Auditor-General Audit Series', definition: 'Share of OAG audit findings lacking completed recovery, sanction, or prosecution follow-through.' },
  { group: 'Pillar III · Audit & Risk', code: 'oag_pdfCount', label: 'OAG Live Audit Library PDFs', scale: 'Integer >= 0', unit: 'documents', target: 'Telemetry_Audit_Oversight', definition: 'Live count of public audit report PDFs reachable on the Office of the Auditor-General portal.' },
  { group: 'Pillar III · Audit & Risk', code: 'praz_noticeCount', label: 'PRAZ Live Procurement Notices', scale: 'Integer >= 0', unit: 'documents', target: 'Telemetry_Audit_Oversight', definition: 'Live count of public procurement notices reachable on the PRAZ portal.' },
  { group: 'Pillar III · Audit & Risk', code: 'F_treas', label: 'ZimTreasury Fiscal Transparency Score', scale: '0–100', unit: 'score (0-100)', target: 'Telemetry_Treasury', definition: 'Live accessibility and publication health score across 10 Ministry of Finance / ZimTreasury portals.' },
  { group: 'Pillar III · Audit & Risk', code: 'F_parl', label: 'ParlZim Legislative Oversight Score', scale: '0–100', unit: 'score (0-100)', target: 'Telemetry_Parliament', definition: 'Live accessibility score across 5 Parliament of Zimbabwe / Hansard oversight portals.' },
  { group: 'Pillar III · Audit & Risk', code: 'FSI', label: 'Fragility State Index', scale: '0–100', unit: 'Index', target: 'Telemetry_Dual_Engine', definition: 'Composite macro-structural fragility score paired with calibrated Bayesian posterior Phi on the Dual-Engine timeline.' },
  { group: 'Pillar III · Audit & Risk', code: 'Phi_bayes', label: 'Bayesian Posterior Durability (Multi-Platform)', scale: '5.0–95.0 (Hill-normalized)', unit: 'Index', target: 'Telemetry_Dual_Engine', definition: 'Recalibrated 2026-12-07: replaces legacy VOL_HIGH=80 saturation with multi-platform Hill scaling x/(x+mid), continuous tempered likelihood P(E|Crisis) ∈ [0.32, 0.74], damped step (0.55), and 18% macro/structural anchor pull.' },
  { group: 'Pillar III · Audit & Risk', code: 'markov_crisis_prob', label: 'Markov Model-Implied Crisis-State Output', scale: '3.0%–92.0% (shock-conditioned model output)', unit: 'Model output (%)', target: 'Telemetry_Dual_Engine', definition: 'One-step output from a row-stochastic 3-state transition matrix conditioned on macro volatility, social/press signal intensity, structural Phi, Hansard, and Treasury friction. It is not a validated probability of an actual political crisis.' },
  { group: 'Pillar III · Audit & Risk', code: 'EPU_t', label: 'KUVHURA Zimbabwe EPU Estimate (BBD-inspired)', scale: 'Local normalized estimate (baseline/calibration status reported separately)', unit: 'Normalized Index', target: 'Telemetry_EPU_Sample', definition: 'KUVHURA local news-frequency estimate inspired by Baker-Bloom-Davis methodology; it is not the official BBD Zimbabwe series. Levels and alert bands depend on local source coverage and calibration.' },
  { group: 'Pillar III · Audit & Risk', code: 'GDP_Growth', label: 'Real GDP Annual Growth', scale: 'Annual %', unit: 'Percent (%)', target: 'Telemetry_Macro', definition: 'Annual real GDP growth rate from live IMF DataMapper / World Bank APIs.' },
  { group: 'Pillar III · Audit & Risk', code: 'Inflation', label: 'Consumer Price Inflation', scale: 'Annual %', unit: 'Percent (%)', target: 'Telemetry_Macro', definition: 'Annual CPI inflation rate from live IMF DataMapper / World Bank APIs.' },
  { group: 'Pillar III · Audit & Risk', code: 'Debt_GNI', label: 'External Debt Stocks to GNI', scale: '>= 0%', unit: 'Percent (%)', target: 'Telemetry_Macro', definition: 'Total external debt stock as a percentage of Gross National Income (World Bank live API).' },
  { group: 'Pillar III · Audit & Risk', code: 'Remittances_USD_M', label: 'Diaspora Remittances Received', scale: 'USD Millions', unit: 'USD M', target: 'Telemetry_Macro', definition: 'Personal remittances received (World Bank BX.TRF.PWKR.CD.DT; $3,509.9M live) driving DB decoupling.' },
  { group: 'Pillar III · Audit & Risk', code: 'RBZ_Policy_Rate_Pct', label: 'RBZ Bank Policy Rate', scale: 'Annual %', unit: 'Percent (%)', target: 'Telemetry_Macro', definition: 'Reserve Bank of Zimbabwe monetary policy rate (27.5% live MPC rate) tracked in macro & timeline stress proxies.' },
  { group: 'Calibration Log · 2026-12-07', code: 'CAL_2026_12_07_BAYES', label: 'Recalibration #1 — Multi-Platform Bayesian Phi_bayes', scale: 'Before: 5.0 floor -> After: 64.56 live', unit: 'Calibration Note', target: 'Telemetry_Dual_Engine', definition: 'Replaced VOL_HIGH=80 step saturation with Hill scaling (~220 posts/platform midpoint), continuous likelihoods, neutral zero-article RSS handling, and macro+structural anchoring.' },
  { group: 'Calibration Log · 2026-12-07', code: 'CAL_2026_12_07_PROVINCIAL', label: 'Recalibration #2 — Proportional adjustedPhi & Bounded Praxis Yield', scale: 'Before: 5.0 / 99.9% -> After: 11.05 / 53.7%', unit: 'Calibration Note', target: 'Telemetry_Phi_Praxis', definition: 'Switched adjustedPhi from flat subtraction to proportional attenuation (5–40% drag), replaced static R=8.0 with dynamic civic/macro proxy (5.78), and applied Michaelis-Menten saturation Yp/(Yp+1)*100.' },
  { group: 'Calibration Log · 2026-12-07', code: 'CAL_2026_12_07_MARKOV', label: 'Recalibration #3 — Stress-Conditioned Markov Matrix', scale: 'Before: ~25.03% lock -> After: 12.46%–38.02% dynamic', unit: 'Calibration Note', target: 'Telemetry_Dual_Engine', definition: 'Removed hardcoded 0.5 middle-state weight and conditioned transition rows on live macro stress, social/press intensity, structural Phi, Hansard, and Treasury friction.' },
  { group: 'Calibration Log · 2026-12-07', code: 'CAL_2026_12_07_REAL_DATA', label: 'Real-Data Upgrade — 5 Live Empirical Ingestors', scale: '0 synthetic seeds remaining', unit: 'Pipeline Upgrade', target: 'Telemetry_Pipeline_Health', definition: 'Replaced baseline backfills across 30-day timeline (empirical daily press + IMF/WB/RBZ), corruption ledger (30 live ZACC/OAG/court cases), 10 provinces (199 live FEWS NET IPC rows), mineral/spatial feeds, and live macro APIs.' },

  // 4. Pillar IV — Policy Administration, Spatio-Temporal Anomalies & 4W System Dynamics (Today's Core Updates)
  { group: 'Pillar IV · Policy Admin', code: 'trackedSignals', label: 'Tracked Statutory & Policy Signals', scale: 'Integer >= 0', unit: 'signals', target: 'Telemetry_Policy_Admin', definition: 'Deduplicated live count across Veritas SIs/Bills plus resilient Zimbabwe policy RSS feeds (AllAfrica, Pindula, OpenParlyZW, CITE, 263Chat, Google News ZW, Bing News ZW).' },
  { group: 'Pillar IV · Policy Admin', code: 'ministryCount', label: 'Catalogued Zimbabwe Ministries', scale: '22 Portfolios + Cross-Ministry', unit: 'ministries', target: 'Telemetry_Policy_Admin', definition: 'Complete coverage of Zimbabwe Cabinet ministries organized into 4 Sector Clusters.' },
  { group: 'Pillar IV · Policy Admin', code: 'activeMinistries', label: 'Active Ministries in Live Window', scale: '0–23', unit: 'ministries', target: 'Telemetry_Policy_Admin', definition: 'Count of ministry portfolios registering >= 1 verified empirical statutory/policy signal in the live ingestion window.' },
  { group: 'Pillar IV · Policy Admin', code: 'z_score', label: 'Spatio-Temporal Directive Z-Score', scale: 'Z = (x - μ) / σ', unit: 'sigma', target: 'Telemetry_Policy_Admin', definition: 'Standardized deviation of a ministry directive count from its peer mean μ and standard deviation σ.' },
  { group: 'Pillar IV · Policy Admin', code: 'zThreshold', label: 'Anomaly Detection Cutoff', scale: '0.5–4.0 (default 1.5σ)', unit: 'sigma', target: 'Telemetry_Policy_Admin', definition: 'Configurable threshold above which a ministry triggers anomaly_flag = true and a STATUTORY_SURGE_ANOMALY problem card.' },
  { group: 'Pillar IV · Policy Admin', code: 'anomaly_flag', label: 'Statistical Directive Surge Flag', scale: 'TRUE / FALSE', unit: 'boolean', target: 'Telemetry_Policy_Admin', definition: 'TRUE when |z_score| >= zThreshold, flagging abnormal concentration of statutory or policy directives.' },
  { group: 'Pillar IV · Policy Admin', code: 'missing_data_flag', label: 'Statutory Reporting Blind Spot Flag', scale: 'TRUE / FALSE', unit: 'boolean', target: 'Telemetry_Policy_Admin', definition: 'TRUE when a required Treasury devolution or OAG local authority audit series has no published empirical value (null preserved; never fabricated).' },
  { group: 'Pillar IV · Policy Admin', code: 'frictionScore', label: 'Cross-Ministry Policy Friction Score', scale: '0.0–10.0', unit: 'score', target: 'Telemetry_Policy_Admin', definition: 'Composite administrative friction score combining active directive anomalies, statutory volume, and reporting blind spots.' },
  { group: 'Pillar IV · Policy Admin', code: 'frictionRegime', label: 'Policy Friction Regime', scale: 'LOW / MODERATE / ELEVATED / CRITICAL', unit: 'regime', target: 'Telemetry_Policy_Admin', definition: 'Qualitative administrative friction regime mapped from frictionScore.' },
  { group: 'Pillar IV · Policy Admin', code: 'stressScore', label: 'Sector Cluster Stress Index', scale: '0–100', unit: 'stress_index', target: 'Telemetry_Policy_4W_Diagnosis', definition: 'Aggregated System Dynamics stress score per ministry cluster combining anomalies, blind spots, and directive volume.' },
  { group: 'Pillar IV · Policy Admin', code: '4W_Framework', label: '4W Problem Decomposition Tuple', scale: 'WHO · WHERE · WHAT · WHEN', unit: 'structured_tuple', target: 'Telemetry_Policy_4W_Diagnosis', definition: 'Deterministic governance decomposition into Responsible Actor (WHO), Geography (WHERE), Signal/Gap (WHAT), and Time Span (WHEN).' },

  // 5. 5-Tier Multi-Level Governance Hierarchy
  { group: '5-Tier Hierarchy', code: 'Tier_1', label: 'National & Sector Cluster Scope', scale: '22 Ministries / 4 Clusters', unit: 'tier', target: 'Codebook_Ministries_Units', definition: 'Front-level surveillance across Governance/Law/Security, Fiscal & Economic, Social Services, and Infrastructure & Resources.' },
  { group: '5-Tier Hierarchy', code: 'Tier_2', label: 'Ministry Portfolio Scope', scale: 'Individual Ministry', unit: 'tier', target: 'Codebook_Ministries_Units', definition: 'Minister & Permanent Secretary mandate tracking, peer z-scores, and portfolio-specific statutory blind spots.' },
  { group: '5-Tier Hierarchy', code: 'Tier_3', label: 'Operating Unit & Parastatal Scope', scale: 'Directorates / Regulators / Utilities', unit: 'tier', target: 'Codebook_Ministries_Units', definition: 'Executing agencies (ZIMRA, RBZ, ZESA/ZETDC, NatPharm, ZINARA, PRAZ, ZIMSEC, etc.) with canonical alias resolution and unit-scoped blind spots.' },
  { group: '5-Tier Hierarchy', code: 'Tier_4', label: 'Provincial Affairs & Devolution Scope', scale: '10 Zimbabwe Provinces', unit: 'tier', target: 'Codebook_Ministries_Units', definition: 'Sub-national provincial aggregation linking Provincial Devolution Offices to constituent municipalities.' },
  { group: '5-Tier Hierarchy', code: 'Tier_5', label: 'Municipality & Local Authority Scope', scale: 'Cities, Towns, Local Boards, RDCs', unit: 'tier', target: 'Codebook_Ministries_Units', definition: 'Leaf-level council scrutiny (City of Harare, City of Bulawayo, Lupane Local Board, etc.) with targeted dual Google+Bing News corroboration.' },

  // 6. System Dynamics Causal Loops
  { group: 'System Dynamics', code: 'R1', label: 'Statutory, Fiscal & Legislative Escalation Loop', scale: 'Reinforcing Loop', unit: 'loop_code', target: 'Telemetry_Policy_4W_Diagnosis', definition: 'Reinforcing cycle where rapid SIs, tax/tariff churn, municipal curfews, or constitutional bills escalate compliance friction.' },
  { group: 'System Dynamics', code: 'R2', label: 'Service Delivery & Infrastructure Degradation Loop', scale: 'Reinforcing Loop', unit: 'loop_code', target: 'Telemetry_Policy_4W_Diagnosis', definition: 'Reinforcing operational strain in urban water/sewer, power grid, health supply, education, roads, mining, or environmental enforcement.' },
  { group: 'System Dynamics', code: 'D1', label: 'Fiscal & Audit Information-Delay Loop', scale: 'Ingestion / reporting gap heuristic', unit: 'loop_code', target: 'Telemetry_Policy_4W_Diagnosis', definition: 'Flags relevant fields not present in the structured ingested data; absence from the snapshot does not establish non-publication or a persistent oversight failure.' },
  { group: 'System Dynamics', code: 'B1', label: 'Observed Administrative Load Loop', scale: 'Baseline Monitoring Loop', unit: 'loop_code', target: 'Telemetry_Policy_4W_Diagnosis', definition: 'Baseline administrative activity classification when empirical signals exist without thematic or anomaly escalation.' },

  // 7. Deterministic Empirical Problem Identification & Naming Engine (Today's New Feature)
  { group: 'Problem Naming', code: 'problem_naming_method', label: 'Deterministic Empirical Problem Naming v1', scale: 'deterministic_empirical_problem_naming_v1', unit: 'methodology', target: 'Telemetry_Policy_Named_Problems', definition: 'Rule-based classifier using live SIs, policy RSS, z-score anomalies, and missing-data flags; applies publisher-suffix stripping, word-boundary matching, polysemy guards, and Tier 1 surge deduplication. Results depend on source coverage and matching rules.' },
  { group: 'Problem Naming', code: 'severity_CRITICAL', label: 'Severity Tier: CRITICAL', scale: 'count >= 10 OR |z| >= 2.5σ OR anomaly & >= 35% share', unit: 'severity', target: 'Telemetry_Policy_Named_Problems', definition: 'Highest empirical urgency tier requiring immediate institutional and oversight scrutiny.' },
  { group: 'Problem Naming', code: 'severity_HIGH', label: 'Severity Tier: HIGH', scale: 'count >= 4 OR >= 25% share OR missing-data flag OR 1.5σ <= |z| < 2.5σ', unit: 'severity', target: 'Telemetry_Policy_Named_Problems', definition: 'Rule-defined priority tier for signal concentration, a missing-data flag, or an anomaly; it does not independently confirm severity of a real-world outcome.' },
  { group: 'Problem Naming', code: 'severity_ELEVATED', label: 'Severity Tier: ELEVATED', scale: 'count >= 2 corroborated signals', unit: 'severity', target: 'Telemetry_Policy_Named_Problems', definition: 'Multi-signal corroborated governance problem active in the current window.' },
  { group: 'Problem Naming', code: 'severity_WATCH', label: 'Severity Tier: WATCH', scale: 'count = 1 signal', unit: 'severity', target: 'Telemetry_Policy_Named_Problems', definition: 'Early single-signal empirical observation logged for monitoring without over-claiming.' },
  { group: 'Problem Naming', code: 'priorityScore', label: 'Deterministic Problem Priority Score', scale: '40–115', unit: 'score', target: 'Telemetry_Policy_Named_Problems', definition: 'Deterministic ranking weight ordering directive surges (95+), statutory blind spots (86), and thematic clusters (50–100).' },
  { group: 'Problem Naming', code: 'sharePct', label: 'Active Tier Evidence Share', scale: '0–100%', unit: 'percent (%)', target: 'Telemetry_Policy_Named_Problems', definition: 'Percentage of matched empirical signals within the active tier slice attributable to a named problem.' },

  // 8. Epistemic Lineage Tags & 4 Research Pillars
  { group: 'Epistemic Lineage', code: 'Measured_Directly', label: 'Measured Directly', scale: 'Primary Official / Statutory', unit: 'lineage_tag', target: 'All Tabs', definition: 'Directly observed from a primary official/statutory source (Veritas Gazette, ZIMSTAT, World Bank API, OAG/PRAZ live count).' },
  { group: 'Epistemic Lineage', code: 'Proxy_Estimate', label: 'Proxy / Estimate', scale: 'Empirical RSS / Model Derived', unit: 'lineage_tag', target: 'All Tabs', definition: 'Empirically grounded proxy or model estimate derived from live news/social/structural feeds; explicitly labeled.' },
  { group: 'Epistemic Lineage', code: 'Reporting_Blind_Spot', label: 'Reporting / Ingestion Gap (Null Preserved)', scale: 'null (never fabricated)', unit: 'lineage_tag', target: 'Telemetry_Policy_Admin', definition: 'A required value was absent from the ingested structured snapshot; null is preserved, and publication status is not inferred.' },
  { group: 'Research Pillars', code: 'Research_Pillar_1', label: 'Policy Administration & Multi-Tier Governance', scale: '22 Ministries · 10 Provinces · 92 Councils', unit: 'research_pillar', target: 'Biography & Research Lens', definition: 'Tracks statutory directives, operating-unit execution, devolution accountability, 4W system dynamics, and deterministic problem naming.' },
  { group: 'Research Pillars', code: 'Research_Pillar_2', label: 'Quantitative Political Economy & 7-Cat EPU', scale: '7-Cat EPU · Realized Macro · OLS Lead-Lag', unit: 'research_pillar', target: 'Biography & Research Lens', definition: 'Measures 7-category policy uncertainty (Monetary, Fiscal, FX, Trade, Investment, Political, Regulatory) alongside realized Official/Parallel ZWG/USD, FX premium %, ZIMSTAT CPI, and commodities with user-selectable OLS lead-lag econometrics (observational, not causal proof).' },
  { group: 'Research Pillars', code: 'Research_Pillar_3', label: 'Institutional Auditing & Impunity', scale: 'OAG · PRAZ · ParlZim · Treasury', unit: 'research_pillar', target: 'Biography & Research Lens', definition: 'Compares Auditor-General findings, procurement exemptions, and repeat audit observations against remedial action.' },
  { group: 'Research Pillars', code: 'Research_Pillar_4', label: 'Civic Agency & D1 Elite Cohesion', scale: 'Freirean Praxis · P+I+C · 84m D1 Friction', unit: 'research_pillar', target: 'Biography & Research Lens', definition: 'Operationalizes reflection, organization, and collective agency (n >= 5 survey gate) alongside structural friction (P + I + C) and 84-month D1 observable elite friction, factional splits, and turnover (closed-door elite loyalty strictly [Null Preserved]).' },
]);

export const STRUCTURAL_PROBLEM_CODES = Object.freeze([
  {
    code: 'STATUTORY_SURGE_ANOMALY',
    title: 'Statistical Statutory / Policy Directive Surge',
    category: 'Statistical Surge (R1)',
    loopCode: 'R1',
    loopName: 'Statutory & Legislative Escalation Loop',
    keywords: ['|z_score| >= zThreshold (default 1.5σ)'],
    rootCauseHint: 'Ministry or cross-ministry directive volume significantly exceeds peer baseline, signaling acute legislative, fiscal, or enforcement pressure.',
  },
  {
    code: 'BLIND_SPOT_DEVOLUTION',
    title: 'Treasury Devolution Disbursement Data Not Ingested',
    category: 'Reporting / Ingestion Gap (D1)',
    loopCode: 'D1',
    loopName: 'Fiscal & Audit Information-Delay Loop',
    keywords: ['missing_data_flag = true (Treasury devolution transfer anchor)'],
    rootCauseHint: 'No structured Treasury devolution disbursement ratio is present in this snapshot; publication status is unknown. Scoped to Finance Ministry and Treasury/Devolution units (excluded from ZIMRA/RBZ).',
  },
  {
    code: 'BLIND_SPOT_OAG_AUDIT',
    title: 'OAG Local Authorities Audit Compliance Data Not Ingested',
    category: 'Reporting / Ingestion Gap (D1)',
    loopCode: 'D1',
    loopName: 'Fiscal & Audit Information-Delay Loop',
    keywords: ['missing_data_flag = true (OAG local authorities audit anchor)'],
    rootCauseHint: 'No structured OAG local authority compliance share is present in this snapshot; publication status is unknown. Scoped to Local Government, Urban/Rural Local Authorities directorates, Provinces, and Councils.',
  },
]);

export const ABBREVIATION_DEFINITIONS = Object.freeze([
  // Mathematical Symbols & Model Parameters
  { abbr: 'Φ (Phi)', fullName: 'Base Regime Durability Proxy', category: 'Model Symbol · Pillar I', unit: 'Ratio', definition: 'Governing equation Φ = (E * Pr * CL) / (AL * DB); descriptive model proxy with heuristic bands, not a validated forecast of political outcomes.', source: 'Sheet 1 & Sheet 2' },
  { abbr: 'Φ_adj', fullName: 'Adjusted Regime Durability Proxy', category: 'Model Symbol · Pillar I', unit: 'Ratio', definition: 'Governing equation Φ_adj = Φ * S_m; descriptive model proxy adjusted for structural extraction, securitization, and macro inputs, not a validated forecast.', source: 'Sheet 1, Sheet 2 & Sheet 9' },
  { abbr: 'S_m', fullName: 'Structural Modifier', category: 'Model Symbol · Pillar I', unit: 'Multiplier', definition: 'Composite structural drag modifier incorporating IEFR, RSR, CLP, and fiscal/macro vulnerability inside Φ_adj = Φ * S_m.', source: 'Sheet 2' },
  { abbr: 'E', fullName: 'Rent Extraction Intensity', category: 'Model Parameter · Pillar I', unit: 'Index / Parameter', definition: 'Numerator factor in Φ measuring elite/state rent extraction across minerals, parastatals, and fiscal flows.', source: 'Sheet 2 & Telemetry_Executive_Summary' },
  { abbr: 'Pr', fullName: 'Patronage Retention Efficiency', category: 'Model Parameter · Pillar I', unit: 'Index / Parameter', definition: 'Numerator factor in Φ measuring capacity to convert extracted rents into elite coalition cohesion.', source: 'Sheet 2 & Telemetry_Executive_Summary' },
  { abbr: 'CL', fullName: 'Coercive Leverage', category: 'Model Parameter · Pillar I', unit: 'Index / Parameter', definition: 'Numerator factor in Φ capturing security, legal, and administrative coercive capacity.', source: 'Sheet 2 & Telemetry_Executive_Summary' },
  { abbr: 'AL', fullName: 'Administrative Legitimacy', category: 'Model Parameter · Pillar I', unit: 'Index / Parameter', definition: 'Denominator factor in Φ measuring institutional delivery effectiveness and public legitimacy.', source: 'Sheet 2 & Telemetry_Executive_Summary' },
  { abbr: 'DB', fullName: 'Diaspora Remittance Buffer', category: 'Model Parameter · Pillar I', unit: 'Index / Parameter', definition: 'Denominator factor in Φ capturing external household survival remittances that cushion acute economic shocks.', source: 'Sheet 2 & Telemetry_Executive_Summary' },
  { abbr: 'Yp', fullName: 'Praxis Yield Proxy / Survey-Based Estimate', category: 'Model Symbol · Pillar II', unit: 'Percentage / Yield', definition: 'Governing equation Yp = (R * A) / (P + I + C); transformed model output. It is not a measured citizen-efficiency rate; survey-based blending is gated by minimum sample size.', source: 'Sheet 1 & Sheet 3' },
  { abbr: 'R', fullName: 'Critical Reflection', category: 'Model Parameter · Pillar II', unit: 'Index / Score', definition: 'Numerator factor in Yp measuring Freirean structural awareness of political-economy captivity.', source: 'Sheet 3 & Telemetry_Phi_Praxis' },
  { abbr: 'A', fullName: 'Collective Action Capacity', category: 'Model Parameter · Pillar II', unit: 'Index / Score', definition: 'Numerator factor in Yp measuring organized civic capacity to convert reflection into collective action.', source: 'Sheet 3 & Telemetry_Phi_Praxis' },
  { abbr: 'P', fullName: 'Power Asymmetry Friction', category: 'Model Parameter · Pillar II', unit: 'Index / Score', definition: 'Denominator friction term in Yp capturing institutional and economic power asymmetry.', source: 'Sheet 3 & Sheet 5' },
  { abbr: 'I', fullName: 'Institutional Insulation / Influence Friction', category: 'Model Parameter · Pillar II', unit: 'Index / Score', definition: 'Denominator friction term in Yp capturing state, legal, and media insulation against accountability.', source: 'Sheet 3 & Sheet 5' },
  { abbr: 'C', fullName: 'Coercive Friction', category: 'Model Parameter · Pillar II', unit: 'Index / Score', definition: 'Denominator friction term in Yp capturing personal, legal, and livelihood costs of civic resistance.', source: 'Sheet 3 & Sheet 5' },
  { abbr: 'μ (Mu)', fullName: 'Peer Group Arithmetic Mean', category: 'Statistical Symbol', unit: 'Signals / Count', definition: 'Mean directive count across peer ministries used to standardize spatio-temporal anomalies in Z = (x - μ) / σ.', source: 'Sheet 11 (Telemetry_Policy_Admin)' },
  { abbr: 'σ (Sigma)', fullName: 'Standard Deviation', category: 'Statistical Symbol', unit: 'Sigma', definition: 'Dispersion scale used in Z = (x - μ) / σ (default anomaly cutoff |z| >= 1.5σ) and BBD EPU outlet standardization Y_it = X_it / σ_i.', source: 'Sheet 10 & Sheet 11' },
  { abbr: 'Z (z_score)', fullName: 'Standardized Spatio-Temporal Z-Score', category: 'Statistical Symbol', unit: 'Sigma', definition: 'Z = (x - μ) / σ measuring how many standard deviations a ministry directive count lies above or below its peer baseline.', source: 'Sheet 11 (Telemetry_Policy_Admin)' },
  { abbr: 'X_it / Y_it / Z_t', fullName: 'BBD EPU Intermediate Series', category: 'Econometric Symbols', unit: 'Scaled / Standardized', definition: 'X_it = C_it / N_it (outlet EPU share), Y_it = X_it / σ_i (variance-standardized series), Z_t = MEAN(Y_it) across outlets.', source: 'Sheet 10 (Zimbabwe EPU Index)' },
  { abbr: 'C_it / N_it', fullName: 'EPU Matched vs. Total Outlet Articles', category: 'Econometric Symbols', unit: 'Articles', definition: 'C_it = count of articles in outlet i during month t matching E+P+U terms; N_it = total articles scanned in outlet i during month t.', source: 'Sheet 10 & EPU RSS Sample' },
  { abbr: 'n', fullName: 'Field Survey Sample Size', category: 'Epistemic Safeguard', unit: 'Responses', definition: 'Count of verified field survey responses; model outputs derived from survey responses are strictly withheld whenever n < 5.', source: 'Form responses 1 & Telemetry_Phi_Praxis' },

  // Core Indices, Ratios, Loops & Analytical Acronyms
  { abbr: 'IEFR', fullName: 'Informal Extraction Friction Ratio', category: 'Structural Predictor', unit: 'Ratio', definition: 'Measures informal/extractive rent friction (< 1.00 sustainable extraction; > 1.00 severe extraction friction across provinces).', source: 'Sheet 1 & Telemetry_Spatial' },
  { abbr: 'RSR', fullName: 'Resource Securitization Ratio', category: 'Structural Predictor', unit: 'Ratio', definition: 'Measures concession/enclave securitization relative to sovereign fiscal control (< 1.20 sovereign control benchmark).', source: 'Sheet 1 & Telemetry_Spatial' },
  { abbr: 'CLP', fullName: 'Coercive Logistical Penetration', category: 'Structural Predictor', unit: 'Ratio / Index', definition: 'Quantifies territorial security embedding and coercive administrative penetration (< 0.40 demilitarized benchmark).', source: 'Sheet 1 & Telemetry_Spatial' },
  { abbr: 'FSI', fullName: 'Fragility State Index', category: 'Macro-Risk Index', unit: 'Index (0–100)', definition: 'Composite macro-structural state fragility index tracked alongside Bayesian posterior Phi on the Dual-Engine timeline.', source: 'Sheet 9 (Dual-Engine Telemetry)' },
  { abbr: 'EPU / EPU_t', fullName: 'Economic Policy Uncertainty Index', category: 'Econometric Index', unit: 'Normalized Index (Base 100)', definition: 'News-based policy uncertainty index normalized to baseline mean = 100: EPU_t = Z_t * (100 / MEAN(Z_baseline)).', source: 'Sheet 10 & Telemetry_EPU_Sample' },
  { abbr: 'BBD', fullName: 'Baker, Bloom, and Davis Methodology', category: 'Methodology', unit: 'Econometric Standard', definition: 'News-frequency Economic Policy Uncertainty method (Baker, Bloom & Davis, 2016) used as inspiration for KUVHURA’s local estimate; not an official BBD Zimbabwe series.', source: 'Sheet 10 (KUVHURA EPU Estimate)' },
  { abbr: 'F_treas', fullName: 'ZimTreasury Fiscal Transparency Score', category: 'Oversight Index', unit: 'Score (0–100)', definition: 'Live accessibility and public disclosure health score across 10 Ministry of Finance / ZimTreasury portals.', source: 'Telemetry_Treasury' },
  { abbr: 'F_parl', fullName: 'ParlZim Legislative Oversight Score', category: 'Oversight Index', unit: 'Score (0–100)', definition: 'Live accessibility and publication score across 5 Parliament of Zimbabwe / Hansard oversight portals.', source: 'Telemetry_Parliament' },
  { abbr: '4W', fullName: 'WHO · WHERE · WHAT · WHEN Diagnostic Framework', category: 'Policy Analysis · Pillar IV', unit: 'Structured Tuple', definition: 'Deterministic governance problem decomposition mapping Responsible Actor (WHO), Geography (WHERE), Signal/Gap (WHAT), and Time Span (WHEN).', source: 'Sheet 12 (Telemetry_Policy_4W_Diagnosis)' },
  { abbr: 'R1', fullName: 'Reinforcing Loop 1 — Statutory & Legislative Escalation', category: 'System Dynamics Loop', unit: 'Loop Code', definition: 'Reinforcing cycle where rapid Statutory Instruments, tax/tariff churn, curfews, or constitutional bills escalate compliance friction.', source: 'Sheet 12 & Sheet 16' },
  { abbr: 'R2', fullName: 'Reinforcing Loop 2 — Service Delivery & Infrastructure Degradation', category: 'System Dynamics Loop', unit: 'Loop Code', definition: 'Reinforcing operational strain across municipal water/sewer, power grid, health supply, education, roads, mining, or environmental controls.', source: 'Sheet 12 & Sheet 16' },
  { abbr: 'D1', fullName: 'Delay Loop 1 — Fiscal & Audit Information / Ingestion Gap', category: 'System Dynamics Loop', unit: 'Loop Code', definition: 'Heuristic for fiscal and audit fields absent from structured ingested data; it does not establish that the information was unpublished or that an oversight failure is persistent.', source: 'Sheet 12 & Sheet 16' },
  { abbr: 'B1', fullName: 'Baseline Loop 1 — Observed Administrative Load', category: 'System Dynamics Loop', unit: 'Loop Code', definition: 'Baseline administrative monitoring classification when empirical signals exist without thematic escalation or statistical surge.', source: 'Sheet 12 & Sheet 16' },
  { abbr: 'KPI', fullName: 'Key Performance Indicator', category: 'Observatory Reporting', unit: 'Scorecard Metric', definition: 'Headline quantitative observatory metrics tracked in Section 2 of Sheet 1 and cross-linked to live telemetry tabs.', source: 'Sheet 1' },
  { abbr: 'MoM', fullName: 'Month-over-Month Change', category: 'Time Series Metric', unit: 'Percentage (%)', definition: 'Percentage change of an indicator relative to the immediately preceding calendar month.', source: 'Sheet 1 & Time Series' },
  { abbr: '3m MA', fullName: '3-Month Moving Average', category: 'Time Series Metric', unit: 'Smoothed Index', definition: 'Trailing 3-month arithmetic average used to smooth monthly EPU volatility.', source: 'Sheet 10 & Telemetry_EPU_Sample' },
  { abbr: 'SI', fullName: 'Statutory Instrument', category: 'Legislative Instrument', unit: 'Legal Notice', definition: 'Subordinate legislation gazetted by Zimbabwe Cabinet ministries under enabling Acts of Parliament and tracked via Veritas.', source: 'Sheet 11 (Telemetry_Policy_Admin)' },
  { abbr: 'H.B. / S.B.', fullName: 'House of Assembly Bill / Senate Bill', category: 'Legislative Instrument', unit: 'Bill Identifier', definition: 'Primary legislative bills introduced in Zimbabwe National Assembly (H.B.) or Senate (S.B.).', source: 'Sheet 11 (Telemetry_Policy_Admin)' },
  { abbr: 'RSS', fullName: 'Really Simple Syndication Feed', category: 'Data Ingestion', unit: 'Live XML Feed', definition: 'Structured live news/policy syndication streams ingested from Zimbabwe outlets and Veritas for empirical surveillance.', source: 'Sheet 10 & Sheet 11' },
  { abbr: 'GDP', fullName: 'Gross Domestic Product', category: 'Macroeconomic Indicator', unit: 'Annual % / USD', definition: 'Total annual economic output growth tracked via World Bank live API or verified baseline.', source: 'Telemetry_Macro' },
  { abbr: 'GNI', fullName: 'Gross National Income', category: 'Macroeconomic Indicator', unit: 'Ratio Denominator', definition: 'Aggregate national income used as the denominator in External Debt Stocks to GNI (Debt_GNI).', source: 'Telemetry_Macro' },
  { abbr: 'CPI', fullName: 'Consumer Price Index', category: 'Macroeconomic Indicator', unit: 'Annual %', definition: 'Headline measure of consumer price inflation tracked in macroeconomic telemetry.', source: 'Telemetry_Macro' },
  { abbr: 'ZiG', fullName: 'Zimbabwe Gold (Official Currency)', category: 'Monetary / Fiscal', unit: 'Currency', definition: 'Zimbabwe structured currency introduced by the Reserve Bank of Zimbabwe (RBZ); tracked in monetary and exchange-rate signals.', source: 'Codebook_Ministries_Units' },
  { abbr: 'IMTT', fullName: 'Intermediated Money Transfer Tax', category: 'Fiscal / Tax Policy', unit: 'Tax Levy (%)', definition: 'Statutory transaction tax on electronic financial transfers administered by ZIMRA under the Ministry of Finance.', source: 'Codebook_Ministries_Units' },
  { abbr: 'VAT / PAYE', fullName: 'Value Added Tax / Pay As You Earn', category: 'Fiscal / Tax Policy', unit: 'Tax Levy (%)', definition: 'Core consumption (VAT) and personal income withholding (PAYE) taxes administered by ZIMRA.', source: 'Codebook_Ministries_Units' },
  { abbr: 'NDS1 / NDS2', fullName: 'National Development Strategy 1 & 2', category: 'National Policy Plan', unit: '5-Year Framework', definition: 'Zimbabwe medium-term macroeconomic and public sector development blueprints coordinated by OPC and Treasury.', source: 'Codebook_Ministries_Units' },
  { abbr: 'SHA-256', fullName: 'Secure Hash Algorithm (256-bit)', category: 'Data Integrity', unit: 'Idempotent Row Key', definition: 'Deterministic cryptographic hash used to generate stable upsert keys so automated Sheets sync never duplicates rows.', source: 'Sheet 17 & Apps Script Bridge' },

  // Zimbabwe Constitutional, Oversight & Statistical Institutions
  { abbr: 'OPC', fullName: 'Office of the President and Cabinet', category: 'Executive Coordination', unit: 'Cross-Ministry', definition: 'Apex executive coordination body overseeing all 22 Cabinet ministries and cross-cutting national directives.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'OAG', fullName: 'Office of the Auditor-General (Zimbabwe)', category: 'Constitutional Oversight', unit: 'Audit Institution', definition: 'Supreme audit institution publishing appropriation, parastatal, and local authority audit reports tracked in Sheet 4 and Telemetry_Audit_Oversight.', source: 'Sheet 4, Sheet 11 & Sheet 17' },
  { abbr: 'PAC', fullName: 'Public Accounts Committee (Parliament)', category: 'Parliamentary Oversight', unit: 'Committee', definition: 'Parliamentary committee examining OAG audit findings, public financial leakages, and ministry remedial compliance.', source: 'Sheet 1 & Sheet 4' },
  { abbr: 'PLC', fullName: 'Parliamentary Legal Committee', category: 'Parliamentary Oversight', unit: 'Committee', definition: 'Constitutional committee scrutinizing Bills and Statutory Instruments for consistency with the Constitution of Zimbabwe.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'ParlZim', fullName: 'Parliament of Zimbabwe', category: 'Legislature', unit: 'Oversight Portal', definition: 'Bicameral national legislature (National Assembly & Senate) whose Hansard and bill portals feed F_parl.', source: 'Telemetry_Parliament' },
  { abbr: 'PRAZ', fullName: 'Procurement Regulatory Authority of Zimbabwe', category: 'Public Procurement', unit: 'Regulator', definition: 'Statutory regulator overseeing public tenders, procurement notices, and contract exemptions under the PPDPA.', source: 'Telemetry_Audit_Oversight & Sheet 15' },
  { abbr: 'ZIMSTAT', fullName: 'Zimbabwe National Statistics Agency', category: 'Official Statistics', unit: 'Statistical Agency', definition: 'Official national statistical agency providing baseline demographic, price, and sub-national spatial indicators.', source: 'Telemetry_ZIMSTAT_Spatial' },
  { abbr: 'ZimLAC / ZimVAC', fullName: 'Zimbabwe Livelihoods / Vulnerability Assessment Committee', category: 'Sub-National Assessment', unit: 'Assessment Unit', definition: 'Inter-agency food security, rural livelihood, and vulnerability assessment committee.', source: 'Telemetry_ZIMSTAT_Spatial & Sheet 15' },
  { abbr: 'RBZ', fullName: 'Reserve Bank of Zimbabwe', category: 'Central Bank · Tier 3', unit: 'Monetary Authority', definition: 'Central bank managing monetary policy, ZiG currency, foreign exchange controls, and banking supervision under Finance Ministry.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'ZIMRA', fullName: 'Zimbabwe Revenue Authority', category: 'Statutory Body · Tier 3', unit: 'Tax & Customs', definition: 'National revenue and customs administration collecting IMTT, VAT, PAYE, corporate tax, and customs duties.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'ZEC', fullName: 'Zimbabwe Electoral Commission', category: 'Independent Commission', unit: 'Electoral Body', definition: 'Constitutional commission responsible for elections, voter registration, and referendums.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'ZRP', fullName: 'Zimbabwe Republic Police', category: 'Law Enforcement · Tier 3', unit: 'Security Agency', definition: 'National police service under the Ministry of Home Affairs and Cultural Heritage.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'ZDF', fullName: 'Zimbabwe Defence Forces', category: 'Defence Command · Tier 3', unit: 'Armed Forces', definition: 'Zimbabwe National Army and Air Force of Zimbabwe under the Ministry of Defence.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'PSC', fullName: 'Public Service Commission', category: 'Commission · Tier 3', unit: 'Civil Service', definition: 'Constitutional commission overseeing civil service administration, staffing, and remuneration.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'RDC', fullName: 'Rural District Council', category: 'Local Authority · Tier 5', unit: 'Municipality Type', definition: 'Rural local government authority (60 RDCs plus 32 urban councils = 92 local authorities nationwide).', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'CBD', fullName: 'Central Business District', category: 'Urban Geography · Tier 5', unit: 'Locality', definition: 'Core commercial urban center tracked in municipal vending, traffic, sanitation, and enforcement signals.', source: 'Sheet 15 (Codebook_Ministries_Units)' },

  // Key Parastatals, Utilities, Regulators & Regional Bodies (Tier 3)
  { abbr: 'NatPharm', fullName: 'National Pharmaceutical Company of Zimbabwe', category: 'Parastatal · Tier 3', unit: 'Health Supply', definition: 'State medical procurement and distribution parastatal under the Ministry of Health and Child Care.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'ZIMSEC', fullName: 'Zimbabwe School Examinations Council', category: 'Statutory Body · Tier 3', unit: 'Education', definition: 'National public examinations authority for Grade 7, O-Level, and A-Level assessments.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'ZIMCHE', fullName: 'Zimbabwe Council for Higher Education', category: 'Regulator · Tier 3', unit: 'Higher Education', definition: 'Statutory regulator overseeing university accreditation and higher education quality assurance.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'HEXCO', fullName: 'Higher Education Examinations Council', category: 'Directorate · Tier 3', unit: 'Technical Education', definition: 'National technical, vocational, and polytechnic examinations council.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'GMB', fullName: 'Grain Marketing Board', category: 'Parastatal · Tier 3', unit: 'Agriculture', definition: 'Strategic grain reserve, maize/wheat purchasing, and silo storage parastatal.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'ZINWA', fullName: 'Zimbabwe National Water Authority', category: 'Parastatal · Tier 3', unit: 'Water Resources', definition: 'National bulk raw water, dam management, and catchment authority.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'MMCZ', fullName: 'Minerals Marketing Corporation of Zimbabwe', category: 'Parastatal · Tier 3', unit: 'Mining Marketing', definition: 'State marketing and export agent for Zimbabwe minerals (excluding gold and silver handled via Fidelity).', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'ZMDC', fullName: 'Zimbabwe Mining Development Corporation', category: 'Parastatal · Tier 3', unit: 'Mining Operations', definition: 'State mining investment and operations holding corporation under Mines and Mining Development.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'ZESA / ZETDC', fullName: 'Zimbabwe Electricity Supply Authority / Transmission & Distribution Co.', category: 'Utility · Tier 3', unit: 'Power Grid', definition: 'State electricity utility holding company (ZESA) and national grid distribution subsidiary (ZETDC).', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'ZPC', fullName: 'Zimbabwe Power Company', category: 'Utility · Tier 3', unit: 'Power Generation', definition: 'Power generation subsidiary operating Hwange Thermal, Kariba South Hydro, and peaking stations.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'ZERA', fullName: 'Zimbabwe Energy Regulatory Authority', category: 'Regulator · Tier 3', unit: 'Energy & Fuel', definition: 'Statutory regulator setting fuel (petrol/diesel/LPG) price caps, electricity tariffs, and energy licences.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'REA', fullName: 'Rural Electrification Agency', category: 'Agency · Tier 3', unit: 'Rural Energy', definition: 'Statutory agency expanding grid and solar mini-grid electricity to rural communities.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'ZINARA', fullName: 'Zimbabwe National Road Administration', category: 'Statutory Body · Tier 3', unit: 'Transport / Tolls', definition: 'Statutory road fund administrator collecting tollgate fees and vehicle licensing revenue.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'NRZ / CAAZ', fullName: 'National Railways of Zimbabwe / Civil Aviation Authority of Zimbabwe', category: 'Parastatals · Tier 3', unit: 'Rail & Aviation', definition: 'State rail freight/passenger utility (NRZ) and civil aviation safety/airports authority (CAAZ).', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'NSSA', fullName: 'National Social Security Authority', category: 'Statutory Body · Tier 3', unit: 'Social Security', definition: 'Mandatory national pension and occupational social security scheme.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'EMA', fullName: 'Environmental Management Agency', category: 'Regulator · Tier 3', unit: 'Environment', definition: 'Statutory authority enforcing Environmental Impact Assessments (EIA), wetland protection, and anti-pollution rules.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'ZimParks', fullName: 'Zimbabwe Parks and Wildlife Management Authority', category: 'Authority · Tier 3', unit: 'Wildlife & Parks', definition: 'National parks, wildlife conservation, and anti-poaching management authority.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'ZBC / BAZ', fullName: 'Zimbabwe Broadcasting Corporation / Broadcasting Authority of Zimbabwe', category: 'Media · Tier 3', unit: 'Broadcasting', definition: 'State public broadcaster (ZBC) and statutory broadcasting licensing regulator (BAZ).', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'POTRAZ', fullName: 'Postal and Telecommunications Regulatory Authority of Zimbabwe', category: 'Regulator · Tier 3', unit: 'ICT & Telecoms', definition: 'Statutory regulator for mobile networks, broadband/Starlink licensing, spectrum, and postal services.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'ZTA', fullName: 'Zimbabwe Tourism Authority', category: 'Statutory Body · Tier 3', unit: 'Tourism', definition: 'National tourism destination marketing and hospitality standards authority.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'SRC', fullName: 'Sport and Recreation Commission', category: 'Commission · Tier 3', unit: 'Sport & Youth', definition: 'Statutory regulator overseeing national sports associations and stadium compliance.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'SMEDCO', fullName: 'Small and Medium Enterprises Development Corporation', category: 'Parastatal · Tier 3', unit: 'SMEs / Informal Sector', definition: 'State development finance institution supporting micro, small, and medium enterprises (SMEs).', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'SADC / AfCFTA', fullName: 'Southern African Development Community / African Continental Free Trade Area', category: 'Regional Bodies', unit: 'Trade & Diplomacy', definition: 'Regional economic, diplomatic, and continental trade blocs tracked in Foreign Affairs and Trade directives.', source: 'Sheet 15 (Codebook_Ministries_Units)' },
  { abbr: 'IMF / AfDB', fullName: 'International Monetary Fund / African Development Bank', category: 'Multilateral Finance', unit: 'Debt & Arrears', definition: 'Multilateral financial institutions involved in Zimbabwe sovereign debt arrears clearance and macro reviews.', source: 'Sheet 15 (Codebook_Ministries_Units)' },

  // Causal Inference, Econometrics, Elite Cohesion & Policy Uncertainty Telemetry
  { abbr: 'EPU (7-Cat)', fullName: 'Economic Policy Uncertainty Index (KUVHURA 7-Category BBD-Inspired)', category: 'Macro Uncertainty', unit: 'Index (Base 100)', definition: 'KUVHURA news-frequency policy uncertainty estimate across 7 Zimbabwean newspapers and 7 categorical channels (Monetary, Fiscal, Exchange Rate, Trade, Investment, Political, Regulatory); not the official BBD series.', source: 'EPU_Macro_Econometrics & /api/epu/macro-panel' },
  { abbr: 'OLS Lead-Lag', fullName: 'Interactive Pairwise Lead-Lag Ordinary Least Squares Regression', category: 'Macro Econometrics', unit: 'r, β, p-value, R²', definition: 'User-selectable pairwise monthly regression testing contemporaneous and lagged relationships across EPU categories, realized macro outcomes (Official/Parallel ZWG, FX Premium, ZIMSTAT CPI, Commodities), and D1 elite cohesion; strictly observational, not standalone causal proof.', source: 'EPU_Macro_Econometrics & /api/epu/econometrics' },
  { abbr: 'D1 Cohesion', fullName: 'D1 Observable Elite Cohesion & Factional Friction Index (84-Month Panel)', category: 'Elite Dynamics', unit: 'Signals / 1,000 Articles', definition: 'Monthly media-archive measure of publicly observable elite friction, factional splits, and senior turnover/purges alongside GDELT 14-day signals; private closed-door elite loyalty is strictly [Null Preserved].', source: 'D1_Elite_Cohesion & /api/d1/elite-cohesion' },
  { abbr: 'TWFE', fullName: 'Two-Way Fixed Effects Event-Study OLS', category: 'Causal Telemetry', unit: 'Estimator', definition: 'Panel regression absorbing unit and time fixed effects with entity-clustered standard errors and joint pre-trend Wald checks.', source: 'Causal_Relationships & /api/causal-relationships' },
  { abbr: 'ATT', fullName: 'Average Treatment Effect on the Treated', category: 'Causal Telemetry', unit: 'Effect Size (CI 95%)', definition: 'Estimated post-onset causal effect across treated units relative to untreated controls, reported with standard error and 95% confidence interval.', source: 'Causal_Relationships & /api/causal-relationships' },
  { abbr: 'DiD / SDiD', fullName: 'Difference-in-Differences / Synthetic Difference-in-Differences', category: 'Causal Telemetry', unit: 'Estimator Family', definition: 'Quasi-experimental panel estimators requiring multi-period pre/post depth; single-snapshot cross-sections are honestly readiness-gated.', source: 'Causal_Relationships & kuvhura_causal_engine.py' },
  { abbr: 'HonestDiD', fullName: 'Rambachan-Roth Relative-Magnitude Sensitivity Bounds (M-Grid)', category: 'Causal Telemetry', unit: 'Bounds [LB, UB]', definition: 'Sensitivity analysis bounding post-ATT under hypothetical parallel-trends violations scaled by M ∈ {0.0, 0.5, 1.0, 1.5, 2.0} times max pre-trend drift.', source: 'Causal_Relationships & /api/causal-relationships' },

  // Predictive Modeling & Forecast Verification
  { abbr: 'ARX / Ridge', fullName: 'L2-Regularized Autoregressive Exogenous Regression', category: 'Predictive Forecasting', unit: 'Estimator', definition: 'Multivariate forecasting model combining lagged outcomes with standardized lagged macroeconomic/event predictors under L2 shrinkage, strictly fit inside each rolling-origin training window.', source: 'Forecast_Calibration & /api/forecast' },
  { abbr: 'GDELT CAMEO', fullName: 'Global Database of Events, Language, and Tone (CAMEO Codes)', category: 'Event Ground Truth', unit: 'Events / Day', definition: 'Daily structured global news-coded event stream filtered for Zimbabwe (ZI/ZWE), extracting CAMEO 14 (Protests) and CAMEO 17–19 (Coercion/Force) counts plus Goldstein conflict scale.', source: 'Forecast_Calibration & gdelt_zimbabwe_events.json' },
  { abbr: 'Brier Score', fullName: 'Proper Probabilistic Forecast Accuracy Score', category: 'Forecast Calibration', unit: 'Score (0 = Perfect)', definition: 'Mean squared error between predicted event probability p ∈ [0, 1] and realized binary outcome y ∈ {0, 1}; lower values indicate better probability calibration.', source: 'Forecast_Calibration & /api/forecast/calibration' },
  { abbr: 'MAE / RMSE', fullName: 'Mean Absolute Error / Root Mean Squared Error', category: 'Forecast Calibration', unit: 'Target Units', definition: 'Out-of-sample error metrics comparing model point predictions against realized outcomes and last-observation persistence benchmarks.', source: 'Forecast_Calibration & /api/forecast' },
  { abbr: 'Walk-Forward CV', fullName: 'Expanding Rolling-Origin Cross-Validation', category: 'Forecast Calibration', unit: 'Validation Protocol', definition: 'Leak-free temporal validation selecting candidate models strictly on earlier validation origins and scoring them on later held-out periods with empirical 80% conformal intervals.', source: 'Forecast_Calibration & /api/forecast' },
]);

/**
 * Build rows for the 3 master Codebook tabs using the standard 9-column Apps Script bridge schema:
 * { key, metric, value, unit, period, status, lineage, source }
 */
export function buildCodebookEntries() {
  const elements = [];
  for (const pillar of ANALYTICAL_PILLARS) {
    elements.push({
      key: ['pillar', pillar.code],
      metric: `[Observatory Pillar] ${pillar.code} — ${pillar.designation}`,
      value: pillar.equation,
      unit: 'analytical_pillar',
      period: CODEBOOK_VERSION,
      status: 'active_pillar',
      lineage: `${pillar.framework} | ${pillar.purpose}`,
      source: 'Executive Summary & Framework Overview',
    });
  }
  for (const item of ELEMENT_UNIT_DEFINITIONS) {
    elements.push({
      key: ['element', item.group, item.code],
      metric: `[${item.group}] ${item.code} — ${item.label}`,
      value: item.scale,
      unit: item.unit,
      period: CODEBOOK_VERSION,
      status: 'defined',
      lineage: item.definition,
      source: item.target,
    });
  }
  for (const abbr of ABBREVIATION_DEFINITIONS) {
    elements.push({
      key: ['abbr', abbr.abbr],
      metric: `[Abbreviation] ${abbr.abbr} — ${abbr.fullName}`,
      value: abbr.category,
      unit: abbr.unit,
      period: CODEBOOK_VERSION,
      status: 'glossary_defined',
      lineage: abbr.definition,
      source: abbr.source,
    });
  }
  for (const tabDef of SHEET_TAB_DEFINITIONS) {
    elements.push({
      key: ['sheet_tab', tabDef.tab],
      metric: `[Workbook Tab] ${tabDef.tab}`,
      value: tabDef.category,
      unit: tabDef.unit,
      period: CODEBOOK_VERSION,
      status: 'active_tab',
      lineage: tabDef.purpose,
      source: 'Google Sheets Workbook Map',
    });
  }

  const ministriesAndUnits = [];
  for (const [ministryName, keywords] of MINISTRY_CATALOG) {
    const cluster = getMinistryCluster(ministryName);
    const units = MINISTRY_OPERATING_UNITS[ministryName] || [];
    ministriesAndUnits.push({
      key: ['ministry', ministryName],
      metric: `[Tier 2 Ministry] ${ministryName}`,
      value: units.length,
      unit: 'operating_units',
      period: CODEBOOK_VERSION,
      status: cluster,
      lineage: `Sector Cluster: ${cluster} | Classification signals: ${keywords.slice(0, 12).join(', ')}`,
      source: 'MINISTRY_CATALOG (22 Portfolios)',
    });
    for (const unit of units) {
      ministriesAndUnits.push({
        key: ['unit', ministryName, unit.name],
        metric: `[Tier 3 ${unit.type}] ${unit.name}`,
        value: ministryName,
        unit: unit.type,
        period: CODEBOOK_VERSION,
        status: cluster,
        lineage: `Parent Ministry: ${ministryName} | Boundary keywords: ${(unit.keywords || []).join(', ')}`,
        source: 'MINISTRY_OPERATING_UNITS',
      });
    }
  }

  for (const unit of MINISTRY_OPERATING_UNITS['Cross-Ministry / Unspecified'] || []) {
    ministriesAndUnits.push({
      key: ['unit', 'Cross-Ministry / Unspecified', unit.name],
      metric: `[Tier 3 ${unit.type}] ${unit.name}`,
      value: 'Cross-Ministry / Unspecified',
      unit: unit.type,
      period: CODEBOOK_VERSION,
      status: 'Governance, Law & Security',
      lineage: `Parent Portfolio: Cross-Ministry / Unspecified | Boundary keywords: ${(unit.keywords || []).join(', ')}`,
      source: 'MINISTRY_OPERATING_UNITS',
    });
  }

  const provinceCounts = new Map();
  for (const muni of ZIM_MUNICIPALITIES_CATALOG) {
    provinceCounts.set(muni.province, (provinceCounts.get(muni.province) || 0) + 1);
  }
  for (const [province, count] of provinceCounts.entries()) {
    ministriesAndUnits.push({
      key: ['province', province],
      metric: `[Tier 4 Province] ${province}`,
      value: count,
      unit: 'catalogued_councils',
      period: CODEBOOK_VERSION,
      status: 'provincial_devolution',
      lineage: `Office of the Minister of State for ${province} Provincial Affairs & Devolution (${count} catalogued councils in Tier 5 directory; 92 total local authorities nationwide).`,
      source: 'ZIM_MUNICIPALITIES_CATALOG',
    });
  }
  for (const muni of ZIM_MUNICIPALITIES_CATALOG) {
    ministriesAndUnits.push({
      key: ['municipality', muni.province, muni.name],
      metric: `[Tier 5 ${muni.type}] ${muni.name}`,
      value: muni.province,
      unit: muni.type,
      period: CODEBOOK_VERSION,
      status: 'local_authority',
      lineage: `Province: ${muni.province} | Type: ${muni.type} | Matching terms: ${(muni.keywords || []).join(', ')}`,
      source: 'ZIM_MUNICIPALITIES_CATALOG',
    });
  }

  const problemTaxonomy = [];
  for (const theme of [...STRUCTURAL_PROBLEM_CODES, ...PROBLEM_TAXONOMY]) {
    problemTaxonomy.push({
      key: ['taxonomy', theme.code],
      metric: `[${theme.loopCode}] ${theme.code} — ${theme.title}`,
      value: theme.category,
      unit: `${theme.loopCode} (${theme.loopName})`,
      period: CODEBOOK_VERSION,
      status: 'active_rule',
      lineage: `Root-Cause Hint: ${theme.rootCauseHint} | Boundary Keywords: ${(theme.keywords || []).join(', ')}`,
      source: 'PROBLEM_TAXONOMY (deterministic_empirical_problem_naming_v1)',
    });
  }
  problemTaxonomy.push({
    key: ['taxonomy_guard', 'PRECISION_RULES'],
    metric: '[Guard Rules] Publisher-Suffix Stripping & Word-Boundary Matching',
    value: 'zero_false_positives',
    unit: 'matcher_policy',
    period: CODEBOOK_VERSION,
    status: 'enforced',
    lineage:
      'Strips trailing news publisher suffixes (- ZBC NEWS, - Wansom AI, - BBC, - Herald.co.zw, etc.) while preserving Veritas SI subjects; enforces regex word boundaries (?<![a-z0-9])...(?![a-z0-9]) and disambiguates polysemous terms (power, refuse, tender, fuel, grant, road, 2030).',
    source: 'classifyMinistry & matchItemToProblemThemes',
  });

  return {
    Codebook_Elements_Units: elements,
    Codebook_Ministries_Units: ministriesAndUnits,
    Codebook_Problem_Taxonomy: problemTaxonomy,
  };
}
