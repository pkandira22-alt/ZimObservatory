/**
 * Component 9 Integration Layer - server.js endpoint
 *
 * Pure Node.js empirical collector & spatio-temporal diagnostics engine for
 * KUVHURA Component 9 (All-Ministries Public Policy, Administration & Local Government).
 *
 * Mirrors component_9_public_policy_admin.py and component_9_spatiotemporal_diagnostics.py
 * without requiring Python third-party packages (requests/bs4) on Node-only runtimes,
 * and strictly preserves empirical data lineage (zero synthetic/random values).
 */

import crypto from 'node:crypto';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const VERITAS_TIMEOUT_MS = 8000;
const FEED_TIMEOUT_MS = 9000;
const MAX_HISTORY = 30;
const EWMA_ALPHA = 0.2;
const DEFAULT_UPDATE_INTERVAL_MS = 5 * 60 * 1000;

export const VERITAS_SI_URL = 'https://www.veritaszim.net/statutoryinst';
export const VERITAS_BILLS_URL = 'https://www.veritaszim.net/bills';
export const GOOGLE_NEWS_STATUTORY_RSS_URL =
  'https://news.google.com/rss/search?q=%22Statutory+Instrument%22+OR+%22Government+Gazette%22+OR+Parliament+Bill+Zimbabwe&hl=en-ZW&gl=ZW&ceid=ZW:en';
export const GOOGLE_NEWS_MINISTRY_POLICY_RSS_URL =
  'https://news.google.com/rss/search?q=Zimbabwe+Ministry+policy+OR+%22Local+Government%22+OR+%22Auditor+General%22+OR+devolution&hl=en-ZW&gl=ZW&ceid=ZW:en';
export const ALLAFRICA_ZIM_RSS_URL =
  'https://allafrica.com/tools/headlines/rdf/zimbabwe/headlines.rdf';
export const PINDULA_ZIM_RSS_URL = 'https://news.pindula.co.zw/feed/';
export const OPENPARLY_ZIM_RSS_URL = 'https://openparly.com/feed/';
export const CITE_ZIM_RSS_URL = 'https://cite.org.zw/feed/';
export const CHAT263_ZIM_RSS_URL = 'https://263chat.com/feed/';
export const BING_NEWS_MINISTRY_RSS_URL =
  'https://www.bing.com/news/search?q=Zimbabwe+ministry+government+policy&format=rss';
export const BING_NEWS_COUNCIL_RSS_URL =
  'https://www.bing.com/news/search?q=Harare+Bulawayo+council+devolution+Zimbabwe&format=rss';

export const MINISTRY_CATALOG = [
  [
    'Health and Child Care',
    [
      'health', 'hospital', 'clinic', 'medical', 'pharmaceutical', 'medicine',
      'public health', 'epidemic', 'disease', 'cholera', 'malaria', 'mohcc', 'natpharm',
    ],
  ],
  [
    'Primary and Secondary Education',
    [
      'primary and secondary education', 'basic education', 'school', 'schools',
      'zimsec', 'teacher', 'teachers', 'curriculum', 'tuition', 'examination',
    ],
  ],
  [
    'Higher and Tertiary Education, Innovation, Science and Technology',
    [
      'higher and tertiary', 'tertiary education', 'university', 'universities',
      'polytechnic', 'college', 'hexco', 'zimche', 'innovation', 'science and technology',
    ],
  ],
  [
    'Local Government, Public Works and National Housing',
    [
      'local government', 'rural district council', 'urban council', 'municipality',
      'city of harare', 'city of bulawayo', 'devolution', 'by-law', 'by-laws',
      'council tariff', 'water tariff', 'municipal rates', 'public works', 'housing',
      'mlgpw', 'council', 'mayor', 'vending',
    ],
  ],
  [
    'Finance, Economic Development and Investment Promotion',
    [
      'finance', 'finance bill', 'treasury', 'budget', 'fiscal', 'appropriation', 'revenue',
      'tax', 'imtt', 'paye', 'customs', 'customs and excise', 'excise', 'zimra',
      'reserve bank', 'rbz', 'zig', 'monetary', 'public debt', 'procurement', 'praz',
    ],
  ],
  [
    'Lands, Agriculture, Fisheries, Water and Rural Development',
    [
      'agriculture', 'agricultural', 'farming', 'farmer', 'cereal', 'grain', 'gmb',
      'livestock', 'veterinary', 'irrigation', 'water', 'dam', 'lands', 'fisheries',
      'rural development', 'zimlac', 'zimvac',
    ],
  ],
  [
    'Mines and Mining Development',
    [
      'mines and mining', 'mining', 'mineral', 'minerals', 'gold', 'platinum',
      'nickel', 'lithium', 'emrlo', 'claim', 'prospecting',
    ],
  ],
  [
    'Energy and Power Development',
    [
      'energy and power', 'electricity', 'zesa', 'zwpc', 'power', 'grid',
      'fuel', 'petroleum', 'zera', 'solar',
    ],
  ],
  [
    'Transport and Infrastructural Development',
    [
      'transport', 'roads', 'road', 'zinara', 'railway', 'aviation',
      'airport', 'border post', 'infrastructure',
    ],
  ],
  [
    'Public Service, Labour and Social Welfare',
    [
      'public service', 'civil service', 'labour', 'labor', 'employment',
      'wage', 'wages', 'pension', 'nssa', 'social welfare', 'social protection',
    ],
  ],
  [
    'Environment, Climate and Wildlife',
    [
      'environment', 'environmental', 'ema', 'climate', 'carbon',
      'wildlife', 'forestry', 'pollution', 'wetland',
    ],
  ],
  [
    'Justice, Legal and Parliamentary Affairs',
    [
      'justice', 'legal', 'parliamentary legal committee', 'plc', 'court',
      'courts', 'constitution', 'constitutional', 'attorney-general', 'judiciary',
    ],
  ],
  [
    'Home Affairs and Cultural Heritage',
    [
      'home affairs', 'police', 'zrp', 'immigration', 'passport',
      'civil registry', 'cultural heritage',
    ],
  ],
  [
    'Defence',
    ['defence', 'defense', 'zdf', 'military', 'armed forces'],
  ],
  [
    'Foreign Affairs and International Trade',
    [
      'foreign affairs', 'international trade', 'diplomatic', 'embassy',
      'trade agreement', 'export', 'tariff schedule',
    ],
  ],
  [
    'Information, Publicity and Broadcasting Services',
    ['information', 'broadcasting', 'media', 'zbc', 'press', 'publicity'],
  ],
  [
    'Information Communication Technology, Postal and Courier Services',
    [
      'information communication technology', 'ict', 'postal', 'courier',
      'telecommunications', 'potraz', 'cyber', 'digital', 'data costs', 'ai charter',
    ],
  ],
  [
    'Industry and Commerce',
    [
      'industry and commerce', 'manufacturing', 'industrial', 'commerce',
      'retail', 'import licence', 'import license', 'consumer',
    ],
  ],
  [
    'Tourism and Hospitality Industry',
    ['tourism', 'hospitality', 'parks and wildlife'],
  ],
  [
    'Youth, Sport, Arts and Recreation',
    ['youth', 'sport', 'sports', 'arts', 'recreation', 'culture'],
  ],
  [
    'Women Affairs, Community, Small and Medium Enterprises Development',
    [
      'women affairs', 'gender', 'small and medium enterprises',
      'sme', 'smes', 'community development',
    ],
  ],
  [
    'Veterans of the Liberation Struggle Affairs',
    ['veterans', 'liberation struggle'],
  ],
];

export const MINISTRY_SECTOR_CLUSTERS = {
  'Governance, Law & Security': [
    'Justice, Legal and Parliamentary Affairs',
    'Local Government, Public Works and National Housing',
    'Home Affairs and Cultural Heritage',
    'Defence',
    'Information, Publicity and Broadcasting Services',
    'Cross-Ministry / Unspecified',
  ],
  'Fiscal & Economic': [
    'Finance, Economic Development and Investment Promotion',
    'Industry and Commerce',
    'Mines and Mining Development',
    'Foreign Affairs and International Trade',
  ],
  'Social Services': [
    'Health and Child Care',
    'Primary and Secondary Education',
    'Higher and Tertiary Education, Innovation, Science and Technology',
    'Public Service, Labour and Social Welfare',
    'Women Affairs, Community, Small and Medium Enterprises Development',
    'Youth, Sport, Arts and Recreation',
    'Veterans of the Liberation Struggle Affairs',
  ],
  'Infrastructure & Resources': [
    'Lands, Agriculture, Fisheries, Water and Rural Development',
    'Energy and Power Development',
    'Transport and Infrastructural Development',
    'Environment, Climate and Wildlife',
    'Information Communication Technology, Postal and Courier Services',
    'Tourism and Hospitality Industry',
  ],
};

export function getMinistryCluster(ministryName) {
  for (const [cluster, ministries] of Object.entries(MINISTRY_SECTOR_CLUSTERS)) {
    if (ministries.includes(ministryName)) return cluster;
  }
  return 'Governance, Law & Security';
}

const ZIM_LOCATIONS = [
  'Harare',
  'Bulawayo',
  'Mutare',
  'Gweru',
  'Masvingo',
  'Chitungwiza',
  'Kwekwe',
  'Kadoma',
  'Marondera',
  'Chinhoyi',
  'Bindura',
  'Beitbridge',
  'Victoria Falls',
  'Hwange',
  'Kariba',
  'Gwanda',
  'Lupane',
  'Manicaland',
  'Mashonaland Central',
  'Mashonaland East',
  'Mashonaland West',
  'Matabeleland North',
  'Matabeleland South',
  'Midlands',
  'Parliament',
  'Local Authorities',
];

const ZIM_INSTITUTIONAL_ACTORS = [
  ['Parliament / MPs', /\b(parliament|mp\b|mps\b|senate|national assembly|lawmakers|lower house)\b/i],
  ['Presidency / Cabinet', /\b(president|mnangagwa|cabinet|executive|presidency)\b/i],
  ['Treasury / Ministry of Finance', /\b(treasury|finance minister|ministry of finance|budget)\b/i],
  ['Reserve Bank of Zimbabwe (RBZ)', /\b(rbz|reserve bank|zig|monetary policy)\b/i],
  ['ZIMRA', /\b(zimra|customs|tax authority)\b/i],
  ['Office of the Auditor-General (OAG)', /\b(auditor[\s-]general|oag)\b/i],
  ['Local Councils / Municipalities', /\b(city of harare|bulawayo|council|municipality|local government|mayor|devolution)\b/i],
  ['Judiciary / Constitutional Courts', /\b(court|judiciary|constitutional|high court|supreme court|attorney[\s-]general)\b/i],
  ['ZESA / ZERA (Energy)', /\b(zesa|zera|zwpc|power utility|electricity)\b/i],
  ['MoHCC / Health Institutions', /\b(mohcc|natpharm|ministry of health|hospital|clinic)\b/i],
  ['PRAZ / Procurement Authorities', /\b(praz|procurement|tender)\b/i],
  ['POTRAZ / ICT Regulators', /\b(potraz|ai charter|ai officer|telecom|data costs)\b/i],
  ['ZIMSEC / Education Authorities', /\b(zimsec|zimche|university|schools|teachers)\b/i],
  ['ZRP / Security Services', /\b(zrp|police|zdf|military|immigration)\b/i],
];

