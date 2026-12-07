import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEpuService } from '../src/lib/epu-service.js';

const scriptPath = fileURLToPath(new URL('../epu_collector.py', import.meta.url));
const python = process.env.TEST_PYTHON_COMMAND || 'python3';

test('backend reads the EPU archive on its configured disk', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'epu-service-'));
  try {
    const service = createEpuService({ directory, scriptPath, python });
    const sample = await service.read();
    assert.equal(sample.type, 'epu_rss_sample');
    assert.equal(sample.available, false);
    assert.deepEqual(sample.series, []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('backend reports archive errors instead of returning a sample', async () => {
  const directory = path.join(tmpdir(), `missing-epu-${process.pid}`, 'archive');
  const service = createEpuService({ directory, scriptPath, python });
  await assert.rejects(service.read(), /EPU read failed/);
});

test('backend searches stored articles via CLI without shell injection', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'epu-search-'));
  try {
    const service = createEpuService({ directory, scriptPath, python });
    await service.read();
    const result = await service.searchArticles({ q: 'zig', channel: 'currency', limit: 10 });
    assert.equal(result.ok, true);
    assert.deepEqual(result.articles, []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

