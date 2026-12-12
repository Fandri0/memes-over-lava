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
  let time = 0, fail = null, reduced = false, blendedFrame = false, checkGeometry = false;
  const gradients = [];
  const contexts = [];
  function makeContext() {
    return { globalAlpha: 1, globalCompositeOperation: 'source-over',
      setTransform() {}, clearRect() {},
      createLinearGradient(x0, y0, x1, y1) { const g = { x0, y0, x1, y1, stops: [] }; gradients.push(g); return { addColorStop(at, color) { g.stops.push([at, color]); } }; },
      fillRect() {
        if (this.globalCompositeOperation === 'destination-in' && checkGeometry) {
          const gradient = gradients.at(-1);
          const [, mainY, , mainHeight] = contexts[0].lastImageRect;
          const [, nextY, , nextHeight] = this.lastImageRect;
          assert.ok(mainY <= Math.max(0, gradient.y0) + .01, 'main image begins above the mask');
          assert.ok(mainY + mainHeight >= 696 - .01, 'main image covers the viewport bottom');
          assert.ok(nextY <= 0, 'new image begins above the viewport');
          assert.ok(nextY + nextHeight >= Math.min(696, gradient.y1) - .01, 'new image covers the mask');
        }
      },
      drawImage(image, ...args) {
        assert(args.every(Number.isFinite), 'canvas draw coordinates are finite');
        this.lastImageRect = args.length === 8 ? args.slice(4) : args.slice(0, 4);
        if (contexts[0] === this && contexts.length === 2 && args.length === 8 && !('src' in image)) blendedFrame = true;
      },
    };
  }
  globalThis.document = { createElement: () => ({ setAttribute() {}, style: {}, getContext: () => { const ctx = makeContext(); contexts.push(ctx); return ctx; } }) };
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
  assert.equal(contexts.length, 2, 'scene and destination-in mask use separate canvas contexts');
  journey.setRound(14, 50);
  journey.setRound(15, 50);
  journey.setRound(16, 50);
  await new Promise(resolve => setImmediate(resolve));
  const previewGradient = gradients.at(-1);
  assert.ok(previewGradient, 'preview paints a vertical destination-in gradient');
  assert.equal(previewGradient.x0, 0); assert.equal(previewGradient.x1, 0);
  assert.ok(Math.abs(previewGradient.y0 / 696 - (1.5 * .34 - .5)) < .03, 'preview reaches the expected upper mask edge near p=.34');
  assert.ok(Math.abs(previewGradient.y1 / 696 - 1.5 * .34) < .03, 'preview reaches the expected lower mask edge near p=.34');
  assert.deepEqual(contexts[1].globalCompositeOperation, 'source-over');
  checkGeometry = true;
  await journey.transitionTo(1);
  assert.ok(Math.abs(gradients[gradients.indexOf(previewGradient) + 1].y1 - previewGradient.y1) < .01, 'transition starts at the preview mask edge');
  assert.ok(Math.abs(gradients.at(-1).y0 - 696) < .01, 'transition mask reaches the viewport bottom');
  assert.equal(root.dataset.stage, '1');
  assert.ok(blendedFrame, 'location changes composite the masked preview');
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
