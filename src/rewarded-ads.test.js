import test from 'node:test';
import assert from 'node:assert/strict';
import { createAds } from './rewarded-ads.js';

const tick = () => new Promise(resolve => setImmediate(resolve));
function eventTarget() {
  const listeners = new Map();
  return {
    addEventListener(name, fn) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); },
    removeEventListener(name, fn) { listeners.get(name)?.delete(fn); },
    dispatch(name, event = {}) { for (const fn of [...(listeners.get(name) ?? [])]) fn(event); },
  };
}
function bridgeMock({ supported = true, platformId = 'playgama', initialized = false, initializeError = false, sendError = false } = {}) {
  const handlers = new Set();
  let placement;
  const bridge = {
    isInitialized: initialized,
    EVENT_NAME: { REWARDED_STATE_CHANGED: 'rewarded-state-changed' },
    REWARDED_STATE: { REWARDED: 'rewarded', CLOSED: 'closed', FAILED: 'failed' },
    PLATFORM_MESSAGE: { GAME_READY: 'GAME_READY' }, readyMessages: [], initializeCount: 0,
    platform: {
      id: platformId,
      async sendMessage(message) { if (sendError) throw Error('send rejected'); bridge.readyMessages.push(message); },
    },
    async initialize() { bridge.initializeCount++; if (initializeError) throw Error('init rejected'); bridge.isInitialized = true; },
    advertisement: {
      isRewardedSupported: supported,
      on: (name, handler) => handlers.add(handler),
      off: (name, handler) => handlers.delete(handler),
      showRewarded: async value => { placement = value; },
    },
  };
  return {
    bridge, placement: () => placement,
    emit: state => [...handlers].forEach(handler => handler(state)),
    listenerCount: () => handlers.size,
  };
}
function fixture({ bridge = bridgeMock().bridge, hostname = 'game.example', search = '', loaded = true } = {}) {
  const root = eventTarget();
  const play = { disabled: !loaded };
  const document = Object.assign(eventTarget(), {
    readyState: 'complete', querySelector: selector => selector === '#play' ? play : null,
    querySelectorAll: () => [], play,
  });
  root.bridge = bridge;
  root.location = { hostname, search };
  root.document = document;
  return { root, document, play };
}
async function readyAds(mocked, options = {}) {
  const f = fixture({ bridge: mocked.bridge, ...options });
  const ads = createAds({ global: f.root, document: f.document, location: f.root.location, timeoutMs: options.timeoutMs ?? 200 });
  await tick(); await tick();
  return { ...f, ads };
}

test('initializes an injected SDK then sends Bridge GAME_READY after game loading', async () => {
  const mocked = bridgeMock();
  const f = fixture({ bridge: mocked.bridge, loaded: false });
  const ads = createAds({ global: f.root, document: f.document, location: f.root.location });
  await tick(); await tick();
  assert.equal(mocked.bridge.initializeCount, 1);
  assert.deepEqual(mocked.bridge.readyMessages, []);
  assert.equal(ads.available(), false);
  f.play.disabled = false;
  f.document.dispatch('readystatechange'); f.root.dispatch('load');
  await tick(); await tick();
  f.document.dispatch('readystatechange');
  assert.deepEqual(mocked.bridge.readyMessages, ['GAME_READY']);
  assert.equal(ads.available(), true);
});

test('does not reinitialize an initialized injected SDK', async () => {
  const mocked = bridgeMock({ initialized: true });
  const { ads } = await readyAds(mocked);
  assert.equal(mocked.bridge.initializeCount, 0);
  assert.equal(ads.available(), true);
});

test('loads the SDK asynchronously and initializes it', async () => {
  const document = Object.assign(eventTarget(), {
    readyState: 'complete', querySelector: () => ({ disabled: false }), querySelectorAll: () => [],
    createElement: () => Object.assign(eventTarget(), { style: {}, setAttribute() {} }),
    head: { append(script) { this.script = script; } },
  });
  const root = Object.assign(eventTarget(), { document, location: { hostname: 'game.example', search: '' } });
  const ads = createAds({ global: root, document });
  assert.equal(ads.available(), false);
  assert.equal(document.head.script.src, 'https://bridge.playgama.com/v1/stable/playgama-bridge.js');
  const mocked = bridgeMock(); root.bridge = mocked.bridge;
  document.head.script.dispatch('load');
  await tick(); await tick();
  assert.equal(ads.available(), true);
  assert.equal(mocked.bridge.initializeCount, 1);
});

