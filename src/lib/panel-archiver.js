import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

function readArchiveSafe(filePath) {
  try {
    if (!filePath || !existsSync(filePath)) return [];
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.snapshots)) return parsed.snapshots;
  } catch {
    // ignore malformed archive
  }
  return [];
}

function writeArchiveSafe(filePath, payload) {
  try {
    if (!filePath) return false;
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    return true;
  } catch {
    return false;
  }
}

export function loadDailyPanelArchive({ repoPath, fallbackPath = null } = {}) {
  const repoRows = readArchiveSafe(repoPath);
  const fbRows = fallbackPath && fallbackPath !== repoPath ? readArchiveSafe(fallbackPath) : [];
  const byDate = new Map();
  for (const row of [...repoRows, ...fbRows]) {
    if (row && typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date)) {
      byDate.set(row.date, row);
    }
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function buildDailyPanelSnapshot({
  date = new Date().toISOString().slice(0, 10),
  timelineEntry = null,
  epuPayload = null,
  socialTrends = null,
  gdeltLatest = null,
  macroData = null,
  policyAdminData = null,
  provincialData = null,
  durability = null
} = {}) {
  const epuChannels = {};
  const series = epuPayload?.categorical_epu?.series || epuPayload?.categorical_series || {};
  for (const [key, arr] of Object.entries(series)) {
    if (Array.isArray(arr) && arr.length) {
      const last = arr[arr.length - 1];
      epuChannels[key] = {
        index: Number.isFinite(Number(last?.index)) ? +Number(last.index).toFixed(2) : null,
        share_pct: Number.isFinite(Number(last?.share_pct ?? last?.share)) ? +Number(last.share_pct ?? last.share).toFixed(2) : null,
        articles: Number.isFinite(Number(last?.epu_articles ?? last?.count)) ? Number(last.epu_articles ?? last.count) : null
      };
    }
  }

  const platforms = {};
  for (const p of socialTrends?.platformBreakdown || []) {
    if (p?.platform) {
      platforms[p.platform] = {
        count: Number.isFinite(Number(p.count)) ? Number(p.count) : 0,
        status: p.status || 'unknown'
      };
    }
  }

  const ministries = Array.isArray(policyAdminData?.ministries)
    ? policyAdminData.ministries.map(m => ({
        ministry: m.ministry || m.name || '',
        indicator: m.indicator || '',
        value: m.missing_data_flag ? null : (Number.isFinite(Number(m.value)) ? Number(m.value) : null),
        missing_data_flag: Boolean(m.missing_data_flag),
        friction_score: Number.isFinite(Number(m.friction_score ?? m.friction)) ? +Number(m.friction_score ?? m.friction).toFixed(2) : null,
        si_count: Number.isFinite(Number(m.si_count ?? m.statutory_instruments)) ? Number(m.si_count ?? m.statutory_instruments) : null
      }))
    : [];

  const provinces = Array.isArray(provincialData)
    ? provincialData.map(p => ({
        province: p.province || p.name || '',
        iefr: Number.isFinite(Number(p.iefr ?? p.iefr_score)) ? +Number(p.iefr ?? p.iefr_score).toFixed(3) : null,
        fews_ipc_phase: Number.isFinite(Number(p.fews_ipc_phase ?? p.ipc_phase ?? p.fews_phase)) ? Number(p.fews_ipc_phase ?? p.ipc_phase ?? p.fews_phase) : null,
        stress_index: Number.isFinite(Number(p.stress_index ?? p.stress)) ? +Number(p.stress_index ?? p.stress).toFixed(3) : null
      }))
    : [];

  return {
    date,
    recorded_at: new Date().toISOString(),
    regime_durability: durability,
    systemic_risk: {
      phi: Number.isFinite(Number(timelineEntry?.phi)) ? +Number(timelineEntry.phi).toFixed(2) : null,
      fsi: Number.isFinite(Number(timelineEntry?.fsi)) ? +Number(timelineEntry.fsi).toFixed(2) : null,
      markov_crisis_prob: Number.isFinite(Number(timelineEntry?.markov_crisis_prob)) ? +Number(timelineEntry.markov_crisis_prob).toFixed(2) : null,
      hansard_friction: Number.isFinite(Number(timelineEntry?.hansard_friction)) ? +Number(timelineEntry.hansard_friction).toFixed(2) : null,
      treasury_friction: Number.isFinite(Number(timelineEntry?.treasury_friction)) ? +Number(timelineEntry.treasury_friction).toFixed(2) : null
    },
    macro_rbz: {
      rbz_policy_rate: Number.isFinite(Number(macroData?.rbz_policy_rate)) ? Number(macroData.rbz_policy_rate) : null,
      zwg_usd: Number.isFinite(Number(macroData?.zwg_usd)) ? Number(macroData.zwg_usd) : null,
      gold_usd_oz: Number.isFinite(Number(macroData?.gold_usd_oz)) ? Number(macroData.gold_usd_oz) : null,
      wb_debt_gni_pct: Number.isFinite(Number(macroData?.wb_debt_gni_pct)) ? Number(macroData.wb_debt_gni_pct) : null,
      imf_gdp_pct: Number.isFinite(Number(macroData?.imf_gdp_pct)) ? Number(macroData.imf_gdp_pct) : null
    },
    epu: (() => {
      const epuLatest = epuPayload?.latest
        || (Array.isArray(epuPayload?.series) && epuPayload.series.length ? epuPayload.series[epuPayload.series.length - 1] : null);
      const idx = epuLatest?.epu_value ?? epuLatest?.index ?? epuLatest?.epu ?? epuLatest?.value;
      const countsSum = epuLatest?.counts && typeof epuLatest.counts === 'object'
        ? Object.values(epuLatest.counts).reduce((s, c) => s + Number(c?.total || 0), 0)
        : null;
      const arts = epuLatest?.total_articles ?? epuLatest?.totalArticles ?? epuLatest?.article_count ?? countsSum;
      return {
        composite_index: Number.isFinite(Number(idx)) ? +Number(idx).toFixed(2) : null,
        total_articles: Number.isFinite(Number(arts)) ? Number(arts) : null,
        channels: epuChannels
      };
    })(),
    social_5_platforms: {
      total_posts: Number.isFinite(Number(socialTrends?.totalPosts ?? timelineEntry?.social_volume))
        ? Number(socialTrends?.totalPosts ?? timelineEntry?.social_volume)
        : null,
      platforms
    },
    gdelt_events: gdeltLatest
      ? {
          date: gdeltLatest.date,
          total_events: gdeltLatest.total_events,
          protest_events: gdeltLatest.protest_events,
          coercion_events: gdeltLatest.coercion_events,
          unrest_composite: gdeltLatest.unrest_composite,
          avg_goldstein: gdeltLatest.avg_goldstein
        }
      : null,
    ministries_22: ministries,
    provinces_10: provinces
  };
}

export function upsertDailyPanelSnapshot(snapshot, { repoPath, fallbackPath = null } = {}) {
  const existing = loadDailyPanelArchive({ repoPath, fallbackPath });
  const byDate = new Map(existing.map(r => [r.date, r]));
  if (snapshot && snapshot.date) {
    byDate.set(snapshot.date, snapshot);
  }
  const merged = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-730);
  const payload = {
    schema_version: 'kuvhura_daily_panel_archive_v1',
    updated_at: new Date().toISOString(),
    archived_days: merged.length,
    snapshots: merged
  };
  let saved = false;
  if (repoPath) saved = writeArchiveSafe(repoPath, payload) || saved;
  if (fallbackPath && fallbackPath !== repoPath) saved = writeArchiveSafe(fallbackPath, payload) || saved;
  return { saved, snapshots: merged };
}

export function summarizeDailyPanelArchive(snapshots = []) {
  const list = Array.isArray(snapshots) ? snapshots : [];
  const ministryPanelDays = list.filter(s => Array.isArray(s.ministries_22) && s.ministries_22.length >= 10).length;
  const provincePanelDays = list.filter(s => Array.isArray(s.provinces_10) && s.provinces_10.length >= 5).length;
  const epuPanelDays = list.filter(s => Number.isFinite(s?.epu?.composite_index)).length;
  const gdeltPanelDays = list.filter(s => Number.isFinite(s?.gdelt_events?.unrest_composite)).length;
  const latest = list.length ? list[list.length - 1] : null;
  return {
    total_archived_days: list.length,
    earliest_date: list.length ? list[0].date : null,
    latest_date: latest ? latest.date : null,
    ministry_panel_days: ministryPanelDays,
    province_panel_days: provincePanelDays,
    epu_panel_days: epuPanelDays,
    gdelt_panel_days: gdeltPanelDays,
    ministry_causal_panel_ready: ministryPanelDays >= 6,
    province_causal_panel_ready: provincePanelDays >= 6,
    required_panel_days_for_did: 6
  };
}
