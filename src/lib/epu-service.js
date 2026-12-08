import { execFile } from 'node:child_process';
import path from 'node:path';

export function createEpuService({ directory, scriptPath, python = process.platform === 'win32' ? 'py' : 'python3', readCacheMs = 60 * 1000 }) {
  let reading;
  let cachedResult = null;
  let lastGoodResult = null;
  let cachedExpiresAt = 0;

  let backfilling = null;
  let backfillState = {
    running: false,
    started_at: null,
    finished_at: null,
    params: null,
    last_result: null,
    last_error: null,
  };

  function run(action, timeout, extraArgs = []) {
    return new Promise((resolve, reject) => {
      execFile(python, [scriptPath, action, ...extraArgs], {
        env: { ...process.env, EPU_ARCHIVE_DIR: directory },
        timeout,
        maxBuffer: 4 * 1024 * 1024,
      }, (error, stdout, stderr) => {
        if (error) {
          return reject(new Error(`EPU ${action} failed: ${stderr.trim() || error.message}`));
        }
        if (stderr.trim()) console.log(`EPU ${action} info: ${stderr.trim()}`);
        resolve(stdout);
      });
    });
  }

  function getLastGood() {
    if (!lastGoodResult) return null;
    return { ...lastGoodResult, backfill_job: { ...backfillState } };
  }

  function read({ bypassCache = false, maxWaitMs = null } = {}) {
    const effectiveCacheValid = !bypassCache && !backfillState.running && cachedResult && cachedExpiresAt > Date.now();
    if (effectiveCacheValid) {
      return Promise.resolve({ ...cachedResult, backfill_job: { ...backfillState } });
    }
    if (!reading) {
      reading = run('read', 45000).then(output => {
        const result = JSON.parse(output);
        if (result?.type !== 'epu_rss_sample' || !Array.isArray(result.series)) {
          throw new Error('Invalid EPU archive response.');
        }
        cachedResult = result;
        if (result.series.some(row => typeof row?.epu_value === 'number') || !lastGoodResult) {
          lastGoodResult = result;
        }
        cachedExpiresAt = Date.now() + (backfillState.running ? 3000 : readCacheMs);
        return { ...result, backfill_job: { ...backfillState } };
      }).catch(error => {
        if (lastGoodResult) {
          console.warn(`[EPU] Returning last known good BBD EPU snapshot after read error: ${error.message}`);
          return { ...lastGoodResult, backfill_job: { ...backfillState }, stale_fallback: true };
        }
        throw error;
      }).finally(() => { reading = null; });
    }
    if (Number.isFinite(maxWaitMs) && maxWaitMs > 0 && lastGoodResult) {
      let timer;
      return Promise.race([
        reading,
        new Promise(resolve => {
          timer = setTimeout(() => resolve({ ...lastGoodResult, backfill_job: { ...backfillState }, stale_fallback: true }), maxWaitMs);
        }),
      ]).finally(() => clearTimeout(timer));
    }
    return reading;
  }

  function validatePeriod(value, fallback) {
    const v = String(value || fallback || '').trim();
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) {
      throw new Error(`Invalid period "${v}". Expected YYYY-MM.`);
    }
    if (v < '2020-01') {
      throw new Error('Backfill start period must be 2020-01 or later.');
    }
    return v;
  }

  function startBackfill({ start, end, pages = 1 } = {}) {
    const nowIso = new Date().toISOString();
    const defaultEnd = nowIso.slice(0, 7);
    const startPeriod = validatePeriod(start, '2020-01');
    const endPeriod = validatePeriod(end, defaultEnd);
    if (startPeriod > endPeriod) {
      throw new Error('Backfill start period cannot be after end period.');
    }
    const pageCount = Math.max(1, Math.min(3, Number.parseInt(String(pages || 1), 10) || 1));
    if (backfilling) {
      return { started: false, alreadyRunning: true, state: { ...backfillState } };
    }
    backfillState = {
      running: true,
      started_at: nowIso,
      finished_at: null,
      params: { start: startPeriod, end: endPeriod, pages: pageCount },
      last_result: backfillState.last_result,
      last_error: null,
    };
    const args = ['--start', startPeriod, '--end', endPeriod, '--pages', String(pageCount)];
    backfilling = run('backfill', 30 * 60 * 1000, args)
      .then((output) => {
        let parsed = null;
        try {
          parsed = JSON.parse(output);
        } catch {
          parsed = { raw: output.trim().slice(0, 240) };
        }
        cachedExpiresAt = 0;
        void read({ bypassCache: true }).catch(() => {});
        backfillState = {
          running: false,
          started_at: backfillState.started_at,
          finished_at: new Date().toISOString(),
          params: backfillState.params,
          last_result: parsed,
          last_error: null,
        };
        return parsed;
      })
      .catch((error) => {
        backfillState = {
          running: false,
          started_at: backfillState.started_at,
          finished_at: new Date().toISOString(),
          params: backfillState.params,
          last_result: backfillState.last_result,
          last_error: error.message,
        };
        console.error(`EPU historical backfill failed: ${error.message}`);
        return null;
      })
      .finally(() => {
        backfilling = null;
      });
    return { started: true, alreadyRunning: false, state: { ...backfillState } };
  }

  function getBackfillState() {
    return { ...backfillState };
  }

  function searchArticles({ q = '', period = '', source = '', channel = '', epuOnly = true, limit = 40 } = {}) {
    const cleanQ = String(q || '').trim().slice(0, 80);
    const cleanPeriod = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(period || '').trim()) ? String(period).trim() : '';
    const allowedSources = new Set([
      'The Herald', 'The Chronicle', 'NewsDay', 'Daily News',
      'Business Weekly', 'The Financial Gazette', 'Zimbabwe Independent',
    ]);
    const cleanSource = allowedSources.has(String(source || '').trim()) ? String(source).trim() : '';
    const allowedChannels = new Set(['monetary', 'currency', 'fiscal', 'trade', 'regulatory']);
    const cleanChannel = allowedChannels.has(String(channel || '').trim().toLowerCase())
      ? String(channel).trim().toLowerCase()
      : '';
    const safeLimit = Math.max(1, Math.min(50, Number.parseInt(String(limit || 40), 10) || 40));
    const args = ['--limit', String(safeLimit)];
    if (cleanQ) args.push('--q', cleanQ);
    if (cleanPeriod) args.push('--period', cleanPeriod);
    if (cleanSource) args.push('--source', cleanSource);
    if (cleanChannel) args.push('--channel', cleanChannel);
    if (epuOnly === false || epuOnly === 'false' || epuOnly === '0') args.push('--all');
    return run('search', 15000, args).then(output => JSON.parse(output));
  }

  function start() {
    // Pre-warm the BBD EPU snapshot immediately so AI Copilot and Export routes never face a cold miss
    void read({ bypassCache: true }).catch(err => {
      console.warn(`[EPU] Startup pre-warm read skipped: ${err?.message || err}`);
    });
    const collect = async () => {
      try {
        await run('collect', 25 * 60 * 1000);
        cachedExpiresAt = 0;
        await read({ bypassCache: true }).catch(() => {});
      } catch (error) {
        console.error(`EPU collection failed: ${error.message}`);
      }
      setTimeout(collect, 30 * 60 * 1000).unref();
    };
    void collect();
  }

  if (!directory || !path.isAbsolute(directory)) {
    throw new Error('EPU_ARCHIVE_DIR must be an absolute directory path.');
  }
  return { read, getLastGood, start, startBackfill, getBackfillState, searchArticles };
}
