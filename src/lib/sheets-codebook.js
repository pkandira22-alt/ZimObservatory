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

export const CODEBOOK_VERSION = 'codebook_v2026_12_05';

export const ANALYTICAL_PILLARS = Object.freeze([
  {
    code: 'PILLAR I',
    designation: 'Regime Durability Model (Φ)',
    framework: 'Autocratic Cohesion vs. Vulnerability',
    equation: 'Φ = (E * Pr * CL) / (AL * DB); Φ_adj = Φ * S_m',
    purpose: 'Quantifies regime survival capacity against elite alienation, structural friction, and fiscal burn rates.',
  },
  {
    code: 'PILLAR II',
    designation: 'Realized Praxis Yield (Yp)',
    framework: 'Citizen Agency vs. Structural Captivity',
    equation: 'Yp = (R * A) / (P + I + C)',
    purpose: 'Models the conversion of latent political consciousness into active democratic contention.',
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
  { tab: 'Dual-Engine Telemetry', category: 'Sheet 9 · Longitudinal Risk', unit: 'Ratio / Prob / Index', purpose: 'Bayesian posterior Phi, Markov crisis probability, macro volatility, and Fragility State Index (FSI).' },
  { tab: 'Zimbabwe EPU Index', category: 'Sheet 10 · BBD Uncertainty', unit: 'Normalized Index (Base 100)', purpose: 'Baker, Bloom, and Davis (BBD) news-based Economic Policy Uncertainty index calibrated for Zimbabwe.' },

  // Live Synced Telemetry & Codebook Tabs (24 automated bridge tabs)
  { tab: 'Telemetry_Executive_Summary', category: 'Live Sync · Core Model', unit: 'index / ratio', purpose: 'Synced live values for E, Pr, CL, AL, DB and Praxis friction vector P, I, C.' },
  { tab: 'Telemetry_Regime_Durability', category: 'Live Sync · Core Model', unit: 'Ratio / Category', purpose: 'Synced Regime Durability Index (Phi) and systemic equilibrium regimeState.' },
  { tab: 'Telemetry_Phi_Praxis', category: 'Live Sync · Core Model', unit: 'Ratio / Yield', purpose: 'Paired live Phi and Realized Praxis Yield (Yp), strictly withheld if field survey n < 5.' },
  { tab: 'Telemetry_EPU_Sample', category: 'Live Sync · EPU', unit: 'sample index / articles', purpose: 'Live Zimbabwe EPU RSS sample index, 3-month MA, alert flag, regime, and per-outlet article counts.' },
  { tab: 'Telemetry_Audit_Log', category: 'Live Sync · EPU', unit: 'articles', purpose: 'Per-outlet EPU article audit breakdown by scoring scope, origin type, and EPU flag.' },
  { tab: 'Telemetry_Pipeline_Health', category: 'Live Sync · Operations', unit: 'status / count / sec', purpose: 'Live availability status of every telemetry source and EPU collector run metrics.' },
  { tab: 'Telemetry_Social', category: 'Live Sync · Discourse', unit: 'posts', purpose: 'Public social post volume by source, political-economy hashtags, and total scanned posts.' },
  { tab: 'Telemetry_Dual_Engine', category: 'Live Sync · Dual-Engine', unit: 'Ratio / Prob / Index', purpose: 'Daily synced Dual-Engine series: phi, FSI, Markov crisis probability, social volume, Hansard & Treasury friction.' },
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
  { group: 'Pillar I · Regime Durability', code: 'Phi (Φ)', label: 'Base Regime Durability Index', scale: '> 2.00 (Hyper-Durability)', unit: 'Ratio', target: 'Telemetry_Regime_Durability', definition: 'Governing equation: Φ = (E * Pr * CL) / (AL * DB). Quantifies autocratic survival capacity against elite alienation and fiscal burn rates.' },
  { group: 'Pillar I · Regime Durability', code: 'Phi_adj (Φ_adj)', label: 'Adjusted Regime Durability Index', scale: '< 25.00 (Fragile State Transition)', unit: 'Ratio', target: 'Dual-Engine Telemetry', definition: 'Governing equation: Φ_adj = Φ * S_m (structural modifier incorporating IEFR, RSR, CLP and fiscal/macro drag).' },
  { group: 'Pillar I · Regime Durability', code: 'IEFR', label: 'Informal Extraction Friction Ratio', scale: '< 1.00 (Sustainable Extraction)', unit: 'Ratio', target: 'Telemetry_Spatial', definition: 'Structural predictor measuring informal/extractive rent friction (> 1.00 signals severe extraction friction; tracked across all 10 provinces).' },
  { group: 'Pillar I · Regime Durability', code: 'RSR', label: 'Resource Securitization Ratio', scale: '< 1.20 (Sovereign Control)', unit: 'Ratio', target: 'Telemetry_Spatial', definition: 'Structural predictor measuring enclave/concession securitization relative to sovereign fiscal control across Zimbabwe provinces.' },
  { group: 'Pillar I · Regime Durability', code: 'CLP', label: 'Coercive Logistical Penetration', scale: '< 0.40 (Demilitarized)', unit: 'Ratio / Index', target: 'Telemetry_Spatial', definition: 'Structural predictor quantifying territorial security embedding and coercive administrative penetration across provinces.' },

  // 2. Pillar II — Realized Praxis Yield Model (Yp) (Verbatim from Sheet 1 & Sheet 3)
  { group: 'Pillar II · Realized Praxis', code: 'R', label: 'Critical Reflection', scale: 'Survey / Proxy Parameter', unit: 'index / score', target: 'Telemetry_Phi_Praxis', definition: 'Numerator component in Yp = (R * A) / (P + I + C); Freirean awareness of structural causes of political-economy captivity.' },
  { group: 'Pillar II · Realized Praxis', code: 'A', label: 'Collective Action Capacity', scale: 'Survey / Proxy Parameter', unit: 'index / score', target: 'Telemetry_Phi_Praxis', definition: 'Numerator component in Yp = (R * A) / (P + I + C); organized capacity to convert consciousness into democratic contention.' },
  { group: 'Pillar II · Realized Praxis', code: 'P', label: 'Power Asymmetry Friction', scale: 'Friction Parameter', unit: 'index / score', target: 'Telemetry_Executive_Summary', definition: 'Denominator friction component in Yp = (R * A) / (P + I + C); institutional and economic power asymmetry.' },
  { group: 'Pillar II · Realized Praxis', code: 'I', label: 'Institutional Insulation / Influence Friction', scale: 'Friction Parameter', unit: 'index / score', target: 'Telemetry_Executive_Summary', definition: 'Denominator friction component in Yp = (R * A) / (P + I + C); state/media insulation against accountability.' },
  { group: 'Pillar II · Realized Praxis', code: 'C', label: 'Coercive Friction', scale: 'Friction Parameter', unit: 'index / score', target: 'Telemetry_Executive_Summary', definition: 'Denominator friction component in Yp = (R * A) / (P + I + C); personal, legal, and livelihood cost of resistance.' },
  { group: 'Pillar II · Realized Praxis', code: 'Yp (praxis)', label: 'Realized Praxis Yield', scale: '> 30.0% (Mobilization Threshold)', unit: 'Percentage / Yield', target: 'Telemetry_Phi_Praxis', definition: 'Governing equation: Yp = (R * A) / (P + I + C). Measures conversion of civic reflection and organization into active democratic contention.' },
  { group: 'Pillar II · Realized Praxis', code: 'survey_n_gate', label: 'Field Survey Minimum N Threshold', scale: 'n >= 5 responses', unit: 'responses', target: 'Form responses 1', definition: 'Epistemic & privacy safeguard: survey-driven model outputs are withheld (status = withheld_or_unavailable) when n < 5; private dossiers are never exported.' },

  // 3. Pillar III — Empirical Evidence, Audit, Macro, Dual-Engine & BBD EPU
  { group: 'Pillar III · Audit & Risk', code: 'OAG_Leakages', label: 'Cumulative OAG Leakages', scale: '< $100,000,000 benchmark', unit: 'USD ($)', target: 'Auditor-General Audit Series', definition: 'Documented sovereign financial leakages synthesized from longitudinal OAG audit series (2018–2027).' },
  { group: 'Pillar III · Audit & Risk', code: 'Audit_Impunity_Rate', label: 'Weighted Audit Impunity Rate', scale: '< 15.0% benchmark', unit: 'Percentage', target: 'Auditor-General Audit Series', definition: 'Share of OAG audit findings lacking completed recovery, sanction, or prosecution follow-through.' },
  { group: 'Pillar III · Audit & Risk', code: 'oag_pdfCount', label: 'OAG Live Audit Library PDFs', scale: 'Integer >= 0', unit: 'documents', target: 'Telemetry_Audit_Oversight', definition: 'Live count of public audit report PDFs reachable on the Office of the Auditor-General portal.' },
  { group: 'Pillar III · Audit & Risk', code: 'praz_noticeCount', label: 'PRAZ Live Procurement Notices', scale: 'Integer >= 0', unit: 'documents', target: 'Telemetry_Audit_Oversight', definition: 'Live count of public procurement notices reachable on the PRAZ portal.' },
  { group: 'Pillar III · Audit & Risk', code: 'F_treas', label: 'ZimTreasury Fiscal Transparency Score', scale: '0–100', unit: 'score (0-100)', target: 'Telemetry_Treasury', definition: 'Live accessibility and publication health score across 10 Ministry of Finance / ZimTreasury portals.' },
  { group: 'Pillar III · Audit & Risk', code: 'F_parl', label: 'ParlZim Legislative Oversight Score', scale: '0–100', unit: 'score (0-100)', target: 'Telemetry_Parliament', definition: 'Live accessibility score across 5 Parliament of Zimbabwe / Hansard oversight portals.' },
  { group: 'Pillar III · Audit & Risk', code: 'FSI', label: 'Fragility State Index', scale: '0–100', unit: 'Index', target: 'Telemetry_Dual_Engine', definition: 'Composite macro-structural fragility score paired with Bayesian posterior Phi on the Dual-Engine timeline.' },
  { group: 'Pillar III · Audit & Risk', code: 'markov_crisis_prob', label: 'Markov Crisis Transition Probability', scale: '0.00–1.00 (0–100%)', unit: 'Probability', target: 'Telemetry_Dual_Engine', definition: 'Markov regime-switching probability of acute fiscal or political crisis state.' },
  { group: 'Pillar III · Audit & Risk', code: 'EPU_t', label: 'Zimbabwe EPU Index (BBD)', scale: 'Base 100 (3- & 7-outlet)', unit: 'Normalized Index', target: 'Telemetry_EPU_Sample', definition: 'Baker-Bloom-Davis calibration: X_it = C_it / N_it; Y_it = X_it / σ_i; Z_t = MEAN(Y_it); EPU_t = Z_t * (100 / MEAN(Z_baseline)).' },
  { group: 'Pillar III · Audit & Risk', code: 'GDP_Growth', label: 'Real GDP Annual Growth', scale: 'Annual %', unit: 'Percent (%)', target: 'Telemetry_Macro', definition: 'Annual real GDP growth rate (World Bank live API or verified baseline).' },
  { group: 'Pillar III · Audit & Risk', code: 'Inflation', label: 'Consumer Price Inflation', scale: 'Annual %', unit: 'Percent (%)', target: 'Telemetry_Macro', definition: 'Annual CPI inflation rate (World Bank live API or verified baseline).' },
  { group: 'Pillar III · Audit & Risk', code: 'Debt_GNI', label: 'External Debt Stocks to GNI', scale: '>= 0%', unit: 'Percent (%)', target: 'Telemetry_Macro', definition: 'Total external debt stock as a percentage of Gross National Income.' },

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
  { group: 'System Dynamics', code: 'D1', label: 'Fiscal & Audit Information-Delay Loop', scale: 'Delay / Blind Spot Loop', unit: 'loop_code', target: 'Telemetry_Policy_4W_Diagnosis', definition: 'Oversight blind spot driven by unpublished Treasury devolution disbursements, OAG local authority audit lags, or procurement opacity.' },
  { group: 'System Dynamics', code: 'B1', label: 'Observed Administrative Load Loop', scale: 'Baseline Monitoring Loop', unit: 'loop_code', target: 'Telemetry_Policy_4W_Diagnosis', definition: 'Baseline administrative activity classification when empirical signals exist without thematic or anomaly escalation.' },

  // 7. Deterministic Empirical Problem Identification & Naming Engine (Today's New Feature)
  { group: 'Problem Naming', code: 'problem_naming_method', label: 'Deterministic Empirical Problem Naming v1', scale: 'deterministic_empirical_problem_naming_v1', unit: 'methodology', target: 'Telemetry_Policy_Named_Problems', definition: 'Zero-hallucination deterministic classifier grounded strictly in live SIs, policy RSS, z-score anomalies, and unreported anchors; enforces publisher-suffix stripping, word-boundary matching, polysemy guards, Tier 1 surge deduplication, and honest 0-problem reporting.' },
  { group: 'Problem Naming', code: 'severity_CRITICAL', label: 'Severity Tier: CRITICAL', scale: 'count >= 10 OR |z| >= 2.5σ OR anomaly & >= 35% share', unit: 'severity', target: 'Telemetry_Policy_Named_Problems', definition: 'Highest empirical urgency tier requiring immediate institutional and oversight scrutiny.' },
  { group: 'Problem Naming', code: 'severity_HIGH', label: 'Severity Tier: HIGH', scale: 'count >= 4 OR >= 25% share OR blind spot OR 1.5σ <= |z| < 2.5σ', unit: 'severity', target: 'Telemetry_Policy_Named_Problems', definition: 'High empirical signal concentration or confirmed statutory transparency blind spot.' },
  { group: 'Problem Naming', code: 'severity_ELEVATED', label: 'Severity Tier: ELEVATED', scale: 'count >= 2 corroborated signals', unit: 'severity', target: 'Telemetry_Policy_Named_Problems', definition: 'Multi-signal corroborated governance problem active in the current window.' },
  { group: 'Problem Naming', code: 'severity_WATCH', label: 'Severity Tier: WATCH', scale: 'count = 1 signal', unit: 'severity', target: 'Telemetry_Policy_Named_Problems', definition: 'Early single-signal empirical observation logged for monitoring without over-claiming.' },
  { group: 'Problem Naming', code: 'priorityScore', label: 'Deterministic Problem Priority Score', scale: '40–115', unit: 'score', target: 'Telemetry_Policy_Named_Problems', definition: 'Deterministic ranking weight ordering directive surges (95+), statutory blind spots (86), and thematic clusters (50–100).' },
  { group: 'Problem Naming', code: 'sharePct', label: 'Active Tier Evidence Share', scale: '0–100%', unit: 'percent (%)', target: 'Telemetry_Policy_Named_Problems', definition: 'Percentage of matched empirical signals within the active tier slice attributable to a named problem.' },

  // 8. Epistemic Lineage Tags & 4 Research Pillars
  { group: 'Epistemic Lineage', code: 'Measured_Directly', label: 'Measured Directly', scale: 'Primary Official / Statutory', unit: 'lineage_tag', target: 'All Tabs', definition: 'Directly observed from a primary official/statutory source (Veritas Gazette, ZIMSTAT, World Bank API, OAG/PRAZ live count).' },
  { group: 'Epistemic Lineage', code: 'Proxy_Estimate', label: 'Proxy / Estimate', scale: 'Empirical RSS / Model Derived', unit: 'lineage_tag', target: 'All Tabs', definition: 'Empirically grounded proxy or model estimate derived from live news/social/structural feeds; explicitly labeled.' },
  { group: 'Epistemic Lineage', code: 'Reporting_Blind_Spot', label: 'Reporting Blind Spot (Null Preserved)', scale: 'null (never fabricated)', unit: 'lineage_tag', target: 'Telemetry_Policy_Admin', definition: 'Official data is absent or unpublished; null is preserved honestly rather than imputed or fabricated.' },
  { group: 'Research Pillars', code: 'Research_Pillar_1', label: 'Policy Administration & Multi-Tier Governance', scale: '22 Ministries · 10 Provinces · 92 Councils', unit: 'research_pillar', target: 'Biography & Research Lens', definition: 'Tracks statutory directives, operating-unit execution, devolution accountability, 4W system dynamics, and deterministic problem naming.' },
  { group: 'Research Pillars', code: 'Research_Pillar_2', label: 'Quantitative Political Economy', scale: 'Macro · Rents · Balance Sheets', unit: 'research_pillar', target: 'Biography & Research Lens', definition: 'Traces resource rents, parastatal transfers, public balance sheets, and exchange-rate/price transmission.' },
  { group: 'Research Pillars', code: 'Research_Pillar_3', label: 'Institutional Auditing & Impunity', scale: 'OAG · PRAZ · ParlZim · Treasury', unit: 'research_pillar', target: 'Biography & Research Lens', definition: 'Compares Auditor-General findings, procurement exemptions, and repeat audit observations against remedial action.' },
  { group: 'Research Pillars', code: 'Research_Pillar_4', label: 'Civic Agency & Resistance Dynamics', scale: 'Freirean Praxis · P+I+C · Survey', unit: 'research_pillar', target: 'Biography & Research Lens', definition: 'Operationalizes reflection, organization, and collective agency alongside structural friction (P + I + C).' },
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
    title: 'Unreported Treasury Devolution Disbursement Execution',
    category: 'Reporting Blind Spot (D1)',
    loopCode: 'D1',
    loopName: 'Fiscal & Audit Information-Delay Loop',
    keywords: ['missing_data_flag = true (Treasury devolution transfer anchor)'],
    rootCauseHint: 'No published empirical Treasury devolution disbursement ratio ingested; scoped strictly to Finance Ministry and Treasury/Devolution units (excluded from ZIMRA/RBZ).',
  },
  {
    code: 'BLIND_SPOT_OAG_AUDIT',
    title: 'Unreported OAG Local Authorities Audit Compliance Share',
    category: 'Reporting Blind Spot (D1)',
    loopCode: 'D1',
    loopName: 'Fiscal & Audit Information-Delay Loop',
    keywords: ['missing_data_flag = true (OAG local authorities audit anchor)'],
    rootCauseHint: 'No structured OAG local authority compliance share published in live feed; scoped to Local Government, Urban/Rural Local Authorities directorates, Provinces, and Councils.',
  },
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