export const MINISTRY_OPERATING_UNITS = {
  'Health and Child Care': [
    { name: 'NatPharm (National Pharmaceutical Co.)', type: 'Parastatal', keywords: ['natpharm', 'medicine', 'drug', 'pharmaceutical', 'pharmacy', 'supply'] },
    { name: 'Public Health & Disease Control Directorate', type: 'Directorate', keywords: ['cholera', 'malaria', 'epidemic', 'disease', 'outbreak', 'vaccine', 'immunisation', 'public health'] },
    { name: 'Central & Provincial Referral Hospitals', type: 'Operations', keywords: ['parirenyatwa', 'mpilo', 'sally mugabe', 'hospital', 'maternity', 'surgeon', 'doctor', 'nurse'] },
    { name: 'District Health & Municipal Clinics', type: 'Local Delivery', keywords: ['clinic', 'rural health', 'solar', 'community health', 'child care', 'district'] },
  ],
  'Primary and Secondary Education': [
    { name: 'ZIMSEC (Examinations Council)', type: 'Statutory Body', keywords: ['zimsec', 'exam', 'examination', 'o-level', 'a-level', 'grade 7', 'results'] },
    { name: 'Provincial & District Education Offices', type: 'Regional Unit', keywords: ['district', 'provincial', 'school', 'schools', 'beam', 'enrolment', 'fees', 'tuition'] },
    { name: 'Curriculum & Teacher Welfare Directorate', type: 'Directorate', keywords: ['teacher', 'teachers', 'curriculum', 'heritage-based', 'calf', 'classroom'] },
  ],
  'Higher and Tertiary Education, Innovation, Science and Technology': [
    { name: 'ZIMCHE (Council for Higher Education)', type: 'Regulator', keywords: ['zimche', 'accreditation', 'degree', 'higher education'] },
    { name: 'State Universities & Polytechnics', type: 'Institutions', keywords: ['university', 'uz', 'nust', 'msu', 'cut', 'hit', 'polytechnic', 'college', 'student'] },
    { name: 'HEXCO & National Innovation Hubs', type: 'Directorate', keywords: ['hexco', 'innovation', 'science', 'technology', 'research', 'industrial park'] },
  ],
  'Local Government, Public Works and National Housing': [
    { name: 'Urban & Rural Local Authorities Directorate', type: 'Directorate', keywords: ['council', 'municipality', 'urban', 'rural district', 'mayor', 'by-law', 'by-laws', 'vending', 'rates', 'tariff'] },
    { name: 'Intergovernmental Devolution Unit', type: 'Fiscal Coordination', keywords: ['devolution', 'intergovernmental', 'grant', 'allocation', 'provincial council'] },
    { name: 'Public Works & Civil Infrastructure', type: 'Operations', keywords: ['public works', 'refuse', 'waste', 'sewer', 'water supply', 'drainage', 'cbd', 'street'] },
    { name: 'National Housing & Social Amenities', type: 'Directorate', keywords: ['housing', 'stands', 'title deed', 'settlement', 'demolition', 'regularisation'] },
  ],
  'Finance, Economic Development and Investment Promotion': [
    { name: 'National Treasury & Budget Office', type: 'Core Department', keywords: ['treasury', 'budget', 'fiscal', 'appropriation', 'expenditure', 'deficit', 'devolution'] },
    { name: 'ZIMRA (Revenue & Customs Authority)', type: 'Statutory Body', keywords: ['zimra', 'tax', 'imtt', 'paye', 'vat', 'customs', 'duty', 'tariff', 'revenue'] },
    { name: 'Reserve Bank of Zimbabwe (RBZ)', type: 'Central Bank', keywords: ['rbz', 'reserve bank', 'zig', 'currency', 'monetary', 'inflation', 'exchange rate', 'forex'] },
    { name: 'PRAZ (Procurement Regulatory Authority)', type: 'Regulator', keywords: ['praz', 'procurement', 'tender', 'contract'] },
    { name: 'Public Debt Management Office', type: 'Directorate', keywords: ['debt', 'arrears', 'imf', 'world bank', 'afdb', 'sovereign'] },
  ],
  'Lands, Agriculture, Fisheries, Water and Rural Development': [
    { name: 'GMB (Grain Marketing Board)', type: 'Parastatal', keywords: ['gmb', 'grain', 'maize', 'wheat', 'cereal', 'silo', 'harvest'] },
    { name: 'ZINWA (National Water Authority)', type: 'Parastatal', keywords: ['zinwa', 'water', 'dam', 'borehole', 'irrigation', 'reservoir'] },
    { name: 'Agritex, Livestock & Veterinary Services', type: 'Operations', keywords: ['livestock', 'cattle', 'veterinary', 'dip', 'farmer', 'farming', 'agriculture', 'pfumvudza'] },
    { name: 'ZimLAC & Rural Development Unit', type: 'Assessment Unit', keywords: ['zimlac', 'zimvac', 'drought', 'food security', 'lands', 'resettlement', 'fisheries'] },
  ],
  'Mines and Mining Development': [
    { name: 'MMCZ & Fidelity Gold Refinery', type: 'Marketing & Refining', keywords: ['mmcz', 'fidelity', 'gold', 'platinum', 'lithium', 'diamond', 'export', 'royalty'] },
    { name: 'Provincial Mining Directors & Cadastre', type: 'Regional Unit', keywords: ['claim', 'cadastre', 'prospecting', 'mining title', 'artisanal', 'small-scale', 'mine'] },
    { name: 'ZMDC & Mining Safety Inspectorate', type: 'Parastatal / Safety', keywords: ['zmdc', 'safety', 'shaft', 'collapse', 'inspectorate', 'mineral'] },
  ],
  'Energy and Power Development': [
    { name: 'ZESA Holdings / ZETDC (Distribution)', type: 'Utility', keywords: ['zesa', 'zetdc', 'grid', 'load shedding', 'blackout', 'electricity', 'substation', 'transformer'] },
    { name: 'ZPC (Zimbabwe Power Company)', type: 'Generation', keywords: ['zpc', 'hwange', 'kariba', 'generation', 'megawatt', 'power station'] },
    { name: 'ZERA (Energy Regulatory Authority)', type: 'Regulator', keywords: ['zera', 'fuel', 'petrol', 'diesel', 'petroleum', 'lpg', 'tariff', 'licence'] },
    { name: 'REA & Renewable / Solar Directorate', type: 'Directorate', keywords: ['solar', 'renewable', 'rural electrification', 'rea', 'mini-grid'] },
  ],
  'Transport and Infrastructural Development': [
    { name: 'ZINARA (Road Administration)', type: 'Statutory Body', keywords: ['zinara', 'toll', 'tollgate', 'vehicle licence', 'road fund'] },
    { name: 'Department of Roads & Border Posts', type: 'Directorate', keywords: ['road', 'roads', 'highway', 'pothole', 'bridge', 'beitbridge', 'chirundu', 'border'] },
    { name: 'NRZ (Railways) & CAAZ (Aviation)', type: 'Parastatals', keywords: ['nrz', 'railway', 'rail', 'caaz', 'airport', 'aviation', 'airline'] },
  ],
  'Public Service, Labour and Social Welfare': [
    { name: 'Public Service Commission (PSC)', type: 'Commission', keywords: ['psc', 'civil service', 'civil servants', 'public service', 'wage', 'salary', 'bonus'] },
    { name: 'NSSA (National Social Security Authority)', type: 'Statutory Body', keywords: ['nssa', 'pension', 'pensioner', 'social security', 'contributions'] },
    { name: 'Labour & Social Protection Directorate', type: 'Directorate', keywords: ['labour', 'labor', 'nec', 'strike', 'social welfare', 'food aid', 'vulnerable'] },
  ],
  'Environment, Climate and Wildlife': [
    { name: 'EMA (Environmental Management Agency)', type: 'Regulator', keywords: ['ema', 'pollution', 'wetland', 'waste', 'eia', 'environmental'] },
    { name: 'ZimParks (Parks & Wildlife Authority)', type: 'Authority', keywords: ['zimparks', 'wildlife', 'elephant', 'poaching', 'national park', 'safari'] },
    { name: 'Climate Change & Forestry Commission', type: 'Directorate', keywords: ['climate', 'carbon', 'forestry', 'deforestation', 'emissions'] },
  ],
  'Justice, Legal and Parliamentary Affairs': [
    { name: 'Parliamentary Legal Committee & Bills Office', type: 'Legislative Unit', keywords: ['bill', 'parliament', 'amendment', 'term', 'senate', 'national assembly', 'lower house', 'plc'] },
    { name: 'Attorney-General & Statutory Drafting', type: 'Legal Directorate', keywords: ['statutory instrument', 'gazette', 'attorney-general', 'drafting', 'act', 'law'] },
    { name: 'Judicial Service Commission & Courts', type: 'Judiciary', keywords: ['court', 'high court', 'supreme court', 'constitutional court', 'magistrate', 'judge', 'judiciary'] },
    { name: 'Constitutional & Electoral Affairs Unit', type: 'Directorate', keywords: ['constitution', 'constitutional', 'election', 'zec', 'referendum', 'presidential term'] },
  ],
  'Home Affairs and Cultural Heritage': [
    { name: 'Zimbabwe Republic Police (ZRP)', type: 'Law Enforcement', keywords: ['zrp', 'police', 'arrest', 'crime', 'traffic', 'security'] },
    { name: 'Civil Registry & Passports Office', type: 'Department', keywords: ['passport', 'birth certificate', 'national id', 'civil registry'] },
    { name: 'Department of Immigration & Heritage', type: 'Department', keywords: ['immigration', 'visa', 'border', 'museum', 'heritage'] },
  ],
  Defence: [
    { name: 'Zimbabwe Defence Forces (ZDF)', type: 'Command', keywords: ['zdf', 'military', 'army', 'air force', 'armed forces', 'defence', 'defense'] },
    { name: 'Defence Policy & Procurement Directorate', type: 'Directorate', keywords: ['procurement', 'barracks', 'peacekeeping', 'sadc'] },
  ],
  'Foreign Affairs and International Trade': [
    { name: 'Bilateral & Multilateral Diplomacy Unit', type: 'Directorate', keywords: ['diplomatic', 'embassy', 'sadc', 'au', 'un', 'foreign affairs', 'sanctions', 're-engagement'] },
    { name: 'International Trade & ZimTrade Desk', type: 'Trade Unit', keywords: ['trade', 'export', 'afcfta', 'tariff', 'zimtrade', 'investment'] },
  ],
  'Information, Publicity and Broadcasting Services': [
    { name: 'ZBC & Broadcasting Authority (BAZ)', type: 'Parastatal / Regulator', keywords: ['zbc', 'baz', 'broadcasting', 'radio', 'television', 'licence'] },
    { name: 'Government Information & Cabinet Briefings', type: 'Directorate', keywords: ['cabinet briefing', 'information', 'press', 'media', 'publicity', 'spokesperson'] },
  ],
  'Information Communication Technology, Postal and Courier Services': [
    { name: 'POTRAZ (Telecoms & Postal Regulator)', type: 'Regulator', keywords: ['potraz', 'telecom', 'data costs', 'starlink', 'mobile', 'broadband', 'spectrum'] },
    { name: 'National AI, Cyber & Digital Governance Unit', type: 'Directorate', keywords: ['ai charter', 'ai officer', 'cyber', 'digital', 'e-government', 'ict'] },
    { name: 'ZimPost & Courier Services', type: 'Parastatal', keywords: ['zimpost', 'postal', 'courier'] },
  ],
  'Industry and Commerce': [
    { name: 'Manufacturing & Industrial Policy Unit', type: 'Directorate', keywords: ['manufacturing', 'industrial', 'factory', 'local content', 'steel', 'value addition'] },
    { name: 'Trade Measures, Import Licensing & Consumer Protection', type: 'Regulator', keywords: ['import', 'licence', 'license', 'retail', 'price', 'consumer', 'commerce'] },
  ],
  'Tourism and Hospitality Industry': [
    { name: 'ZTA (Zimbabwe Tourism Authority)', type: 'Statutory Body', keywords: ['zta', 'tourism', 'hospitality', 'hotel', 'victoria falls', 'arrivals'] },
    { name: 'Parks & Cultural Tourism Desk', type: 'Directorate', keywords: ['parks', 'wildlife', 'conference', 'eco-tourism'] },
  ],
  'Youth, Sport, Arts and Recreation': [
    { name: 'SRC (Sport & Recreation Commission)', type: 'Commission', keywords: ['sport', 'sports', 'stadium', 'football', 'cricket', 'src', 'zifa'] },
    { name: 'National Arts Council & Youth Empowerment', type: 'Directorate', keywords: ['youth', 'arts', 'culture', 'vocational', 'recreation'] },
  ],
  'Women Affairs, Community, Small and Medium Enterprises Development': [
    { name: 'SMEDCO & Micro-Enterprise Directorate', type: 'Parastatal / Unit', keywords: ['sme', 'smes', 'small and medium', 'vendor', 'informal', 'micro-finance'] },
    { name: 'Gender & Community Development Unit', type: 'Directorate', keywords: ['women', 'gender', 'community development', 'cooperative'] },
  ],
  'Veterans of the Liberation Struggle Affairs': [
    { name: 'War Veterans Welfare & Pensions Board', type: 'Statutory Board', keywords: ['veterans', 'liberation', 'pension', 'welfare', 'vetting'] },
  ],
  'Cross-Ministry / Unspecified': [
    { name: 'Office of the President & Cabinet (OPC) Coordination', type: 'Executive', keywords: ['cabinet', 'president', 'mnangagwa', 'every ministry', 'government', 'nds1', 'nds2'] },
    { name: 'Inter-Ministerial Statutory & Gazette Coordination', type: 'Cross-Cutting', keywords: ['statutory instrument', 'gazette', 'bill', 'parliament', 'committee', 'policy'] },
  ],
};

export const ZIM_MUNICIPALITIES_CATALOG = [
  { name: 'City of Harare', province: 'Harare Metropolitan', type: 'City Council', keywords: ['harare', 'city of harare', 'cbd', 'mbare', 'borrowdale', 'kuwadzana', 'glen view', 'morton jaffray'] },
  { name: 'Chitungwiza Municipality', province: 'Harare Metropolitan', type: 'Municipality', keywords: ['chitungwiza', 'seke', 'zengeza'] },
  { name: 'Epworth Local Board', province: 'Harare Metropolitan', type: 'Local Board', keywords: ['epworth'] },
  { name: 'City of Bulawayo', province: 'Bulawayo Metropolitan', type: 'City Council', keywords: ['bulawayo', 'bcc', 'city of bulawayo', 'mpilo', 'umzingwane', 'khami'] },
  { name: 'City of Mutare', province: 'Manicaland', type: 'City Council', keywords: ['mutare', 'sakubva', 'dangamvura', 'manicaland'] },
  { name: 'Rusape Town Council', province: 'Manicaland', type: 'Town Council', keywords: ['rusape', 'makoni'] },
  { name: 'Chipinge Town Council', province: 'Manicaland', type: 'Town Council', keywords: ['chipinge', 'chimanimani'] },
  { name: 'Bindura Municipality', province: 'Mashonaland Central', type: 'Municipality', keywords: ['bindura', 'mashonaland central', 'mazowe'] },
  { name: 'Mvurwi Town Council', province: 'Mashonaland Central', type: 'Town Council', keywords: ['mvurwi', 'guruve', 'centenary'] },
  { name: 'Marondera Municipality', province: 'Mashonaland East', type: 'Municipality', keywords: ['marondera', 'mashonaland east', 'murewa'] },
  { name: 'Ruwa Local Board', province: 'Mashonaland East', type: 'Local Board', keywords: ['ruwa', 'goromonzi'] },
  { name: 'Chinhoyi Municipality', province: 'Mashonaland West', type: 'Municipality', keywords: ['chinhoyi', 'mashonaland west', 'makonde'] },
  { name: 'Kadoma City Council', province: 'Mashonaland West', type: 'City Council', keywords: ['kadoma', 'sanyati'] },
  { name: 'Kariba Municipality', province: 'Mashonaland West', type: 'Municipality', keywords: ['kariba', 'nyaminyami'] },
  { name: 'Chegutu Municipality', province: 'Mashonaland West', type: 'Municipality', keywords: ['chegutu', 'norton'] },
  { name: 'City of Masvingo', province: 'Masvingo', type: 'City Council', keywords: ['masvingo', 'bikita', 'gutu', 'mwenezi'] },
  { name: 'Chiredzi Town Council', province: 'Masvingo', type: 'Town Council', keywords: ['chiredzi', 'triangle', 'lowveld'] },
  { name: 'Victoria Falls City Council', province: 'Matabeleland North', type: 'City Council', keywords: ['victoria falls', 'matabeleland north'] },
  { name: 'Hwange Local Board', province: 'Matabeleland North', type: 'Local Board', keywords: ['hwange', 'detema', 'binga'] },
  { name: 'Lupane Local Board', province: 'Matabeleland North', type: 'Local Board', keywords: ['lupane', 'tsholotsho'] },
  { name: 'Gwanda Municipality', province: 'Matabeleland South', type: 'Municipality', keywords: ['gwanda', 'matabeleland south', 'umzingwane', 'plumtree'] },
  { name: 'Beitbridge Municipality', province: 'Matabeleland South', type: 'Municipality', keywords: ['beitbridge'] },
  { name: 'City of Gweru', province: 'Midlands', type: 'City Council', keywords: ['gweru', 'midlands', 'mkoba'] },
  { name: 'Kwekwe City Council', province: 'Midlands', type: 'City Council', keywords: ['kwekwe', 'mbizo'] },
  { name: 'Zvishavane Town Council', province: 'Midlands', type: 'Town Council', keywords: ['zvishavane', 'shurugwi', 'mberengwa'] },
  { name: 'Redcliff Municipality', province: 'Midlands', type: 'Municipality', keywords: ['redcliff', 'zisco', 'manhize'] },
];

