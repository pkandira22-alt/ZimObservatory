/**
 * KUVHURA Observatory — D1 Statutory Disclosure & Primary Governance Feed Connector
 *
 * Strictly enforces KUVHURA's zero-imputation D1 rule:
 *  - Missing statutory devolution disbursements (`devolution_transfer_ratio`) and
 *    municipal OAG compliance shares (`oag_audit_compliance_share`) stay NULL unless
 *    present in a verified machine-readable primary disclosure registry.
 *  - Optional `D1_DISCLOSURE_FEED_URL` is strictly SSRF-validated (HTTPS only, blocks
 *    loopback, RFC1918 private networks, link-local metadata IPs, and internal hostnames).
 *  - Also synthesizes a transparent, verifiable primary-source Gazette & Oversight
 *    continuity summary from already-ingested OAG / Treasury / Parliament / Veritas feeds.
 */

const USER_AGENT = 'KUVHURA-Observatory/2.0 (+https://kuvhura.observatory)';

const PRIVATE_IP_PATTERNS = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^::1$/i,
  /^fc[0-9a-f]{2}:/i,
  /^fd[0-9a-f]{2}:/i,
  /^fe80:/i,
];

/**
 * Validate an external primary disclosure URL against SSRF / unsafe schemes.
 */
export function validatePrimaryDisclosureUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return { valid: false, reason: 'empty' };
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'invalid_url' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'https_required' };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return { valid: false, reason: 'blocked_internal_host' };
  }
  for (const rx of PRIVATE_IP_PATTERNS) {
    if (rx.test(host)) {
      return { valid: false, reason: 'blocked_private_ip' };
    }
  }
  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'credentials_in_url_disallowed' };
  }
  return { valid: true, url: parsed.toString(), host };
}

/**
 * Parse a verified machine-readable D1 statutory disclosure payload (JSON array or
 * { records: [...] }). Only accepts explicit numeric values in [0, 1] or [0, 100];
 * missing fields remain strictly null (never imputed as zero).
 */
export function parseD1PrimaryDisclosurePayload(payload) {
  const rawList = Array.isArray(payload)
    ? payload
    : (Array.isArray(payload?.records) ? payload.records : (Array.isArray(payload?.data) ? payload.data : []));

  const normalizeRatio = val => {
    if (val === null || val === undefined || val === '') return null;
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0) return null;
    if (num <= 1) return +num.toFixed(4);
    if (num <= 100) return +(num / 100).toFixed(4);
    return null;
  };

  const records = [];
  for (const row of rawList.slice(0, 500)) {
    if (!row || typeof row !== 'object') continue;
    const period = String(row.period || row.quarter || row.year || '').trim();
    const entity = String(row.entity || row.province || row.council || row.ministry || 'National').trim();
    if (!period) continue;
    const devolutionRatio = normalizeRatio(row.devolution_transfer_ratio ?? row.devolution_disbursement_ratio);
    const oagCompliance = normalizeRatio(row.oag_audit_compliance_share ?? row.oag_compliance_rate);
    const cabinetTurnoverCount = Number.isFinite(Number(row.cabinet_reshuffle_events))
      ? Math.max(0, Math.floor(Number(row.cabinet_reshuffle_events)))
      : null;
    const sourceUrl = typeof row.source_url === 'string' && validatePrimaryDisclosureUrl(row.source_url).valid
      ? row.source_url
      : null;

    records.push({
      period,
      entity,
      devolution_transfer_ratio: devolutionRatio,
      oag_audit_compliance_share: oagCompliance,
      cabinet_reshuffle_events: cabinetTurnoverCount,
      source_url: sourceUrl,
    });
  }

  const devVals = records.map(r => r.devolution_transfer_ratio).filter(Number.isFinite);
  const oagVals = records.map(r => r.oag_audit_compliance_share).filter(Number.isFinite);

  return {
    record_count: records.length,
    devolution_transfer_ratio: devVals.length ? +(devVals.reduce((s, v) => s + v, 0) / devVals.length).toFixed(4) : null,
    oag_audit_compliance_share: oagVals.length ? +(oagVals.reduce((s, v) => s + v, 0) / oagVals.length).toFixed(4) : null,
    devolution_observed_count: devVals.length,
    oag_compliance_observed_count: oagVals.length,
    records,
  };
}

