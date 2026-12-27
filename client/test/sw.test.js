import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

// Runs the service worker with a small stand-in for the browser.
function startWorker({ windows = [] } = {}) {
  const listeners = {};
  const calls = { shown: [], opened: [] };
  const self = {
    location: { origin: 'https://app.example' },
    addEventListener: (type, listener) => { listeners[type] = listener; },
    registration: { showNotification: async (title, options) => calls.shown.push({ title, ...options }) },
    clients: {
      matchAll: async () => windows,
      openWindow: async (url) => calls.opened.push(url),
    },
  };
  const source = readFileSync('src/sw.js', 'utf8').replace('__FILES__', '[]');
  const caches = { match: async () => 'saved copy' };
  const fetch = async () => { throw new Error('offline'); };
  vm.runInNewContext(source, { self, caches, fetch, URL, AbortSignal, Response });

  async function fire(type, event) {
    let answer;
    listeners[type]({ ...event, waitUntil: (p) => { answer = p; }, respondWith: (p) => { answer = p; } });
    return answer;
  }
  return { fire, calls };
}

test('a push shows a notification that replaces the last one', async () => {
  const { fire, calls } = startWorker();
  await fire('push', { data: { json: () => ({ title: 'WICKET!', body: '38/5' }) } });
  assert.equal(calls.shown[0].title, 'WICKET!');
  assert.equal(calls.shown[0].body, '38/5');
  assert.equal(calls.shown[0].tag, 'wicket');
});

test('tapping it opens the app, or goes to the open one', async () => {
  const notification = { close() {} };
  const closed = startWorker();
  await closed.fire('notificationclick', { notification });
  assert.deepEqual(closed.calls.opened, ['/']);

  let focused = false;
  const open = startWorker({ windows: [{ focus: async () => { focused = true; } }] });
  await open.fire('notificationclick', { notification });
  assert.ok(focused);
  assert.deepEqual(open.calls.opened, []);
});

test('without internet the saved page opens, and the API is left alone', async () => {
  const { fire } = startWorker();
  const page = { method: 'GET', mode: 'navigate', url: 'https://app.example/' };
  assert.equal(await fire('fetch', { request: page }), 'saved copy');
  const apiCall = { method: 'GET', mode: 'cors', url: 'https://api.example/api/matches' };
  assert.equal(await fire('fetch', { request: apiCall }), undefined);
});