const DEEP_DIVE_FEED_CACHE = new Map();
const DEEP_DIVE_TTL_MS = 5 * 60 * 1000;

// In-memory cache for Component 9
const COMPONENT_9_CACHE = {
  policyIndicators: null,
  diagnostics: [],
  diagnosticsSummary: null,
  ministryStats: [],
  anomalies: [],
  allItems: [],
  sources: null,
  stochasticStream: null,
  lastUpdateTime: null,
  updateInterval: DEFAULT_UPDATE_INTERVAL_MS,
  inFlightUpdate: null,
};

function makeRecordId(...parts) {
  const digest = crypto
    .createHash('sha256')
    .update(parts.join('::'), 'utf8')
    .digest('hex')
    .slice(0, 12);
  return `pol_admin_${digest}`;
}

function decodeHtmlEntities(input) {
  if (!input) return '';
  return String(input)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export function classifyMinistry(text) {
  const lowered = String(text || '').toLowerCase();
  let bestMinistry = 'Cross-Ministry / Unspecified';
  let bestHits = 0;

  for (const [ministryName, keywords] of MINISTRY_CATALOG) {
    let hits = 0;
    for (const kw of keywords) {
      if (lowered.includes(kw)) hits += 1;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestMinistry = ministryName;
    }
  }
  return bestMinistry;
}

export function parseVeritasHtml(html, baseUrl, itemKind, fetchedAt) {
  if (!html) return [];
  const items = [];
  const seen = new Set();
  const anchorRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;

  while ((match = anchorRe.exec(html)) !== null) {
    const rawHref = (match[1] || '').trim();
    const title = decodeHtmlEntities((match[2] || '').replace(/<[^>]+>/g, ' '));
    if (!title || title.length < 10) continue;

    const lowered = title.toLowerCase();
    const isMatch =
      itemKind === 'si'
        ? /\bsi\s*\d+|\bstatutory instrument\b|\bgazette\b/i.test(lowered)
        : /\bbill\b|\bh\.b\.|\bs\.b\.|\bact\b/i.test(lowered);

    const matchedMinistry = classifyMinistry(title);
    if (!isMatch && matchedMinistry === 'Cross-Ministry / Unspecified') continue;

    let fullUrl = rawHref;
    try {
      fullUrl = new URL(rawHref, baseUrl).toString();
    } catch {
      fullUrl = rawHref;
    }
    if (seen.has(fullUrl)) continue;
    seen.add(fullUrl);

    items.push({
      kind: itemKind,
      title,
      url: fullUrl,
      ministry: matchedMinistry,
      captured_at: fetchedAt,
      source: 'Veritas Zimbabwe',
    });

    if (items.length >= 60) break;
  }

  return items;
}

export function parseRssItems(xml, itemKind, sourceLabel, fetchedAt) {
  if (!xml) return [];
  const items = [];
  const seen = new Set();
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match;

  while ((match = itemRe.exec(xml)) !== null) {
    const block = match[1] || '';
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const pubDateMatch = block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i);

    const title = decodeHtmlEntities(titleMatch ? titleMatch[1] : '');
    const url = decodeHtmlEntities(linkMatch ? linkMatch[1] : '');
    const publishedAt = decodeHtmlEntities(pubDateMatch ? pubDateMatch[1] : '');

    if (!title || title.length < 10) continue;
    const dedupeKey = title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    items.push({
      kind: itemKind,
      title,
      url,
      published_at: publishedAt || null,
      ministry: classifyMinistry(title),
      captured_at: fetchedAt,
      source: sourceLabel,
    });

    if (items.length >= 100) break;
  }

  return items;
}

async function fetchTextSafe(url, timeoutMs, fetchImpl = fetch) {
  try {
    const response = await fetchImpl(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/rss+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      return { ok: false, status: response.status, text: null, error: `HTTP ${response.status}` };
    }
    const text = await response.text();
    return { ok: true, status: response.status, text, error: null };
  } catch (error) {
    return { ok: false, status: null, text: null, error: error?.message || 'fetch failed' };
  }
}

export function updateStochasticStream(existingStream, rawValue, timestamp) {
  const history = Array.isArray(existingStream?.history) ? [...existingStream.history] : [];
  history.push({ timestamp, value: Number(rawValue.toFixed(4)) });
  const trimmedHistory = history.slice(-MAX_HISTORY);

  const values = trimmedHistory.map((pt) => pt.value);
  const prevSmoothed =
    typeof existingStream?.smoothed === 'number' ? existingStream.smoothed : rawValue;
  const smoothed =
    values.length === 1 ? rawValue : EWMA_ALPHA * rawValue + (1 - EWMA_ALPHA) * prevSmoothed;

  const window = values.slice(-10);
  let std10 = 0;
  if (window.length >= 2) {
    const meanW = window.reduce((acc, x) => acc + x, 0) / window.length;
    const variance =
      window.reduce((acc, x) => acc + (x - meanW) ** 2, 0) / (window.length - 1);
    std10 = Math.sqrt(variance);
  }

  let regime = 'Contained';
  if (rawValue >= 70) regime = 'Acute Stress';
  else if (rawValue >= 45) regime = 'Elevated Friction';

  return {
    raw: Number(rawValue.toFixed(2)),
    smoothed: Number(smoothed.toFixed(2)),
    volatility_std_10: Number(std10.toFixed(2)),
    regime,
    sample_count: values.length,
    updated_at: timestamp,
    history: trimmedHistory,
  };
}

export function computeCrossMinistryFrictionScore({
  totalInstrumentSignals,
  activeMinistriesCount,
  devolutionDisbursementRatio = null,
  unapprovedCouncilBudgets = null,
  auditQualifiedCouncilsPct = null,
}) {
  let score = 25.0;
  score += Math.min(totalInstrumentSignals * 1.5, 20.0);
  score += Math.min(activeMinistriesCount * 1.5, 15.0);

  if (typeof devolutionDisbursementRatio === 'number' && Number.isFinite(devolutionDisbursementRatio)) {
    const clamped = Math.max(0.0, Math.min(1.0, devolutionDisbursementRatio));
    score += Math.max(0.0, 1.0 - clamped) * 15.0;
  }

  if (typeof unapprovedCouncilBudgets === 'number' && Number.isFinite(unapprovedCouncilBudgets)) {
    score += Math.min(unapprovedCouncilBudgets * 1.25, 10.0);
  }

  if (typeof auditQualifiedCouncilsPct === 'number' && Number.isFinite(auditQualifiedCouncilsPct)) {
    const clampedPct = Math.max(0.0, Math.min(100.0, auditQualifiedCouncilsPct));
    score += (clampedPct / 100.0) * 15.0;
  }

  return Number(Math.min(100.0, Math.max(0.0, score)).toFixed(2));
}

/**
 * Deterministic spatio-temporal diagnostics mirroring component_9_spatiotemporal_diagnostics.py
 * - Groups numeric values by indicator
 * - Computes population mean & std (std || 1.0)
 * - Flags anomalies where |z_score| >= 1.5
 * - Flags missing data where status in ('no_reported_quantity', 'source_unavailable')
 */
export function buildSpatioTemporalDiagnostics(records, zThreshold = 1.5) {
  const safeThreshold =
    typeof zThreshold === 'number' && Number.isFinite(zThreshold)
      ? Math.max(0.5, Math.min(4.0, zThreshold))
      : 1.5;

  const byIndicator = new Map();
  for (const r of records) {
    const val = r?.value;
    if (typeof val === 'number' && Number.isFinite(val)) {
      const list = byIndicator.get(r.indicator) || [];
      list.push(val);
      byIndicator.set(r.indicator, list);
    }
  }

  const stats = new Map();
  for (const [indicator, vals] of byIndicator.entries()) {
    const mean = vals.reduce((acc, x) => acc + x, 0) / vals.length;
    const variance = vals.reduce((acc, x) => acc + (x - mean) ** 2, 0) / vals.length;
    const std = Math.sqrt(variance) || 1.0;
    stats.set(indicator, { mean, std });
  }

  return records.map((r) => {
    const val = r?.value;
    const indicatorStats = stats.get(r.indicator);
    let zScore = null;

    if (typeof val === 'number' && Number.isFinite(val) && indicatorStats) {
      zScore = Number(((val - indicatorStats.mean) / indicatorStats.std).toFixed(2));
    }

    const anomalyFlag = zScore !== null && Math.abs(zScore) >= safeThreshold;
    const missingDataFlag =
      r.status === 'no_reported_quantity' || r.status === 'source_unavailable';
    const spaceTimeKey = `${r.ministry}|${r.locality}|${r.period}|${r.fetched_at}`;

    return {
      ...r,
      cluster: getMinistryCluster(r.ministry),
      peer_mean: indicatorStats ? Number(indicatorStats.mean.toFixed(2)) : null,
      z_score: zScore,
      z_threshold: safeThreshold,
      anomaly_flag: anomalyFlag,
      missing_data_flag: missingDataFlag,
      space_time_key: spaceTimeKey,
    };
  });
}

export function groupDiagnosticsByMinistry(diagnostics) {
  const grouped = new Map();

  for (const record of diagnostics) {
    const ministry = record.ministry || 'Unknown';
    if (!grouped.has(ministry)) {
      grouped.set(ministry, {
        ministry,
        recordCount: 0,
        signalCount: 0,
        anomalyCount: 0,
        missingDataCount: 0,
        zScores: [],
        avgZScore: 0,
        recentItems: [],
      });
    }

    const entry = grouped.get(ministry);
    entry.recordCount += 1;
    if (
      record.unit === 'count' &&
      typeof record.value === 'number' &&
      Number.isFinite(record.value)
    ) {
      entry.signalCount += record.value;
    }
    if (record.anomaly_flag) entry.anomalyCount += 1;
    if (record.missing_data_flag) entry.missingDataCount += 1;
    if (typeof record.z_score === 'number' && Number.isFinite(record.z_score)) {
      entry.zScores.push(record.z_score);
    }
    if (Array.isArray(record.metadata?.recent_items) && record.metadata.recent_items.length > 0) {
      entry.recentItems.push(...record.metadata.recent_items.slice(0, 3));
    }
  }

  return Array.from(grouped.values())
    .map((entry) => {
      const avgZScore =
        entry.zScores.length > 0
          ? Number(
              (entry.zScores.reduce((acc, z) => acc + z, 0) / entry.zScores.length).toFixed(2)
            )
          : 0;
      return {
        ministry: entry.ministry,
        cluster: getMinistryCluster(entry.ministry),
        recordCount: entry.recordCount,
        signalCount: entry.signalCount,
        anomalyCount: entry.anomalyCount,
        missingDataCount: entry.missingDataCount,
        avgZScore,
        recentItems: entry.recentItems.slice(0, 3),
      };
    })
    .sort((a, b) => {
      if (b.anomalyCount !== a.anomalyCount) return b.anomalyCount - a.anomalyCount;
      if (b.signalCount !== a.signalCount) return b.signalCount - a.signalCount;
      return a.ministry.localeCompare(b.ministry);
    });
}