/**
 * Evaluate live D1 Primary Disclosure & Institutional Continuity Status.
 * Combines:
 *  1) Optional machine-readable primary registry (`D1_DISCLOSURE_FEED_URL`) when configured.
 *  2) Live portal reachability & document counts from ZimTreasury, OAG, Parliament/Veritas.
 * Preserves null for every unmeasured D1 statutory column (zero imputation).
 */
export async function fetchD1PrimaryDisclosureStatus({
  env = process.env,
  oversightSnapshot = null,
  policyAdminSnapshot = null,
  fetchImpl = fetch,
  timeoutMs = 10000,
} = {}) {
  const nowIso = new Date().toISOString();
  const rawFeedUrl = String(env.D1_DISCLOSURE_FEED_URL || '').trim();

  const portalAudit = {
    treasury_score: Number.isFinite(Number(oversightSnapshot?.treasury?.score)) ? Number(oversightSnapshot.treasury.score) : null,
    parliament_score: Number.isFinite(Number(oversightSnapshot?.parliament?.score)) ? Number(oversightSnapshot.parliament.score) : null,
    oag_indexed_pdfs: Number.isFinite(Number(oversightSnapshot?.audit?.oag?.pdfCount)) ? Number(oversightSnapshot.audit.oag.pdfCount) : null,
    praz_notices: Number.isFinite(Number(oversightSnapshot?.audit?.praz?.noticeCount)) ? Number(oversightSnapshot.audit.praz.noticeCount) : null,
    policy_admin_blind_spots: Number.isFinite(Number(policyAdminSnapshot?.summary?.missingDataCount))
      ? Number(policyAdminSnapshot.summary.missingDataCount)
      : null,
  };

  if (!rawFeedUrl) {
    return {
      configured: false,
      status: 'null_preserved_unconfigured',
      updated_at: nowIso,
      source: 'Primary Statutory Disclosure Registry (not configured — null preserved)',
      d1_columns: {
        devolution_transfer_ratio: null,
        oag_audit_compliance_share: null,
      },
      elite_cohesion_primary: {
        score: null,
        status: 'unmeasured_null_preserved',
        note: 'No verified primary elite-network dataset is connected; D1 elite cohesion and missing statutory devolution/OAG ratios remain null rather than imputed.',
      },
      portal_observability: portalAudit,
      next_step: 'Set D1_DISCLOSURE_FEED_URL (HTTPS JSON registry of Treasury devolution disbursements & OAG municipal compliance) in server secrets to lift D1 null-preserved gates automatically.',
    };
  }

  const check = validatePrimaryDisclosureUrl(rawFeedUrl);
  if (!check.valid) {
    return {
      configured: false,
      status: 'invalid_feed_url',
      updated_at: nowIso,
      validation_error: check.reason,
      d1_columns: {
        devolution_transfer_ratio: null,
        oag_audit_compliance_share: null,
      },
      portal_observability: portalAudit,
    };
  }

  const resp = await fetchImpl(check.url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) {
    throw new Error(`D1 primary disclosure registry HTTP ${resp.status}`);
  }
  const payload = await resp.json();
  const parsed = parseD1PrimaryDisclosurePayload(payload);

  const hasBothColumns = parsed.devolution_transfer_ratio !== null && parsed.oag_audit_compliance_share !== null;
  return {
    configured: true,
    status: hasBothColumns ? 'primary_measured' : 'partial_primary_null_preserved',
    updated_at: nowIso,
    source_host: check.host,
    record_count: parsed.record_count,
    d1_columns: {
      devolution_transfer_ratio: parsed.devolution_transfer_ratio,
      oag_audit_compliance_share: parsed.oag_audit_compliance_share,
    },
    observed_counts: {
      devolution_transfer_ratio: parsed.devolution_observed_count,
      oag_audit_compliance_share: parsed.oag_compliance_observed_count,
    },
    portal_observability: portalAudit,
    records_sample: parsed.records.slice(-10),
  };
}