test('rejects initialization and readiness failures', async () => {
  for (const mocked of [bridgeMock({ initializeError: true }), bridgeMock({ sendError: true })]) {
    const { ads } = await readyAds(mocked);
    assert.equal(ads.available(), false);
  }
});

test('REWARDED invokes callback synchronously once and waits for CLOSED', async () => {
  const mocked = bridgeMock(); const { ads } = await readyAds(mocked);
  let calls = 0;
  const showing = ads.show('double', () => { calls++; assert.equal(mocked.listenerCount(), 1); return true; });
  await tick(); assert.equal(mocked.placement(), 'double');
  mocked.emit('rewarded'); mocked.emit('rewarded');
  let settled = false; showing.then(() => { settled = true; });
  await tick(); assert.equal(settled, false);
  mocked.emit('closed');
  assert.equal(await showing, true);
  assert.equal(calls, 1);
  assert.equal(mocked.listenerCount(), 0);
});

test('FAILED resolves false even after a recorded asynchronous reward', async () => {
  const mocked = bridgeMock(); const { ads } = await readyAds(mocked);
  let confirm;
  const showing = ads.show('rescue', () => new Promise(resolve => { confirm = resolve; }));
  await tick(); mocked.emit('rewarded'); mocked.emit('failed');
  assert.equal(mocked.listenerCount(), 0);
  assert.equal(await showing, false);
  confirm(true);
  assert.equal(mocked.listenerCount(), 0);
});

test('CLOSED waits for a previously recorded asynchronous reward', async () => {
  const mocked = bridgeMock(); const { ads } = await readyAds(mocked);
  let confirm;
  const showing = ads.show('rescue', () => new Promise(resolve => { confirm = resolve; }));
  await tick(); mocked.emit('rewarded'); mocked.emit('closed');
  assert.equal(mocked.listenerCount(), 0);
  mocked.emit('rewarded'); confirm(true);
  assert.equal(await showing, true);
});

test('FAILED without a successful reward resolves false', async () => {
  const mocked = bridgeMock(); const { ads } = await readyAds(mocked);
  const showing = ads.show('rescue', () => { throw Error('no reward'); });
  await tick(); mocked.emit('rewarded'); mocked.emit('failed');
  assert.equal(await showing, false);
  assert.equal(mocked.listenerCount(), 0);
});

test('show timeout resolves false and unsubscribes', async () => {
  const mocked = bridgeMock(); const { ads } = await readyAds(mocked, { timeoutMs: 20 });
  const showing = ads.show('timeout', () => true);
  await tick();
  assert.equal(await showing, false);
  assert.equal(mocked.listenerCount(), 0);
});

test('blocks keyboard events through the ad, including Escape', async () => {
  const mocked = bridgeMock(); const { ads, root, document } = await readyAds(mocked);
  const showing = ads.show('rescue', () => true);
  await tick();
  const event = { preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; } };
  root.dispatch('keydown', event);
  document.dispatch('keyup', event);
  assert.equal(event.prevented, true);
  assert.equal(event.stopped, true);
  mocked.emit('rewarded'); mocked.emit('closed');
  assert.equal(await showing, true);
});

test('keeps availability false for mock/unsupported SDKs and waits for readiness', async () => {
  for (const mocked of [bridgeMock({ platformId: 'mock' }), bridgeMock({ supported: false })]) {
    const { ads } = await readyAds(mocked);
    assert.equal(ads.available(), false);
  }
  const mocked = bridgeMock(); const f = fixture({ bridge: mocked.bridge, loaded: false });
  const ads = createAds({ global: f.root, document: f.document, location: f.root.location });
  await tick(); assert.equal(ads.available(), false);
  f.play.disabled = false; f.document.dispatch('readystatechange');
});

test('localhost flags isolate SDK opt-in and demo mode', async () => {
  const document = { readyState: 'complete', querySelector: () => ({ disabled: false }) };
  assert.equal(createAds({ global: {}, location: { hostname: 'localhost', search: '?testAds' }, document }).available(), true);
  assert.equal(createAds({ global: {}, location: { hostname: 'localhost', search: '' }, document }).available(), false);
  assert.equal(createAds({ global: {}, location: { hostname: 'example.com', search: '?testAds' }, document }).available(), false);
});
