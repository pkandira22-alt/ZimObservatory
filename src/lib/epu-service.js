import { execFile } from 'node:child_process';
import path from 'node:path';

export function createEpuService({ directory, scriptPath, python = process.platform === 'win32' ? 'py' : 'python3', readCacheMs = 60 * 1000 }) {
  let reading;
  let cachedResult = null;
  let cachedExpiresAt = 0;

  function run(action, timeout) {
    return new Promise((resolve, reject) => {
      execFile(python, [scriptPath, action], {
        env: { ...process.env, EPU_ARCHIVE_DIR: directory },
        timeout,
        maxBuffer: 2 * 1024 * 1024,
      }, (error, stdout, stderr) => {
        if (error) {
          return reject(new Error(`EPU ${action} failed: ${stderr.trim() || error.message}`));
        }
        if (stderr.trim()) console.warn(`EPU ${action}: ${stderr.trim()}`);
        resolve(stdout);
      });
    });
  }

  function read() {
    if (cachedResult && cachedExpiresAt > Date.now()) {
      return Promise.resolve(cachedResult);
    }
    if (!reading) {
      reading = run('read', 45000).then(output => {
        const result = JSON.parse(output);
        if (result?.type !== 'epu_rss_sample' || !Array.isArray(result.series)) {
          throw new Error('Invalid EPU archive response.');
        }
        cachedResult = result;
        cachedExpiresAt = Date.now() + readCacheMs;
        return result;
      }).finally(() => { reading = null; });
    }
    return reading;
  }

  function start() {
    const collect = async () => {
      try {
        await run('collect', 25 * 60 * 1000);
        cachedResult = null;
        cachedExpiresAt = 0;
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
  return { read, start };
}
