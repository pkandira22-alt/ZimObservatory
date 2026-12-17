import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('offline navigation preserves each dashboard and styles update from the network', async () => {
  const handlers = {};
  const entries = new Map([
    ['https://example.test/index.html', { body: 'home', ok: true }],
    ['./index.html', { body: 'home', ok: true }],
    ['https://example.test/observatory-layers.css', { body: 'old css', ok: true }]
  ]);
  let online = true;
  const context = {
    self: {
      location: { origin: 'https://example.test' },
      addEventListener(type, handler) { handlers[type] = handler; }
    },
    caches: {
      async open() {
        return { async put(request, response) { entries.set(request.url, response); } };
      },
      async match(request) { return entries.get(typeof request === 'string' ? request : request.url); }
    },
    fetch: async request => {
      if (!online) throw new Error('offline');
      const body = request.url.endsWith('.css') ? 'new css' : 'risk monitor';
      return { body, ok: true, clone() { return { body, ok: true }; } };
    },
    URL
  };
  runInNewContext(readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8'), context);

  async function request(url, mode = 'same-origin') {
    let response;
    const pending = [];
    handlers.fetch({
      request: { url, mode, method: 'GET' },
      respondWith(promise) { response = promise; },
      waitUntil(promise) { pending.push(promise); }
    });
    const result = await response;
    await Promise.all(pending);
    return result;
  }

  assert.equal((await request('https://example.test/systemic-risk.html', 'navigate')).body, 'risk monitor');
  assert.equal(entries.get('./index.html').body, 'home');
  assert.equal((await request('https://example.test/observatory-layers.css')).body, 'new css');
  online = false;
  assert.equal((await request('https://example.test/index.html', 'navigate')).body, 'home');
  assert.equal((await request('https://example.test/systemic-risk.html', 'navigate')).body, 'risk monitor');
  assert.equal((await request('https://example.test/observatory-layers.css')).body, 'new css');
});
