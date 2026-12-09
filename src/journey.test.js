import test from 'node:test';
import assert from 'node:assert/strict';
import { createJourney, stageForRound } from './journey.js';

test('50 memes split into rounds 1–16, 17–33 and 34–50; last round leads outside', () => {
  assert.deepEqual([1, 16, 17, 33, 34, 49, 50].map(n => stageForRound(n, 50)), [0, 0, 1, 1, 2, 2, 2]);
  assert.deepEqual([33, 34, 66, 67, 100].map(n => stageForRound(n, 100)), [0, 1, 1, 2, 2]);
});

test('scenery covers the viewport without tiles, blends locations, supports retry and reset', async t => {
  const saved = new Map(['document', 'window', 'Image', 'ResizeObserver', 'requestAnimationFrame', 'cancelAnimationFrame'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  t.after(() => { for (const [k, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, k, descriptor); else delete globalThis[k]; } });
  let time = 0, fail = null, reduced = false, frameImages = new Set(), blendedFrame = false;
  let viewportWidth = 0, viewportHeight = 0;
  const ctx = {
    globalAlpha: 1,
    setTransform() {}, clearRect(x, y, width, height) { frameImages = new Set(); viewportWidth = width; viewportHeight = height; },
    drawImage(image, ...args) {
      assert(args.every(Number.isFinite));
      assert.ok(!frameImages.has(image.src), 'each image is drawn once, without repeated tiles');
      frameImages.add(image.src);
      assert.ok(frameImages.size <= 2);
      if (frameImages.size === 2 && this.globalAlpha > 0 && this.globalAlpha < 1) blendedFrame = true;
      const [x, y, width, height] = args.slice(4);
      assert.ok(x <= 0 && y <= 0, 'artwork reaches the top and left edges');
      assert.ok(x + width >= viewportWidth - .001 && y + height >= viewportHeight - .001, 'artwork covers the bottom and right edges');
    },
  };
  globalThis.document = { createElement: () => ({ setAttribute() {}, style: {}, getContext: () => ctx }) };
  globalThis.window = { devicePixelRatio: 1, matchMedia: query => ({ get matches() { return query.includes('reduced-motion') && reduced; } }) };
  globalThis.ResizeObserver = class { observe() {} };
  globalThis.Image = class {
    width = 1672; height = 941;
    set src(value) { this.source = value; queueMicrotask(() => { if (value === fail) this.onerror(); else this.onload(); }); }
    get src() { return this.source; }
  };
  globalThis.requestAnimationFrame = fn => { time += 25; queueMicrotask(() => fn(time)); return time; };
  globalThis.cancelAnimationFrame = () => {};
  const classes = new Set();
  const root = { prepend() {}, dataset: {}, getBoundingClientRect: () => ({ width: 900, height: 600 }), classList: { add: v => classes.add(v), remove: v => classes.delete(v) } };
  const journey = createJourney(root);
  await journey.init();
  await journey.transitionTo(1);
  assert.equal(root.dataset.stage, '1');
  assert.ok(blendedFrame, 'location changes dissolve instead of switching on a hard seam');
  journey.setCameraOffset(20000);
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(!classes.has('is-ascending'));
  fail = '/assets/stage-3-sunlit-exit.webp';
  // Preloading may already have cached this image; use a fresh controller for retry.
  const retryJourney = createJourney(root);
  await retryJourney.init();
  await assert.rejects(retryJourney.transitionTo(2));
  assert.ok(!classes.has('is-ascending'));
  fail = null;
  reduced = true;
  await retryJourney.transitionTo(2);
  await retryJourney.transitionTo(3);
  assert.equal(root.dataset.stage, '3');
  await retryJourney.reset();
  assert.equal(root.dataset.stage, '0');
});