function extractSpatialLocus(record) {
  const items = Array.isArray(record.metadata?.recent_items) ? record.metadata.recent_items : [];
  const combinedText = `${record.locality || ''} ${record.indicator || ''} ${items.map((i) => i.title || '').join(' ')}`;
  const detectedLocations = ZIM_LOCATIONS.filter((loc) =>
    new RegExp(`\\b${loc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(combinedText)
  );
  const locality = record.locality || 'National / Sub-National';
  const summary =
    detectedLocations.length > 0
      ? `${locality} — Detected loci: ${detectedLocations.slice(0, 4).join(', ')}`
      : `${locality} (Zimbabwe National Administrative Layer)`;
  return { locality, detectedLocations: detectedLocations.slice(0, 6), summary };
}

function extractInstitutionalActors(record) {
  const items = Array.isArray(record.metadata?.recent_items) ? record.metadata.recent_items : [];
  const combinedText = `${record.ministry || ''} ${record.source_name || ''} ${items.map((i) => i.title || '').join(' ')}`;
  const actors = [];
  for (const [label, regex] of ZIM_INSTITUTIONAL_ACTORS) {
    if (regex.test(combinedText)) actors.push(label);
  }
  const ministry = record.ministry || 'Cross-Ministry / Unspecified';
  const cluster = getMinistryCluster(ministry);
  const summary =
    actors.length > 0
      ? `${ministry} — Active actors: ${actors.slice(0, 3).join(', ')}`
      : `${ministry} (${cluster})`;
  return { ministry, cluster, actors: actors.slice(0, 5), summary };
}

function extractTemporalWindow(record) {
  const items = Array.isArray(record.metadata?.recent_items) ? record.metadata.recent_items : [];
  const parsedDates = items
    .map((item) => {
      const raw = item.published_at || item.captured_at;
      if (!raw) return null;
      const d = new Date(raw);
      return Number.isNaN(d.getTime()) ? null : d;
    })
    .filter(Boolean)
    .sort((a, b) => a.getTime() - b.getTime());

  const earliest = parsedDates.length > 0 ? parsedDates[0].toISOString() : null;
  const latest = parsedDates.length > 0 ? parsedDates[parsedDates.length - 1].toISOString() : null;
  const period = record.period || 'Current Window';
  const cadence = record.cadence || 'live_weekly';
  const fetchedAt = record.fetched_at || null;

  let summary = `Period ${period} (${cadence.replace(/_/g, ' ')})`;
  if (latest) {
    const latestDay = latest.slice(0, 10);
    const earliestDay = earliest ? earliest.slice(0, 10) : latestDay;
    summary =
      earliestDay !== latestDay
        ? `Period ${period} — Active signal span ${earliestDay} to ${latestDay}`
        : `Period ${period} — Latest signal dated ${latestDay}`;
  } else if (record.missing_data_flag) {
    summary = `${period} (${cadence.replace(/_/g, ' ')}) — Unreported as of ${fetchedAt ? fetchedAt.slice(0, 10) : 'latest sync'}`;
  }

  return {
    period,
    cadence,
    earliestEventAt: earliest,
    latestEventAt: latest,
    fetchedAt,
    summary,
  };
}

function classifySystemDynamicsLoop(record, zThreshold) {
  const z = record.z_score;
  const absZ = typeof z === 'number' ? Math.abs(z) : 0;

  if (record.missing_data_flag) {
    return {
      loopCode: 'D1',
      loopType: 'Information Delay / Blind Spot',
      loopName: 'Fiscal & Audit Information-Delay Loop',
      causalChain:
        'Unreported statutory/fiscal data → Oversight blind spot → Delayed corrective allocation → Compounding sub-national service stress',
      pressureLevel: 'HIGH',
    };
  }

  if (z !== null && absZ >= zThreshold) {
    return {
      loopCode: 'R1',
      loopType: 'Reinforcing Escalation',
      loopName: 'Statutory & Legislative Escalation Loop',
      causalChain:
        'Concentrated statutory/bill surge → Administrative compliance load → Institutional friction → Additional reactive directives',
      pressureLevel: absZ >= 2.5 ? 'CRITICAL' : 'HIGH',
    };
  }

  if (record.unit === 'score_0_100' && typeof record.value === 'number' && record.value >= 45) {
    return {
      loopCode: 'R2',
      loopType: 'Cross-Ministry Spillover',
      loopName: 'Multi-Ministry Bottleneck Spillover Loop',
      causalChain:
        'Concurrent multi-ministry policy friction → Coordination bottlenecks across local authorities → Elevated national governance drag',
      pressureLevel: record.value >= 70 ? 'CRITICAL' : 'ELEVATED',
    };
  }

  if (record.unit === 'count' && typeof record.value === 'number' && record.value > (record.peer_mean || 0)) {
    return {
      loopCode: 'R2',
      loopType: 'Emerging Spillover',
      loopName: 'Above-Baseline Sector Pressure',
      causalChain:
        'Above-average ministry directive density → Rising implementation queue → Watch for spillover into adjacent portfolios',
      pressureLevel: 'ELEVATED',
    };
  }

  return {
    loopCode: 'B1',
    loopType: 'Balancing Equilibrium',
    loopName: 'Contained Regulatory Equilibrium',
    causalChain:
      'Normal statutory volume within statistical band → Standard ministry processing → Stable administrative load',
    pressureLevel: 'WATCH',
  };
}

function computeProblemSeverity(record, zThreshold) {
  const z = record.z_score;
  const absZ = typeof z === 'number' ? Math.abs(z) : 0;
  if (z !== null && absZ >= Math.max(2.5, zThreshold + 0.75)) return { severity: 'CRITICAL', score: 100 + absZ * 10 };
  if (z !== null && absZ >= zThreshold) return { severity: 'HIGH', score: 80 + absZ * 10 };
  if (record.missing_data_flag) return { severity: 'HIGH', score: 75 };
  if (record.unit === 'score_0_100' && typeof record.value === 'number' && record.value >= 70) {
    return { severity: 'CRITICAL', score: 92 };
  }
  if (record.unit === 'score_0_100' && typeof record.value === 'number' && record.value >= 45) {
    return { severity: 'ELEVATED', score: 62 };
  }
  if (record.unit === 'count' && typeof record.value === 'number' && record.value > (record.peer_mean || 0)) {
    return { severity: 'ELEVATED', score: 45 + Math.min(record.value, 25) };
  }
  return { severity: 'WATCH', score: 15 };
}

function buildProblemStatement(record, zThreshold) {
  if (record.missing_data_flag) {
    return record.status === 'no_reported_quantity'
      ? `Reporting blind spot: "${record.indicator}" has no reported empirical quantity ingested (preserved as null rather than imputed).`
      : `Live telemetry feed unavailable for "${record.indicator}" (${record.ministry}).`;
  }
  if (record.anomaly_flag && typeof record.z_score === 'number') {
    const direction = record.z_score >= 0 ? 'surge above' : 'drop below';
    const meanText =
      typeof record.peer_mean === 'number' ? ` (peer mean: ${record.peer_mean})` : '';
    return `Statistical ${direction} baseline (${record.z_score >= 0 ? '+' : ''}${record.z_score.toFixed(2)}σ ≥ ${zThreshold}σ): ${record.value} ${record.unit}${meanText} on "${record.indicator}".`;
  }
  if (record.unit === 'score_0_100' && typeof record.value === 'number') {
    return `System-wide cross-ministry friction stands at ${record.value}/100 across ${record.metadata?.active_ministries_count ?? 'multiple'} active ministries.`;
  }
  const meanText =
    typeof record.peer_mean === 'number' ? ` vs ${record.peer_mean} peer mean` : '';
  return `${record.value ?? 'N/A'} ${record.unit}${meanText} tracked on "${record.indicator}".`;
}

/**
 * Deterministic System Dynamics & 4W (Where / What / Who / When) Root Diagnosis Engine.
 */
export function buildSystemDynamicsDiagnosis(records, options = {}) {
  const mode = String(options.mode || 'full_4w');
  const zThreshold =
    typeof options.zThreshold === 'number' && Number.isFinite(options.zThreshold)
      ? Math.max(0.5, Math.min(4.0, options.zThreshold))
      : 1.5;
  const clusterFilter = options.cluster && options.cluster !== 'ALL' ? String(options.cluster) : null;
  const ministryFilter =
    options.ministry && options.ministry !== 'ALL' ? String(options.ministry) : null;
  const statusFilter = options.status && options.status !== 'ALL' ? String(options.status) : null;
  const searchFilter = options.search ? String(options.search).trim().toLowerCase() : '';
  const stochasticStream = options.stochasticStream || COMPONENT_9_CACHE.stochasticStream || null;

  // Always compute indicator z-scores across the full cohort first so thresholds stay statistically honest
  const fullDiagnostics = buildSpatioTemporalDiagnostics(records || [], zThreshold);

  // Apply user's iterative filters
  const filteredDiagnostics = fullDiagnostics.filter((rec) => {
    if (clusterFilter && rec.cluster !== clusterFilter) return false;
    if (ministryFilter && rec.ministry !== ministryFilter) return false;
    if (statusFilter === 'anomalies' && !rec.anomaly_flag) return false;
    if (statusFilter === 'missing' && !rec.missing_data_flag) return false;
    if (statusFilter === 'active' && !(rec.unit === 'count' && typeof rec.value === 'number' && rec.value > 0)) {
      return false;
    }
    if (searchFilter) {
      const recentTitles = (rec.metadata?.recent_items || []).map((i) => i.title || '').join(' ');
      const haystack = `${rec.ministry} ${rec.cluster} ${rec.indicator} ${rec.locality} ${rec.analytical_note} ${recentTitles}`.toLowerCase();
      if (!haystack.includes(searchFilter)) return false;
    }
    return true;
  });

  // Mode-specific narrowing for the ranked problem ledger
  let modeCandidates = filteredDiagnostics;
  if (mode === 'anomaly_spikes') {
    modeCandidates = filteredDiagnostics.filter((r) => r.anomaly_flag);
  } else if (mode === 'blind_spots') {
    modeCandidates = filteredDiagnostics.filter((r) => r.missing_data_flag);
  } else if (mode === 'feedback_loops') {
    modeCandidates = filteredDiagnostics.filter(
      (r) =>
        r.anomaly_flag ||
        r.missing_data_flag ||
        r.unit === 'score_0_100' ||
        (r.unit === 'count' && typeof r.value === 'number' && r.value > (r.peer_mean || 0))
    );
  }

  const rankedProblems = modeCandidates
    .map((rec) => {
      const { severity, score } = computeProblemSeverity(rec, zThreshold);
      const who = extractInstitutionalActors(rec);
      const where = extractSpatialLocus(rec);
      const when = extractTemporalWindow(rec);
      const loop = classifySystemDynamicsLoop(rec, zThreshold);
      const evidence = (rec.metadata?.recent_items || []).slice(0, 4).map((item) => ({
        title: item.title,
        source: item.source || rec.source_name,
        published_at: item.published_at || item.captured_at || null,
        url: item.url || rec.source_url,
      }));

      const category = rec.anomaly_flag
        ? 'anomaly_surge'
        : rec.missing_data_flag
          ? 'information_delay'
          : rec.unit === 'score_0_100'
            ? 'friction_pressure'
            : 'elevated_activity';

      const nextActions = [
        {
          label: `Isolate ${rec.ministry.split(',')[0]}`,
          actionType: 'filter_ministry',
          params: { ministry: rec.ministry },
        },
        {
          label: `Inspect ${who.cluster} Cluster`,
          actionType: 'filter_cluster',
          params: { cluster: who.cluster },
        },
      ];
      if (rec.missing_data_flag) {
        nextActions.push({
          label: 'View All Reporting Blind Spots',
          actionType: 'set_mode',
          params: { mode: 'blind_spots' },
        });
      } else if (rec.anomaly_flag) {
        nextActions.push({
          label: 'Stress-Test at 2.0σ Strict',
          actionType: 'set_threshold',
          params: { zThreshold: 2.0 },
        });
      }

      return {
        id: rec.record_id || rec.id,
        severity,
        priorityScore: Number(score.toFixed(2)),
        category,
        who,
        where,
        what: {
          indicator: rec.indicator,
          value: rec.value,
          unit: rec.unit,
          zScore: rec.z_score,
          peerMean: rec.peer_mean,
          lineage: rec.lineage,
          status: rec.status,
          problemStatement: buildProblemStatement(rec, zThreshold),
        },
        when,
        systemDynamics: loop,
        evidence,
        nextActions,
      };
    })
    .filter((p) => {
      if (mode === 'full_4w' && !ministryFilter && !searchFilter && statusFilter === null) {
        // Focus full_4w ledger on meaningful problems (CRITICAL / HIGH / ELEVATED), fallback to all if none
        return p.severity !== 'WATCH';
      }
      return true;
    })
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .map((item, idx) => ({ ...item, rank: idx + 1 }));

  // Build Cluster Stress Breakdown across filtered cohort
  const clusterMap = new Map();
  for (const clusterName of Object.keys(MINISTRY_SECTOR_CLUSTERS)) {
    clusterMap.set(clusterName, {
      cluster: clusterName,
      ministries: new Set(),
      totalSignals: 0,
      anomalyCount: 0,
      missingCount: 0,
      maxAbsZ: 0,
    });
  }
  for (const rec of fullDiagnostics) {
    const bucket = clusterMap.get(rec.cluster);
    if (!bucket) continue;
    bucket.ministries.add(rec.ministry);
    if (rec.unit === 'count' && typeof rec.value === 'number') bucket.totalSignals += rec.value;
    if (rec.anomaly_flag) bucket.anomalyCount += 1;
    if (rec.missing_data_flag) bucket.missingCount += 1;
    if (typeof rec.z_score === 'number') {
      bucket.maxAbsZ = Math.max(bucket.maxAbsZ, Math.abs(rec.z_score));
    }
  }

  const clusterBreakdown = Array.from(clusterMap.values())
    .map((c) => {
      const stressScore = Math.min(
        100,
        Math.round(c.anomalyCount * 30 + c.missingCount * 20 + Math.min(c.totalSignals, 80) * 0.5)
      );
      const status =
        stressScore >= 65 ? 'CRITICAL' : stressScore >= 35 ? 'ELEVATED' : 'CONTAINED';
      return {
        cluster: c.cluster,
        ministriesCount: c.ministries.size,
        totalSignals: c.totalSignals,
        anomalyCount: c.anomalyCount,
        missingCount: c.missingCount,
        maxAbsZ: Number(c.maxAbsZ.toFixed(2)),
        stressScore,
        status,
      };
    })
    .sort((a, b) => b.stressScore - a.stressScore);

  // Aggregate active System Dynamics loops
  const loopCounts = new Map();
  for (const p of rankedProblems) {
    const key = p.systemDynamics.loopCode;
    if (!loopCounts.has(key)) {
      loopCounts.set(key, {
        ...p.systemDynamics,
        count: 0,
        ministries: [],
      });
    }
    const entry = loopCounts.get(key);
    entry.count += 1;
    if (!entry.ministries.includes(p.who.ministry)) {
      entry.ministries.push(p.who.ministry);
    }
  }

  const primaryProblem = rankedProblems[0] || null;
  const ministryStats = groupDiagnosticsByMinistry(filteredDiagnostics);

  // Context-aware iterative follow-up suggestions
  const suggestedFollowUps = [];
  if (primaryProblem) {
    suggestedFollowUps.push({
      label: `Drill into ${primaryProblem.who.ministry.split(',')[0]}`,
      actionType: 'filter_ministry',
      params: { ministry: primaryProblem.who.ministry },
    });
  }
  const missingCountAll = fullDiagnostics.filter((d) => d.missing_data_flag).length;
  if (missingCountAll > 0 && mode !== 'blind_spots') {
    suggestedFollowUps.push({
      label: `Audit ${missingCountAll} Missing Data Blind Spots`,
      actionType: 'set_mode',
      params: { mode: 'blind_spots' },
    });
  }
  if (zThreshold !== 1.0) {
    suggestedFollowUps.push({
      label: 'Widen Sensitivity (1.0σ)',
      actionType: 'set_threshold',
      params: { zThreshold: 1.0 },
    });
  }
  if (clusterBreakdown[0] && clusterFilter !== clusterBreakdown[0].cluster) {
    suggestedFollowUps.push({
      label: `Focus Top-Stress Cluster: ${clusterBreakdown[0].cluster}`,
      actionType: 'filter_cluster',
      params: { cluster: clusterBreakdown[0].cluster },
    });
  }
  if (clusterFilter || ministryFilter || statusFilter || searchFilter || mode !== 'full_4w') {
    suggestedFollowUps.push({
      label: 'Reset to Full 4W Overview',
      actionType: 'reset_all',
      params: {},
    });
  }

  return {
    mode,
    filters: {
      cluster: clusterFilter || 'ALL',
      ministry: ministryFilter || 'ALL',
      status: statusFilter || 'ALL',
      zThreshold,
      search: searchFilter,
    },
    counts: {
      matchedRecords: filteredDiagnostics.length,
      anomaliesAtThreshold: filteredDiagnostics.filter((d) => d.anomaly_flag).length,
      missingDataCount: filteredDiagnostics.filter((d) => d.missing_data_flag).length,
      problemsIdentified: rankedProblems.length,
    },
    primaryProblem,
    problems: rankedProblems.slice(0, 20),
    filteredMinistries: ministryStats,
    filteredAnomalies: filteredDiagnostics.filter((d) => d.anomaly_flag),
    systemDynamics: {
      frictionStock: stochasticStream
        ? {
            raw: stochasticStream.raw,
            smoothed: stochasticStream.smoothed,
            volatilityStd10: stochasticStream.volatility_std_10,
            regime: stochasticStream.regime,
            sampleCount: stochasticStream.sample_count,
          }
        : null,
      activeLoops: Array.from(loopCounts.values()),
      clusterBreakdown,
    },
    iterativeOptions: {
      modes: [
        { id: 'full_4w', label: 'Instant 4W Diagnosis (Where · What · Who · When)' },
        { id: 'anomaly_spikes', label: 'Anomaly Surge & Escalation Loops (R1)' },
        { id: 'blind_spots', label: 'Information Delays & Blind Spots (D1)' },
        { id: 'feedback_loops', label: 'System Dynamics Stock, Flow & Spillover Map' },
        { id: 'sector_drilldown', label: 'Governance Cluster Stress Comparison' },
      ],
      clusters: Object.keys(MINISTRY_SECTOR_CLUSTERS),
      thresholds: [1.0, 1.5, 2.0, 2.5],
      suggestedFollowUps,
    },
    generatedAt: new Date().toISOString(),
  };
}

function matchItemToUnits(text, ministryName) {
  const units = MINISTRY_OPERATING_UNITS[ministryName] || MINISTRY_OPERATING_UNITS['Cross-Ministry / Unspecified'];
  const lowered = String(text || '').toLowerCase();
  const matched = [];
  for (const unit of units) {
    let hits = 0;
    for (const kw of unit.keywords) {
      if (lowered.includes(kw)) hits += 1;
    }
    if (hits > 0) matched.push({ name: unit.name, hits });
  }
  matched.sort((a, b) => b.hits - a.hits);
  return matched.length > 0 ? matched.map((m) => m.name) : [units[0]?.name || 'General Ministry Directorate'];
}

function matchItemToMunicipalities(text) {
  const lowered = String(text || '').toLowerCase();
  const matched = [];
  for (const muni of ZIM_MUNICIPALITIES_CATALOG) {
    if (muni.keywords.some((kw) => lowered.includes(kw))) {
      matched.push(muni);
    }
  }
  return matched;
}

async function fetchTargetedDeepDiveItems({ ministry, municipality, unit }, fetchImpl = fetch) {
  const cacheKey = `${ministry || 'ALL'}::${unit || 'ALL'}::${municipality || 'ALL'}`;
  const cached = DEEP_DIVE_FEED_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < DEEP_DIVE_TTL_MS) {
    return cached.data;
  }

  const shortMinistry = String(ministry || '')
    .split(',')[0]
    .replace(/Cross-Ministry.*/i, 'Zimbabwe Cabinet')
    .trim();
  const shortUnit = unit && unit !== 'ALL' ? String(unit).split('(')[0].trim() : '';
  const shortMuni = municipality && municipality !== 'ALL' ? String(municipality).trim() : '';

  const googleParts = ['Zimbabwe'];
  const bingParts = ['Zimbabwe'];
  if (shortMuni) {
    googleParts.push(`"${shortMuni}"`);
    bingParts.push(shortMuni);
    if (shortMinistry && shortMinistry !== 'Zimbabwe Cabinet') {
      googleParts.push(`(${shortMinistry} OR council OR policy OR service OR ministry)`);
      bingParts.push(shortMinistry.split(/\s+/).slice(0, 2).join(' '));
    }
  } else if (shortUnit) {
    googleParts.push(`"${shortUnit}"`);
    bingParts.push(shortUnit);
  } else if (shortMinistry) {
    googleParts.push(`("${shortMinistry}" OR "Ministry of ${shortMinistry}")`);
    bingParts.push(shortMinistry, 'ministry');
  }

  const googleUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(googleParts.join(' '))}&hl=en-ZW&gl=ZW&ceid=ZW:en`;
  const bingUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(bingParts.join(' '))}&format=rss`;

  const [googleRes, bingRes] = await Promise.all([
    fetchTextSafe(googleUrl, FEED_TIMEOUT_MS, fetchImpl),
    fetchTextSafe(bingUrl, FEED_TIMEOUT_MS, fetchImpl),
  ]);
  const fetchedAt = new Date().toISOString();

  const googleItems = googleRes.ok
    ? parseRssItems(googleRes.text, 'targeted_deep_dive', 'Google News ZW Targeted RSS', fetchedAt)
    : [];
  const bingItems = bingRes.ok
    ? parseRssItems(bingRes.text, 'targeted_deep_dive', 'Bing News ZW Targeted RSS', fetchedAt)
    : [];

  const mergedItems = [];
  const seenTitles = new Set();
  for (const item of [...googleItems, ...bingItems]) {
    const key = String(item.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!key || seenTitles.has(key)) continue;
    seenTitles.add(key);
    mergedItems.push(item);
  }

  const anyOk = googleRes.ok || bingRes.ok;
  const activeUrl = googleItems.length > 0 ? googleUrl : bingItems.length > 0 ? bingUrl : googleUrl;
  const errorMsg = anyOk ? null : [googleRes.error, bingRes.error].filter(Boolean).join(' | ');

  const payload = {
    ok: anyOk,
    url: activeUrl,
    items: mergedItems,
    error: errorMsg,
    fetchedAt,
    providers: {
      google_news: { ok: googleRes.ok, count: googleItems.length, error: googleRes.error },
      bing_news: { ok: bingRes.ok, count: bingItems.length, error: bingRes.error },
    },
  };
  DEEP_DIVE_FEED_CACHE.set(cacheKey, { ts: Date.now(), data: payload });
  return payload;
}

/**
 * Interactive 3-level drill-down: Ministry -> Operating Units/Parastatals -> Provinces & Municipalities.
 * Strictly empirical: derives unit & municipality counts from real ingested headlines + optional live targeted RSS.
 */
export async function buildMinistryDeepDive(records, options = {}) {
  const ministryName =
    options.ministry && options.ministry !== 'ALL'
      ? String(options.ministry)
      : 'Local Government, Public Works and National Housing';
  const unitFilter = options.unit && options.unit !== 'ALL' ? String(options.unit) : null;
  const provinceFilter =
    options.province && options.province !== 'ALL' ? String(options.province) : null;
  const municipalityFilter =
    options.municipality && options.municipality !== 'ALL' ? String(options.municipality) : null;
  const zThreshold =
    typeof options.zThreshold === 'number' && Number.isFinite(options.zThreshold)
      ? Math.max(0.5, Math.min(4.0, options.zThreshold))
      : 1.5;
  const fetchImpl = options.fetchImpl || fetch;
  const skipLiveFetch = options.skipLiveFetch === true;

  const fullDiagnostics = buildSpatioTemporalDiagnostics(records || [], zThreshold);
  const ministryRecords = fullDiagnostics.filter((r) => r.ministry === ministryName);
  const primarySignalRecord =
    ministryRecords.find((r) => r.unit === 'count') || ministryRecords[0] || null;
  const missingRecords = ministryRecords.filter((r) => r.missing_data_flag);

  // Gather cached matched items from this ministry
  const baseItems = [];
  for (const r of ministryRecords) {
    const list = Array.isArray(r.metadata?.matched_items)
      ? r.metadata.matched_items
      : Array.isArray(r.metadata?.recent_items)
        ? r.metadata.recent_items
        : [];
    baseItems.push(...list);
  }

  // Enrich with live targeted unit/municipality RSS when not disabled (Google News + Bing News resilient dual fetch)
  let targetedSource = { ok: false, count: 0, error: 'skipped', url: null };
  let targetedItems = [];
  if (!skipLiveFetch) {
    const targeted = await fetchTargetedDeepDiveItems(
      { ministry: ministryName, unit: unitFilter, municipality: municipalityFilter },
      fetchImpl
    );
    targetedItems = targeted.items;
    targetedSource = {
      ok: targeted.ok,
      count: targeted.items.length,
      error: targeted.error,
      url: targeted.url,
      providers: targeted.providers,
    };

    // Cross-match the broader cached empirical Zimbabwe RSS corpus for any unit/municipality items linked to this portfolio
    const ministryEntry = MINISTRY_CATALOG.find(([name]) => name === ministryName);
    const unitCatalogForMatch =
      MINISTRY_OPERATING_UNITS[ministryName] || MINISTRY_OPERATING_UNITS['Cross-Ministry / Unspecified'];
    const matchTerms = new Set([
      ...(ministryEntry ? ministryEntry[1] : []),
      ...unitCatalogForMatch.flatMap((u) => u.keywords || []),
    ]);
    for (const item of COMPONENT_9_CACHE.allItems || []) {
      const lowered = String(item.title || '').toLowerCase();
      if (item.ministry === ministryName || Array.from(matchTerms).some((kw) => kw.length >= 4 && lowered.includes(kw))) {
        baseItems.push(item);
      }
    }
  }

  // Merge & deduplicate empirical items
  const combinedItems = [];
  const seenKeys = new Set();
  for (const item of [...baseItems, ...targetedItems]) {
    const key = String(item.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);

    const matchedUnits = matchItemToUnits(item.title, ministryName);
    const matchedMunis = matchItemToMunicipalities(item.title);
    combinedItems.push({
      title: item.title,
      url: item.url || null,
      source: item.source || 'Empirical Policy Feed',
      published_at: item.published_at || item.captured_at || null,
      primaryUnit: matchedUnits[0],
      units: matchedUnits,
      municipalities: matchedMunis.map((m) => m.name),
      provinces: Array.from(new Set(matchedMunis.map((m) => m.province))),
    });
  }

  // Build Operating Units breakdown
  const unitCatalog =
    MINISTRY_OPERATING_UNITS[ministryName] || MINISTRY_OPERATING_UNITS['Cross-Ministry / Unspecified'];
  const unitStatsMap = new Map();
  for (const u of unitCatalog) {
    unitStatsMap.set(u.name, {
      name: u.name,
      type: u.type,
      signalCount: 0,
      municipalityHits: new Set(),
      latestAt: null,
      sampleHeadlines: [],
    });
  }

  for (const item of combinedItems) {
    for (const uName of item.units) {
      const bucket = unitStatsMap.get(uName);
      if (!bucket) continue;
      bucket.signalCount += 1;
      item.municipalities.forEach((m) => bucket.municipalityHits.add(m));
      if (item.published_at && (!bucket.latestAt || item.published_at > bucket.latestAt)) {
        bucket.latestAt = item.published_at;
      }
      if (bucket.sampleHeadlines.length < 3) {
        bucket.sampleHeadlines.push(item.title);
      }
    }
  }

  const totalCombined = combinedItems.length;
  const units = Array.from(unitStatsMap.values())
    .map((u) => ({
      name: u.name,
      type: u.type,
      signalCount: u.signalCount,
      sharePct: totalCombined > 0 ? Number(((u.signalCount / totalCombined) * 100).toFixed(1)) : 0,
      municipalitiesLinked: Array.from(u.municipalityHits),
      latestAt: u.latestAt,
      status: u.signalCount > 0 ? 'active' : 'quiet',
      sampleHeadlines: u.sampleHeadlines,
    }))
    .sort((a, b) => b.signalCount - a.signalCount || a.name.localeCompare(b.name));

  // Build Municipality & Province breakdowns
  const muniStatsMap = new Map();
  const provinceStatsMap = new Map();

  for (const m of ZIM_MUNICIPALITIES_CATALOG) {
    muniStatsMap.set(m.name, {
      name: m.name,
      province: m.province,
      type: m.type,
      signalCount: 0,
      linkedUnits: new Set(),
      latestAt: null,
      sampleHeadlines: [],
    });
    if (!provinceStatsMap.has(m.province)) {
      provinceStatsMap.set(m.province, {
        province: m.province,
        signalCount: 0,
        municipalitiesCount: 0,
        activeMunicipalities: 0,
      });
    }
    provinceStatsMap.get(m.province).municipalitiesCount += 1;
  }

  for (const item of combinedItems) {
    if (unitFilter && !item.units.includes(unitFilter)) continue;
    for (const mName of item.municipalities) {
      const mb = muniStatsMap.get(mName);
      if (!mb) continue;
      mb.signalCount += 1;
      item.units.forEach((u) => mb.linkedUnits.add(u));
      if (item.published_at && (!mb.latestAt || item.published_at > mb.latestAt)) {
        mb.latestAt = item.published_at;
      }
      if (mb.sampleHeadlines.length < 3) {
        mb.sampleHeadlines.push(item.title);
      }
    }
  }

  const municipalitiesAll = Array.from(muniStatsMap.values()).map((m) => {
    const prov = provinceStatsMap.get(m.province);
    if (prov && m.signalCount > 0) {
      prov.signalCount += m.signalCount;
      prov.activeMunicipalities += 1;
    }
    return {
      name: m.name,
      province: m.province,
      type: m.type,
      signalCount: m.signalCount,
      linkedUnits: Array.from(m.linkedUnits),
      latestAt: m.latestAt,
      status: m.signalCount > 0 ? 'active' : 'no_direct_mention',
      sampleHeadlines: m.sampleHeadlines,
    };
  });

  const municipalities = municipalitiesAll
    .filter((m) => !provinceFilter || m.province === provinceFilter)
    .sort((a, b) => b.signalCount - a.signalCount || a.name.localeCompare(b.name));

  const provinces = Array.from(provinceStatsMap.values()).sort(
    (a, b) => b.signalCount - a.signalCount || a.province.localeCompare(b.province)
  );

  // Filter evidence ledger to the exact selected Unit / Province / Municipality depth
  const scopedEvidence = combinedItems.filter((item) => {
    if (unitFilter && !item.units.includes(unitFilter)) return false;
    if (municipalityFilter && !item.municipalities.includes(municipalityFilter)) return false;
    if (provinceFilter && !item.provinces.includes(provinceFilter)) return false;
    return true;
  });

  // Compute scoped 4W (WHO / WHERE / WHAT / WHEN) diagnosis for the selected Ministry / Unit / Municipality
  const parsedDates = scopedEvidence
    .map((e) => (e.published_at ? new Date(e.published_at) : null))
    .filter((d) => d && !Number.isNaN(d.getTime()))
    .sort((a, b) => a.getTime() - b.getTime());
  const latestDateStr =
    parsedDates.length > 0 ? parsedDates[parsedDates.length - 1].toISOString().slice(0, 10) : null;
  const earliestDateStr = parsedDates.length > 0 ? parsedDates[0].toISOString().slice(0, 10) : null;

  const topUnit = units[0] || null;
  const activeMunis = municipalities.filter((m) => m.signalCount > 0);
  const selectedMuniObj = municipalityFilter
    ? ZIM_MUNICIPALITIES_CATALOG.find((m) => m.name === municipalityFilter)
    : null;

  const scopeLevel = municipalityFilter
    ? 'municipality'
    : unitFilter
      ? 'unit'
      : provinceFilter
        ? 'province'
        : 'ministry';

  const scoped4W = {
    scopeLevel,
    who: municipalityFilter
      ? `${municipalityFilter} (${selectedMuniObj?.type || 'Local Authority'}) under ${ministryName}${unitFilter ? ` — ${unitFilter}` : ''}`
      : unitFilter
        ? `${unitFilter} (${ministryName})`
        : `${ministryName}${topUnit && topUnit.signalCount > 0 ? ` — Lead active unit: ${topUnit.name}` : ''}`,
    where: municipalityFilter
      ? `${municipalityFilter}, ${selectedMuniObj?.province || 'Zimbabwe'}`
      : provinceFilter
        ? `${provinceFilter} Province (${activeMunis.length} active local authorities)`
        : activeMunis.length > 0
          ? `Detected local authorities: ${activeMunis.slice(0, 4).map((m) => m.name).join(', ')}${activeMunis.length > 4 ? ` (+${activeMunis.length - 4} more)` : ''}`
          : `${primarySignalRecord?.locality || 'National / Sub-National'} (no single municipality isolated yet — select any council below)`,
    what:
      scopedEvidence.length > 0
        ? `${scopedEvidence.length} empirical signal(s) tracked at this depth${
            primarySignalRecord?.anomaly_flag
              ? ` | Ministry anomaly active (${primarySignalRecord.z_score >= 0 ? '+' : ''}${primarySignalRecord.z_score}σ)`
              : ''
          }${missingRecords.length > 0 ? ` | ${missingRecords.length} unreported fiscal/audit anchor(s)` : ''}. Latest: "${scopedEvidence[0].title}"`
        : missingRecords.length > 0
          ? `${missingRecords.length} reporting blind spot(s) on ${ministryName} (${missingRecords.map((m) => m.indicator).join('; ')}) and 0 direct mentions for this specific unit/municipality filter.`
          : `No direct empirical mentions matched this exact ${scopeLevel} slice in the current window (preserved honestly as 0 rather than imputed).`,
    when: latestDateStr
      ? earliestDateStr && earliestDateStr !== latestDateStr
        ? `Signal span ${earliestDateStr} to ${latestDateStr} (${scopedEvidence.length} dated items)`
        : `Latest empirical signal dated ${latestDateStr}`
      : `Window ${primarySignalRecord?.period || new Date().toISOString().slice(0, 7)} (no dated local mention in window)`,
  };

  const cluster = getMinistryCluster(ministryName);
  const selectedUnitObj = unitFilter
    ? unitCatalog.find((u) => u.name === unitFilter) || null
    : null;

  const mandateChain = [
    'Parliament & Cabinet (Legislative / Executive Mandate)',
    `${ministryName} (Minister & Permanent Secretary)`,
  ];
  if (unitFilter) {
    mandateChain.push(`${unitFilter} (${selectedUnitObj?.type || 'Operating Unit'})`);
  } else if (topUnit) {
    mandateChain.push(`Operating Units (${units.length} statutory directorates/parastatals; lead: ${topUnit.name})`);
  }
  if (provinceFilter || selectedMuniObj?.province) {
    mandateChain.push(`Office of the Minister of State for ${provinceFilter || selectedMuniObj.province} Provincial Affairs & Devolution`);
  }
  if (municipalityFilter) {
    mandateChain.push(`${municipalityFilter} (${selectedMuniObj?.type || 'Local Authority'} — Mayor/Chairperson, Council & Town Clerk)`);
  } else {
    mandateChain.push(`92 Urban & Rural Local Authorities (${municipalitiesAll.filter((m) => m.signalCount > 0).length} with active mentions)`);
  }

  const oversightMechanism =
    scopeLevel === 'municipality' || scopeLevel === 'province'
      ? 'Office of the Auditor-General (Local Authorities Report), Parliamentary Portfolio Committee on Local Government, and Urban/Rural District Councils Acts'
      : scopeLevel === 'unit'
        ? `Public Entities Corporate Governance Act (PECGA), Office of the Auditor-General, PRAZ, and Portfolio Committee overseeing ${ministryName}`
        : `Parliamentary Portfolio Committee on ${ministryName.split(',')[0]}, Public Accounts Committee (PAC), Treasury Expenditure Controls, and OAG Annual Audits`;

  const governanceRiskLevel =
    primarySignalRecord?.anomaly_flag && Math.abs(primarySignalRecord.z_score || 0) >= 2.5
      ? 'CRITICAL'
      : primarySignalRecord?.anomaly_flag || missingRecords.length > 0
        ? 'HIGH'
        : scopedEvidence.length >= 10
          ? 'ELEVATED'
          : 'WATCH';

  const topUnitShare = topUnit ? topUnit.sharePct : 0;
  let bureaucraticDiagnosis = '';
  if (scopeLevel === 'municipality') {
    bureaucraticDiagnosis =
      scopedEvidence.length > 0
        ? `${municipalityFilter} sits at the central–local implementation interface for ${ministryName}. ${scopedEvidence.length} empirical signal(s) show active administrative friction or directive execution at council level${missingRecords.length > 0 ? ', compounded by unreported central devolution/OAG audit anchors.' : '.'}`
        : `No direct public signals linked ${municipalityFilter} to ${ministryName} in this live window — indicating either quiet municipal operations or local reporting opacity between council committees and central portals.`;
  } else if (scopeLevel === 'province') {
    bureaucraticDiagnosis =
      `Provincial scrutiny across ${provinceFilter} tracks how central directives from ${ministryName} translate through provincial devolution structures into ${municipalities.length} tracked council(s) (${activeMunis.length} currently active in live feeds).`;
  } else if (scopeLevel === 'unit') {
    bureaucraticDiagnosis =
      `${unitFilter} (${selectedUnitObj?.type || 'Unit'}) carries ${scopedEvidence.length} matched signal(s) within ${ministryName}. Scrutinizing this operating unit isolates whether administrative bottlenecks originate in statutory policy design at Head Office or operational execution inside the implementing agency/parastatal.`;
  } else {
    bureaucraticDiagnosis =
      primarySignalRecord?.anomaly_flag
        ? `${ministryName} is experiencing a statistically abnormal directive/policy surge (${primarySignalRecord.z_score >= 0 ? '+' : ''}${primarySignalRecord.z_score}σ). ${topUnit ? `${topUnit.name} accounts for ${topUnitShare}% of mapped unit activity` : 'Activity spans multiple units'}, signaling acute bureaucratic load and downstream compliance pressure.`
        : missingRecords.length > 0
          ? `${ministryName} exhibits an active governance transparency gap (${missingRecords.length} unreported statutory fiscal/audit anchor(s)), limiting real-time public accountability over transfers and council compliance.`
          : `${ministryName} operates within normal statistical signal bounds across ${units.length} mapped operating units; drill into any specific directorate, province, or municipality below to inspect localized administrative performance.`;
  }

  const scrutinyChecks = [
    {
      dimension: 'Statutory & Policy Load',
      status: primarySignalRecord?.anomaly_flag ? 'ALERT' : 'NORMAL',
      detail: primarySignalRecord?.z_score !== null && primarySignalRecord?.z_score !== undefined
        ? `${primarySignalRecord.value ?? 0} tracked ministry signals (z = ${primarySignalRecord.z_score >= 0 ? '+' : ''}${primarySignalRecord.z_score}σ vs peer mean ${primarySignalRecord.peer_mean ?? 'N/A'})`
        : 'No numeric national signal baseline available',
    },
    {
      dimension: 'Agency / Unit Concentration',
      status: topUnitShare >= 65 && totalCombined >= 5 ? 'ELEVATED' : 'NORMAL',
      detail: topUnit
        ? `${topUnit.name} carries ${topUnit.signalCount} of ${totalCombined} signals (${topUnitShare}%) across ${units.filter((u) => u.signalCount > 0).length}/${units.length} active units`
        : 'No operating unit signals mapped yet',
    },
    {
      dimension: 'Fiscal & Audit Transparency',
      status: missingRecords.length > 0 ? 'BLIND_SPOT' : 'OBSERVED',
      detail:
        missingRecords.length > 0
          ? `${missingRecords.length} statutory anchor(s) unreported (${missingRecords.map((m) => m.indicator).join('; ')})`
          : 'No missing statutory fiscal/audit anchors flagged on this ministry record',
    },
    {
      dimension: 'Central–Local / Municipal Reach',
      status: municipalitiesAll.filter((m) => m.signalCount > 0).length > 0 ? 'ACTIVE' : 'LIMITED',
      detail: `${municipalitiesAll.filter((m) => m.signalCount > 0).length} of ${municipalitiesAll.length} tracked municipalities have direct empirical mentions in this window`,
    },
  ];

  const bureaucracyProfile = {
    scopeLevel,
    tierLabel:
      scopeLevel === 'municipality'
        ? 'Tier 5 · Municipality / Local Authority'
        : scopeLevel === 'province'
          ? 'Tier 4 · Provincial Devolution Layer'
          : scopeLevel === 'unit'
            ? 'Tier 3 · Ministry Operating Unit / Parastatal'
            : 'Tier 2 · National Ministry Portfolio',
    mandateChain,
    oversightMechanism,
    governanceRiskLevel,
    bureaucraticDiagnosis,
    scrutinyChecks,
  };

  const breadcrumb = [
    { level: 'all', label: 'All Ministries' },
    { level: 'cluster', label: cluster, value: cluster },
    { level: 'ministry', label: ministryName, value: ministryName },
  ];
  if (unitFilter) breadcrumb.push({ level: 'unit', label: unitFilter, value: unitFilter });
  if (provinceFilter) breadcrumb.push({ level: 'province', label: provinceFilter, value: provinceFilter });
  if (municipalityFilter) {
    breadcrumb.push({ level: 'municipality', label: municipalityFilter, value: municipalityFilter });
  }

  return {
    ministry: ministryName,
    cluster,
    filters: {
      unit: unitFilter || 'ALL',
      province: provinceFilter || 'ALL',
      municipality: municipalityFilter || 'ALL',
      zThreshold,
    },
    breadcrumb,
    bureaucracyProfile,
    metrics: {
      ministrySignalCount: primarySignalRecord?.value ?? 0,
      ministryZScore: primarySignalRecord?.z_score ?? null,
      ministryAnomaly: Boolean(primarySignalRecord?.anomaly_flag),
      missingAnchorsCount: missingRecords.length,
      combinedEvidenceCount: totalCombined,
      scopedEvidenceCount: scopedEvidence.length,
      activeUnitsCount: units.filter((u) => u.signalCount > 0).length,
      totalUnitsCount: units.length,
      activeMunicipalitiesCount: municipalitiesAll.filter((m) => m.signalCount > 0).length,
      totalMunicipalitiesCount: municipalitiesAll.length,
    },
    missingAnchors: missingRecords.map((r) => ({
      indicator: r.indicator,
      locality: r.locality,
      period: r.period,
      status: r.status,
      note: r.analytical_note,
    })),
    scoped4W,
    units,
    provinces,
    municipalities,
    evidence: scopedEvidence.slice(0, 25),
    targetedSource,
    generatedAt: new Date().toISOString(),
  };
}

export function summarizeDiagnostics(diagnostics, timestamp) {
  const totalRecords = diagnostics.length;
  const anomalyRecords = diagnostics.filter((r) => r.anomaly_flag).length;
  const missingRecords = diagnostics.filter((r) => r.missing_data_flag).length;
  const numericRecords = diagnostics.filter((r) => r.z_score !== null).length;

  const anomaliesByMinistry = {};
  const missingByStatus = {};

  for (const r of diagnostics) {
    if (r.anomaly_flag) {
      const m = r.ministry || 'Unknown';
      anomaliesByMinistry[m] = (anomaliesByMinistry[m] || 0) + 1;
    }
    if (r.missing_data_flag) {
      const s = r.status || 'unknown';
      missingByStatus[s] = (missingByStatus[s] || 0) + 1;
    }
  }

  return {
    total_records: totalRecords,
    anomaly_count: anomalyRecords,
    anomaly_pct: totalRecords > 0 ? Number(((100 * anomalyRecords) / totalRecords).toFixed(2)) : 0,
    missing_count: missingRecords,
    missing_pct: totalRecords > 0 ? Number(((100 * missingRecords) / totalRecords).toFixed(2)) : 0,
    numeric_records: numericRecords,
    anomalies_by_ministry: anomaliesByMinistry,
    missing_by_status: missingByStatus,
    timestamp: timestamp || new Date().toISOString(),
  };
}

/**
 * Collect real live Component 9 policy/admin telemetry across Zimbabwe's ministries.
 * Accepts optional dependency overrides (`fetchImpl`, `now`, anchors) for deterministic testing.
 */
export async function collectComponent9Telemetry(options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const now = options.now || new Date().toISOString();
  const periodYm = now.slice(0, 7);
  const existingStream = options.existingStream || COMPONENT_9_CACHE.stochasticStream;
  const treasuryDevolutionAnchor = options.treasuryDevolutionAnchor || null;
  const oagAuditAnchor = options.oagAuditAnchor || null;
  const ministryAnchors = options.ministryAnchors || {};

  // Fetch Veritas Zimbabwe (direct primary source) + resilient multi-source Zimbabwe policy RSS network in parallel
  const [
    veritasSiRes,
    veritasBillsRes,
    rssStatutoryRes,
    rssMinistryRes,
    allAfricaRes,
    pindulaRes,
    openParlyRes,
    citeRes,
    chat263Res,
    bingMinistryRes,
    bingCouncilRes,
  ] = await Promise.all([
    fetchTextSafe(VERITAS_SI_URL, VERITAS_TIMEOUT_MS, fetchImpl),
    fetchTextSafe(VERITAS_BILLS_URL, VERITAS_TIMEOUT_MS, fetchImpl),
    fetchTextSafe(GOOGLE_NEWS_STATUTORY_RSS_URL, FEED_TIMEOUT_MS, fetchImpl),
    fetchTextSafe(GOOGLE_NEWS_MINISTRY_POLICY_RSS_URL, FEED_TIMEOUT_MS, fetchImpl),
    fetchTextSafe(ALLAFRICA_ZIM_RSS_URL, FEED_TIMEOUT_MS, fetchImpl),
    fetchTextSafe(PINDULA_ZIM_RSS_URL, FEED_TIMEOUT_MS, fetchImpl),
    fetchTextSafe(OPENPARLY_ZIM_RSS_URL, FEED_TIMEOUT_MS, fetchImpl),
    fetchTextSafe(CITE_ZIM_RSS_URL, FEED_TIMEOUT_MS, fetchImpl),
    fetchTextSafe(CHAT263_ZIM_RSS_URL, FEED_TIMEOUT_MS, fetchImpl),
    fetchTextSafe(BING_NEWS_MINISTRY_RSS_URL, FEED_TIMEOUT_MS, fetchImpl),
    fetchTextSafe(BING_NEWS_COUNCIL_RSS_URL, FEED_TIMEOUT_MS, fetchImpl),
  ]);

  const veritasSiItems = veritasSiRes.ok
    ? parseVeritasHtml(veritasSiRes.text, VERITAS_SI_URL, 'si', now)
    : [];
  const veritasBillItems = veritasBillsRes.ok
    ? parseVeritasHtml(veritasBillsRes.text, VERITAS_BILLS_URL, 'bill', now)
    : [];
  const rssStatutoryItems = rssStatutoryRes.ok
    ? parseRssItems(rssStatutoryRes.text, 'statutory_news', 'Google News ZW Statutory & Bills RSS', now)
    : [];
  const rssMinistryItems = rssMinistryRes.ok
    ? parseRssItems(rssMinistryRes.text, 'ministry_policy', 'Google News ZW Ministry Policy RSS', now)
    : [];
  const allAfricaItems = allAfricaRes.ok
    ? parseRssItems(allAfricaRes.text, 'ministry_policy', 'AllAfrica Zimbabwe RSS', now)
    : [];
  const pindulaItems = pindulaRes.ok
    ? parseRssItems(pindulaRes.text, 'ministry_policy', 'Pindula News Zimbabwe RSS', now)
    : [];
  const openParlyItems = openParlyRes.ok
    ? parseRssItems(openParlyRes.text, 'statutory_news', 'OpenParlyZW Parliamentary RSS', now)
    : [];
  const citeItems = citeRes.ok
    ? parseRssItems(citeRes.text, 'ministry_policy', 'CITE Zimbabwe RSS', now)
    : [];
  const chat263Items = chat263Res.ok
    ? parseRssItems(chat263Res.text, 'ministry_policy', '263Chat Zimbabwe RSS', now)
    : [];
  const bingMinistryItems = bingMinistryRes.ok
    ? parseRssItems(bingMinistryRes.text, 'ministry_policy', 'Bing News ZW Ministry RSS', now)
    : [];
  const bingCouncilItems = bingCouncilRes.ok
    ? parseRssItems(bingCouncilRes.text, 'ministry_policy', 'Bing News ZW Local Gov RSS', now)
    : [];

  const veritasReachable = veritasSiRes.ok || veritasBillsRes.ok;
  const googleRssReachable = rssStatutoryRes.ok || rssMinistryRes.ok;
  const zimRssReachable =
    allAfricaRes.ok ||
    pindulaRes.ok ||
    openParlyRes.ok ||
    citeRes.ok ||
    chat263Res.ok ||
    bingMinistryRes.ok ||
    bingCouncilRes.ok;
  const rssReachable = googleRssReachable || zimRssReachable;
  const anyFeedReachable = veritasReachable || rssReachable;

  // Deduplicate combined empirical items by normalized title
  const dedupedItems = [];
  const seenTitles = new Set();
  for (const item of [
    ...veritasSiItems,
    ...veritasBillItems,
    ...openParlyItems,
    ...rssStatutoryItems,
    ...rssMinistryItems,
    ...allAfricaItems,
    ...pindulaItems,
    ...citeItems,
    ...chat263Items,
    ...bingMinistryItems,
    ...bingCouncilItems,
  ]) {
    const key = item.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!key || seenTitles.has(key)) continue;
    seenTitles.add(key);
    dedupedItems.push(item);
  }

  const countsByMinistry = new Map();
  for (const [ministryName] of MINISTRY_CATALOG) {
    countsByMinistry.set(ministryName, []);
  }
  countsByMinistry.set('Cross-Ministry / Unspecified', []);

  for (const item of dedupedItems) {
    const bucket = countsByMinistry.get(item.ministry) || [];
    bucket.push(item);
    countsByMinistry.set(item.ministry, bucket);
  }

  const primarySourceName = veritasReachable
    ? rssReachable
      ? 'Veritas Zimbabwe + Zimbabwe Policy RSS Network'
      : 'Veritas Zimbabwe Statutory Instruments & Bills Trackers'
    : rssReachable
      ? zimRssReachable
        ? 'Zimbabwe Policy RSS Network (AllAfrica, Pindula, OpenParly, CITE, Bing)'
        : 'Google News ZW Statutory Instruments, Bills & Ministry Policy RSS'
      : 'Veritas Zimbabwe & Zimbabwe Policy Feeds (Unavailable)';

  const primarySourceUrl = veritasReachable
    ? VERITAS_SI_URL
    : allAfricaRes.ok
      ? ALLAFRICA_ZIM_RSS_URL
      : GOOGLE_NEWS_STATUTORY_RSS_URL;
  const primaryLineage = veritasReachable ? 'Measured Directly' : 'Proxy / Estimate';

  const records = [];

  // 1. Per-Ministry Statutory, Bill & Policy Signal Counts
  for (const [ministryName, matchedItems] of countsByMinistry.entries()) {
    const anchor = ministryAnchors[ministryName] || {};
    const recordId = makeRecordId('ministry_signal', ministryName, periodYm);
    records.push({
      id: recordId,
      record_id: recordId,
      module: 'component_9_public_policy_admin',
      ministry: ministryName,
      indicator: 'Tracked Statutory Instruments, Bills & Policy Signals (Ministry-Mapped)',
      locality: anchor.locality || 'National / Sub-National',
      period: periodYm,
      cadence: 'live_weekly',
      lineage: primaryLineage,
      status: anyFeedReachable ? 'live' : 'source_unavailable',
      value: anyFeedReachable ? matchedItems.length : null,
      unit: 'count',
      source_name: primarySourceName,
      source_url: primarySourceUrl,
      fetched_at: now,
      analytical_note: anyFeedReachable
        ? `${matchedItems.length} empirical statutory/bill/policy items mapped to ${ministryName}.`
        : `All live statutory and ministry policy feeds were unavailable during fetch for ${ministryName}.`,
      metadata: {
        recent_items: matchedItems.slice(0, 5),
        matched_items: matchedItems.slice(0, 45),
        sector_note: anchor.note || null,
      },
    });
  }

  // 2. Periodic Local Government & Intergovernmental Fiscal Anchors (strict null when absent)
  const devRatio =
    typeof treasuryDevolutionAnchor?.disbursement_ratio === 'number'
      ? treasuryDevolutionAnchor.disbursement_ratio
      : null;
  const devRecordId = makeRecordId('treasury_devolution_ratio', periodYm);
  records.push({
    id: devRecordId,
    record_id: devRecordId,
    module: 'component_9_public_policy_admin',
    ministry: 'Finance, Economic Development and Investment Promotion',
    indicator: 'Devolution Transfer Execution Ratio (Disbursed vs. Budgeted)',
    locality: 'Provinces & 92 Local Authorities',
    period: treasuryDevolutionAnchor?.period || '2026 Budget / Quarterly',
    cadence: 'quarterly',
    lineage: devRatio !== null ? 'Measured Directly' : 'Proxy / Estimate',
    status: devRatio !== null ? 'cached' : 'no_reported_quantity',
    value: devRatio,
    unit: 'ratio_0_1',
    source_name:
      treasuryDevolutionAnchor?.source_name || 'Ministry of Finance Quarterly Treasury Bulletin',
    source_url: 'https://www.zimtreasury.gov.zw',
    fetched_at: now,
    analytical_note:
      devRatio !== null
        ? 'Tracks actual Treasury devolution releases against statutory/budgeted allocations.'
        : 'No reported disbursement quantity ingested; preserved as null rather than imputed.',
    metadata: {},
  });

  const qualifiedPct =
    typeof oagAuditAnchor?.qualified_or_adverse_pct === 'number'
      ? oagAuditAnchor.qualified_or_adverse_pct
      : null;
  const unapprovedBudgets =
    typeof oagAuditAnchor?.unapproved_council_budgets === 'number'
      ? oagAuditAnchor.unapproved_council_budgets
      : null;
  const oagRecordId = makeRecordId('oag_local_authorities_audit', periodYm);
  records.push({
    id: oagRecordId,
    record_id: oagRecordId,
    module: 'component_9_public_policy_admin',
    ministry: 'Local Government, Public Works and National Housing',
    indicator: 'Local Authorities Qualified/Adverse Audit Share',
    locality: 'Urban & Rural District Councils (92)',
    period: oagAuditAnchor?.period || 'Latest OAG Local Authorities Report',
    cadence: 'annual',
    lineage: qualifiedPct !== null ? 'Measured Directly' : 'Proxy / Estimate',
    status: qualifiedPct !== null ? 'cached' : 'no_reported_quantity',
    value: qualifiedPct,
    unit: 'pct',
    source_name: 'Office of the Auditor-General Zimbabwe',
    source_url: 'https://www.auditorgeneral.gov.zw',
    fetched_at: now,
    analytical_note:
      qualifiedPct !== null
        ? 'Share of audited local authorities with qualified, adverse, or disclaimed opinions.'
        : 'No structured OAG table ingested yet; preserved as null rather than imputed.',
    metadata: {},
  });

  // 3. Derived Cross-Ministry & Local Government Friction Score
  const activeMinistries = Array.from(countsByMinistry.values()).filter(
    (items) => items.length > 0
  ).length;
  const frictionScore = computeCrossMinistryFrictionScore({
    totalInstrumentSignals: dedupedItems.length,
    activeMinistriesCount: activeMinistries,
    devolutionDisbursementRatio: devRatio,
    unapprovedCouncilBudgets: unapprovedBudgets,
    auditQualifiedCouncilsPct: qualifiedPct,
  });

  const frictionRecordId = makeRecordId('cross_ministry_admin_friction', periodYm);
  records.push({
    id: frictionRecordId,
    record_id: frictionRecordId,
    module: 'component_9_public_policy_admin',
    ministry: 'Cross-Ministry / Unspecified',
    indicator: 'Cross-Ministry Policy, Administration & Local Gov Friction',
    locality: 'National / Sub-National Governance Layer',
    period: periodYm,
    cadence: 'live_weekly',
    lineage: 'Conceptual / Analytical Bucket',
    status: anyFeedReachable ? 'live' : 'cached',
    value: frictionScore,
    unit: 'score_0_100',
    source_name: 'KUVHURA Multi-Ministry & Local Gov Model',
    source_url: primarySourceUrl,
    fetched_at: now,
    analytical_note:
      'Analytical bucket combining ministry-mapped statutory/bill/policy signals, active ministry breadth, devolution transfer ratios, council budget delays, and OAG audit flags.',
    metadata: { active_ministries_count: activeMinistries },
  });

  const updatedStream = updateStochasticStream(existingStream, frictionScore, now);
  const diagnostics = buildSpatioTemporalDiagnostics(records);
  const ministryStats = groupDiagnosticsByMinistry(diagnostics);
  const diagnosticsSummary = summarizeDiagnostics(diagnostics, now);
  const anomalies = diagnostics.filter((d) => d.anomaly_flag);

  const sources = {
    veritas_si: { ok: veritasSiRes.ok, count: veritasSiItems.length, error: veritasSiRes.error },
    veritas_bills: {
      ok: veritasBillsRes.ok,
      count: veritasBillItems.length,
      error: veritasBillsRes.error,
    },
    google_news_statutory: {
      ok: rssStatutoryRes.ok,
      count: rssStatutoryItems.length,
      error: rssStatutoryRes.error,
    },
    google_news_ministry_policy: {
      ok: rssMinistryRes.ok,
      count: rssMinistryItems.length,
      error: rssMinistryRes.error,
    },
    allafrica_zim: {
      ok: allAfricaRes.ok,
      count: allAfricaItems.length,
      error: allAfricaRes.error,
    },
    pindula_zim: {
      ok: pindulaRes.ok,
      count: pindulaItems.length,
      error: pindulaRes.error,
    },
    openparly_zim: {
      ok: openParlyRes.ok,
      count: openParlyItems.length,
      error: openParlyRes.error,
    },
    cite_zim: {
      ok: citeRes.ok,
      count: citeItems.length,
      error: citeRes.error,
    },
    chat263_zim: {
      ok: chat263Res.ok,
      count: chat263Items.length,
      error: chat263Res.error,
    },
    bing_news_ministry: {
      ok: bingMinistryRes.ok,
      count: bingMinistryItems.length,
      error: bingMinistryRes.error,
    },
    bing_news_council: {
      ok: bingCouncilRes.ok,
      count: bingCouncilItems.length,
      error: bingCouncilRes.error,
    },
    primary_source: primarySourceName,
    lineage: primaryLineage,
  };

  return {
    module_id: 'component_9_public_policy_admin',
    title: 'Public Policy, Administration & Local Government (All Ministries)',
    updated_at: now,
    summary: {
      total_tracked_instruments_and_bills: dedupedItems.length,
      ministries_with_active_signals: activeMinistries,
      total_cataloged_ministries: MINISTRY_CATALOG.length,
    },
    records,
    diagnostics,
    diagnosticsSummary,
    ministryStats,
    anomalies,
    allItems: dedupedItems,
    sources,
    stochastic_stream: {
      cross_ministry_admin_friction: updatedStream,
    },
  };
}

/**
 * Refresh Component 9 in-memory cache with in-flight deduplication.
 */
export async function updateComponent9Cache(options = {}) {
  if (COMPONENT_9_CACHE.inFlightUpdate) {
    return COMPONENT_9_CACHE.inFlightUpdate;
  }

  const task = (async () => {
    try {
      const result = await collectComponent9Telemetry({
        ...options,
        existingStream: COMPONENT_9_CACHE.stochasticStream,
      });

      COMPONENT_9_CACHE.policyIndicators = {
        module_id: result.module_id,
        title: result.title,
        updated_at: result.updated_at,
        summary: result.summary,
        records: result.records,
        stochastic_stream: result.stochastic_stream,
      };
      COMPONENT_9_CACHE.diagnostics = result.diagnostics;
      COMPONENT_9_CACHE.diagnosticsSummary = result.diagnosticsSummary;
      COMPONENT_9_CACHE.ministryStats = result.ministryStats;
      COMPONENT_9_CACHE.anomalies = result.anomalies;
      COMPONENT_9_CACHE.allItems = Array.isArray(result.allItems) ? result.allItems : [];
      COMPONENT_9_CACHE.sources = result.sources;
      COMPONENT_9_CACHE.stochasticStream =
        result.stochastic_stream.cross_ministry_admin_friction;
      COMPONENT_9_CACHE.lastUpdateTime = result.updated_at;

      console.log(
        `[Component 9] Cache updated: ${result.records.length} records, ` +
          `${result.summary.total_tracked_instruments_and_bills} tracked signals, ` +
          `${result.anomalies.length} anomalies`
      );
      return result;
    } catch (error) {
      console.error('[Component 9] Cache update error:', error?.message || error);
      throw error;
    } finally {
      COMPONENT_9_CACHE.inFlightUpdate = null;
    }
  })();

  COMPONENT_9_CACHE.inFlightUpdate = task;
  return task;
}

async function ensureComponent9Loaded() {
  if (!COMPONENT_9_CACHE.policyIndicators) {
    try {
      await updateComponent9Cache();
    } catch {
      // Allow routes to respond gracefully even if live feeds fail
    }
  }
}

function buildSummaryPayload() {
  const totalRecords = COMPONENT_9_CACHE.diagnostics.length;
  const anomalyCount = COMPONENT_9_CACHE.anomalies.length;
  const ministryCount = COMPONENT_9_CACHE.ministryStats.length;
  const activeMinistries =
    COMPONENT_9_CACHE.policyIndicators?.summary?.ministries_with_active_signals || 0;
  const trackedSignals =
    COMPONENT_9_CACHE.policyIndicators?.summary?.total_tracked_instruments_and_bills || 0;
  const missingDataCount = COMPONENT_9_CACHE.diagnosticsSummary?.missing_count || 0;
  const anomalyRateNum = totalRecords > 0 ? Number(((anomalyCount / totalRecords) * 100).toFixed(2)) : 0;
  const anomalyRate = `${anomalyRateNum}%`;
  const frictionScore = COMPONENT_9_CACHE.stochasticStream?.raw ?? null;
  const frictionRegime = COMPONENT_9_CACHE.stochasticStream?.regime ?? null;

  return {
    status: COMPONENT_9_CACHE.policyIndicators ? 'healthy' : 'initializing',
    // Top-level convenience fields (directly consumed by dashboard UI)
    totalRecords,
    anomalyCount,
    ministryCount,
    activeMinistries,
    trackedSignals,
    missingDataCount,
    anomalyRate,
    frictionScore,
    frictionRegime,
    // Structured nested summary (backward compatible)
    summary: {
      totalRecords,
      anomaliesDetected: anomalyCount,
      ministriesCovered: ministryCount,
      activeMinistries,
      trackedSignals,
      missingDataCount,
      anomalyRate,
      frictionScore,
      frictionRegime,
    },
    sources: COMPONENT_9_CACHE.sources,
    lastUpdate: COMPONENT_9_CACHE.lastUpdateTime,
    nextUpdateIn: COMPONENT_9_CACHE.updateInterval,
  };
}

/**
 * Register Component 9 Express API routes at /api/component-9/*
 */
export function setupComponent9Routes(app) {
  app.get('/api/component-9/health', (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.json({
      status: COMPONENT_9_CACHE.policyIndicators ? 'healthy' : 'initializing',
      component: 'component-9',
      cacheAge: COMPONENT_9_CACHE.lastUpdateTime
        ? Date.now() - new Date(COMPONENT_9_CACHE.lastUpdateTime).getTime()
        : null,
      hasData: !!COMPONENT_9_CACHE.policyIndicators,
      recordCount: COMPONENT_9_CACHE.diagnostics.length,
      sources: COMPONENT_9_CACHE.sources,
    });
  });

  app.get('/api/component-9/indicators', async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    await ensureComponent9Loaded();
    if (!COMPONENT_9_CACHE.policyIndicators) {
      return res.status(503).json({ error: 'Policy Administration telemetry not yet loaded' });
    }
    res.json({
      records: COMPONENT_9_CACHE.policyIndicators.records || [],
      count: COMPONENT_9_CACHE.policyIndicators.records?.length || 0,
      summary: COMPONENT_9_CACHE.policyIndicators.summary,
      stochastic_stream: COMPONENT_9_CACHE.policyIndicators.stochastic_stream,
      sources: COMPONENT_9_CACHE.sources,
      lastUpdate: COMPONENT_9_CACHE.lastUpdateTime,
    });
  });

  app.get('/api/component-9/ministries', async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    await ensureComponent9Loaded();
    res.json({
      ministries: COMPONENT_9_CACHE.ministryStats || [],
      count: COMPONENT_9_CACHE.ministryStats?.length || 0,
      lastUpdate: COMPONENT_9_CACHE.lastUpdateTime,
    });
  });

  app.get('/api/component-9/diagnostics', async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    await ensureComponent9Loaded();
    res.json({
      diagnostics: COMPONENT_9_CACHE.diagnostics || [],
      summary: COMPONENT_9_CACHE.diagnosticsSummary,
      anomalyCount: COMPONENT_9_CACHE.anomalies?.length || 0,
      lastUpdate: COMPONENT_9_CACHE.lastUpdateTime,
    });
  });

  app.get('/api/component-9/anomalies', async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    await ensureComponent9Loaded();
    res.json({
      anomalies: COMPONENT_9_CACHE.anomalies || [],
      count: COMPONENT_9_CACHE.anomalies?.length || 0,
      lastUpdate: COMPONENT_9_CACHE.lastUpdateTime,
    });
  });

  app.get('/api/component-9/summary', async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    await ensureComponent9Loaded();
    res.json(buildSummaryPayload());
  });

  app.get('/api/component-9/diagnosis', async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    await ensureComponent9Loaded();

    const allowedModes = new Set([
      'full_4w',
      'anomaly_spikes',
      'blind_spots',
      'feedback_loops',
      'sector_drilldown',
    ]);
    const allowedStatuses = new Set(['ALL', 'anomalies', 'missing', 'active']);

    const rawMode = typeof req.query.mode === 'string' ? req.query.mode : 'full_4w';
    const mode = allowedModes.has(rawMode) ? rawMode : 'full_4w';
    const rawThreshold = Number(req.query.zThreshold);
    const zThreshold = Number.isFinite(rawThreshold) ? Math.max(0.5, Math.min(4.0, rawThreshold)) : 1.5;
    const rawStatus = typeof req.query.status === 'string' ? req.query.status : 'ALL';
    const status = allowedStatuses.has(rawStatus) ? rawStatus : 'ALL';
    const cluster = typeof req.query.cluster === 'string' ? req.query.cluster.slice(0, 80) : 'ALL';
    const ministry = typeof req.query.ministry === 'string' ? req.query.ministry.slice(0, 120) : 'ALL';
    const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 80) : '';

    const records = COMPONENT_9_CACHE.policyIndicators?.records || [];
    const diagnosis = buildSystemDynamicsDiagnosis(records, {
      mode,
      zThreshold,
      cluster,
      ministry,
      status,
      search,
      stochasticStream: COMPONENT_9_CACHE.stochasticStream,
    });

    res.json({
      ...diagnosis,
      sources: COMPONENT_9_CACHE.sources,
      lastUpdate: COMPONENT_9_CACHE.lastUpdateTime,
    });
  });

  app.get('/api/component-9/ministry-deep-dive', async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    await ensureComponent9Loaded();

    const ministry =
      typeof req.query.ministry === 'string' && req.query.ministry.trim()
        ? req.query.ministry.trim().slice(0, 120)
        : 'Local Government, Public Works and National Housing';
    const unit = typeof req.query.unit === 'string' ? req.query.unit.trim().slice(0, 120) : 'ALL';
    const province =
      typeof req.query.province === 'string' ? req.query.province.trim().slice(0, 80) : 'ALL';
    const municipality =
      typeof req.query.municipality === 'string'
        ? req.query.municipality.trim().slice(0, 100)
        : 'ALL';
    const rawThreshold = Number(req.query.zThreshold);
    const zThreshold = Number.isFinite(rawThreshold)
      ? Math.max(0.5, Math.min(4.0, rawThreshold))
      : 1.5;

    try {
      const records = COMPONENT_9_CACHE.policyIndicators?.records || [];
      const deepDive = await buildMinistryDeepDive(records, {
        ministry,
        unit,
        province,
        municipality,
        zThreshold,
      });
      res.json({
        ...deepDive,
        lastUpdate: COMPONENT_9_CACHE.lastUpdateTime,
      });
    } catch (error) {
      res.status(500).json({
        status: 'error',
        message: error?.message || 'Deep-dive analysis failed',
      });
    }
  });

  app.post('/api/component-9/refresh', async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    try {
      await updateComponent9Cache();
      res.json({
        status: 'success',
        message: 'Policy Administration cache refreshed',
        ...buildSummaryPayload(),
      });
    } catch (error) {
      res.status(500).json({
        status: 'error',
        message: error?.message || 'Refresh failed',
      });
    }
  });

  console.log('Component 9 routes registered at /api/component-9/*');
}

/**
 * Initialize Component 9 background periodic updates
 */
export function initComponent9Updates() {
  updateComponent9Cache().catch((err) => {
    console.warn('[Component 9] Initial load failed:', err?.message || err);
  });

  setInterval(() => {
    updateComponent9Cache().catch((err) => {
      console.warn('[Component 9] Periodic update failed:', err?.message || err);
    });
  }, COMPONENT_9_CACHE.updateInterval).unref();

  console.log('Component 9 periodic updates initialized (interval: 5 minutes)');
}

/**
 * Return current non-blocking Policy Administration readiness metadata for Sheets sync status.
 */
export function getPolicyAdminStatusSnapshot() {
  return {
    includedInSnapshot: true,
    tabs: ['Telemetry_Policy_Admin', 'Telemetry_Policy_4W_Diagnosis'],
    ready: Boolean(COMPONENT_9_CACHE.policyIndicators),
    recordCount: Array.isArray(COMPONENT_9_CACHE.policyIndicators?.records)
      ? COMPONENT_9_CACHE.policyIndicators.records.length
      : 0,
    diagnosticCount: Array.isArray(COMPONENT_9_CACHE.diagnostics)
      ? COMPONENT_9_CACHE.diagnostics.length
      : 0,
    anomalyCount: Array.isArray(COMPONENT_9_CACHE.anomalies)
      ? COMPONENT_9_CACHE.anomalies.length
      : 0,
    lastUpdate: COMPONENT_9_CACHE.lastUpdateTime || null,
  };
}

/**
 * Provide live Policy Administration & 4W System Dynamics telemetry for the Google Sheets publisher.
 */
export async function getPolicyAdminSheetsSnapshot() {
  await ensureComponent9Loaded();
  const records = Array.isArray(COMPONENT_9_CACHE.policyIndicators?.records)
    ? COMPONENT_9_CACHE.policyIndicators.records
    : [];
  const diagnostics = Array.isArray(COMPONENT_9_CACHE.diagnostics)
    ? COMPONENT_9_CACHE.diagnostics
    : [];
  const summary = buildSummaryPayload();
  const diagnosis = records.length
    ? buildSystemDynamicsDiagnosis(records, { mode: 'full_4w', zThreshold: 1.5 })
    : null;
  return {
    available: Boolean(COMPONENT_9_CACHE.policyIndicators),
    updatedAt: COMPONENT_9_CACHE.lastUpdateTime || new Date().toISOString(),
    summary,
    records,
    diagnostics,
    diagnosis,
  };
}

