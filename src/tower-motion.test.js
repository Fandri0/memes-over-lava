import test from 'node:test';
import assert from 'node:assert/strict';
import { createTowerMotion } from './tower-motion.js';

function fixture() {
  let blockHeight = 38;
  let baseHeroTop = 150;
  let hudBottom = 60;
  let layoutBottom = 900;
  let lavaHeight = 100;
  const wrap = { style: {}, get offsetHeight() { return 152; } };
  const blocks = [];
  function block() {
    const node = { dataset: {}, cloneNode: block, remove() { blocks.splice(blocks.indexOf(node), 1); }, getBoundingClientRect: () => ({ height: blockHeight }) };
    return node;
  }
  blocks.push(...Array.from({ length: 4 }, block));
  const tower = {
    querySelectorAll: () => [...blocks], querySelector: () => blocks[0],
    get firstElementChild() { return blocks[0]; },
    insertBefore: node => blocks.unshift(node),
    setAttribute(name, value) { this[name] = value; },
  };
  const view = {
    getComputedStyle: node => node === tower
      ? { getPropertyValue: () => String(blockHeight) }
      : { translate: wrap.style.translate || 'none' },
    ResizeObserver: class { observe() {} disconnect() {} },
    removeEventListener() {},
  };
  const hero = { getBoundingClientRect: () => { const top = baseHeroTop + Number.parseFloat((wrap.style.translate || '0px 0px').split(' ')[1]); return { top, bottom: top + 40 }; } };
  const hud = { getBoundingClientRect: () => ({ bottom: hudBottom }) };
  const lavaArt = { get offsetHeight() { return lavaHeight; } };
  const nodes = { '.tower-wrap': wrap, '#blocks': tower, '.hero': hero, '.hud': hud, '.lava-art': lavaArt };
  const layout = { ownerDocument: { defaultView: view }, querySelector: selector => nodes[selector], getBoundingClientRect: () => ({ height: 900, bottom: layoutBottom }) };
  let changes = 0;
  const motion = createTowerMotion(layout, () => changes++);
  return { motion, blocks, tower, wrap, get changes() { return changes; }, resize() { blockHeight = 31; baseHeroTop = 130; hudBottom = 48; layoutBottom = 850; lavaHeight = 120; } };
}

test('correct answers add blocks, then camera follows without letting the cat cross HUD', () => {
  const f = fixture();
  assert.equal(f.changes, 0, 'construction does not invoke a callback before the caller has its handle');
  f.motion.setScore(1);
  assert.equal(f.blocks.length, 5);
  assert.equal(f.motion.getMetrics().screenLift, 38);
  assert.equal(f.motion.getMetrics().cameraOffset, 0);
  const initialGap = f.motion.getMetrics().initialLavaGap;
  f.motion.setScore(50);
  const metrics = f.motion.getMetrics();
  assert.equal(f.blocks.length, 54);
  assert.equal(metrics.screenLift, 78);
  assert.equal(metrics.screenLift + metrics.cameraOffset, 50 * 38);
  assert.equal(metrics.initialLavaGap, initialGap, 'tower growth must not shift the initial lava gap');
  for (let n = 0; n < 5; n++) f.motion.refresh();
  assert.equal(f.motion.getMetrics().safeScreenLift, 78, 'refresh must not drift after moving the cat');
  f.motion.reset();
  assert.equal(f.blocks.length, 4);
  assert.equal(f.motion.getMetrics().cameraOffset, 0);
  assert.equal(f.wrap.style.translate, '0px 0px');
  assert.equal(f.tower['aria-label'], 'Блоков в башне: 4');
});

test('viewport changes retain score and recompute physical height and camera offset', () => {
  const f = fixture();
  f.motion.setScore(10);
  f.resize(); f.motion.refresh();
  const metrics = f.motion.getMetrics();
  assert.equal(metrics.score, 10);
  assert.equal(metrics.blockHeight, 31);
  assert.equal(metrics.initialLavaGap, 850 - 0.82 * 120 - (130 + 40 - 70 + 70 - 6));
  assert.equal(metrics.towerWorld, 310);
  assert.equal(metrics.screenLift + metrics.cameraOffset, 310);
  assert.ok(metrics.screenLift <= metrics.safeScreenLift);
  f.motion.destroy();
  assert.equal(f.blocks.length, 4);
});
