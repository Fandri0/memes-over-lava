import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRoundGenerator } from './meme-rounds.js';
import { stageForRound, STAGES } from './journey.js';

async function setup() {
  const frames = new Map();
  const timers = new Map();
  const documentListeners = new Map();
  let frameId = 0, timerId = 0, now = 0, failTransition = false;
  const moves = [];
  class Element {
    textContent = ''; hidden = false; disabled = false; inert = false; dataset = {}; children = new Map(); listeners = new Map();
    style = { values: new Map(), setProperty(k, v) { this.values.set(k, v); }, removeProperty(k) { this.values.delete(k); } };
    constructor() {
      const classes = new Set();
      this.classList = { add: (...v) => v.forEach(x => classes.add(x)), remove: (...v) => v.forEach(x => classes.delete(x)), contains: x => classes.has(x), toggle: (x, on) => { if (on ?? !classes.has(x)) classes.add(x); else classes.delete(x); } };
    }
    setAttribute() {} append() {} focus() {} replaceChildren(image) { this.children.set('img', image); }
    querySelector(s) { if (!this.children.has(s)) this.children.set(s, new Element()); return this.children.get(s); }
    addEventListener(name, fn) { this.listeners.set(name, fn); }
    getBoundingClientRect() { return { top: 1000, height: 80, bottom: 200 }; }
  }
  const elements = new Map();
  const document = { body: new Element(), hidden: false, createElement: () => new Element(), addEventListener: (name, fn) => documentListeners.set(name, fn), querySelector: s => { if (!elements.has(s)) elements.set(s, new Element()); return elements.get(s); } };
  const answers = Array.from({ length: 4 }, () => new Element());
  document.querySelectorAll = () => answers;
  const journey = { setCameraOffset() {}, setRound() {}, init: async () => {}, reset: async () => { moves.push('reset'); }, transitionTo: async stage => { if (failTransition) throw new Error('test network failure'); moves.push(stage); } };
  let towerScore = 0;
  const towerMotion = { setScore: value => { towerScore = value; }, reset: () => { towerScore = 0; }, getMetrics: () => ({ blockHeight: 38, cameraOffset: 0 }) };
  const store = new Map();
  const setTimer = (fn, delay = 0) => { const id = ++timerId; timers.set(id, { at: now + Math.max(0, Number(delay) || 0), fn }); return id; };
  const clearTimer = id => timers.delete(id);
  const window = { addEventListener() {}, setTimeout: setTimer, clearTimeout: clearTimer, matchMedia: () => ({ matches: false }) };
  const context = {
    document, window, createRoundGenerator, stageForRound, STAGES, createJourney: () => journey, createTowerMotion: () => towerMotion,
    installLavaEffects() {}, installCaveLife() {}, installHeroAnimation: () => ({ destroy() {} }), installPreviewMode: () => null,
    requestAnimationFrame: fn => { frames.set(++frameId, fn); return frameId; }, cancelAnimationFrame: id => frames.delete(id),
    setTimeout: setTimer, clearTimeout: clearTimer, performance: { now: () => now },
    localStorage: { getItem: k => store.get(k), setItem: (k, v) => store.set(k, v) },
    fetch: async () => ({ ok: true, json: async () => JSON.parse(fs.readFileSync('assets/memes/manifest.json', 'utf8')) }),
    Audio: class { currentTime = 0; duration = 4; paused = true; preload = ''; addEventListener() {} load() {} pause() { this.paused = true; } play() { this.paused = false; return Promise.resolve(); } },
  };
  const source = fs.readFileSync('src/game.js', 'utf8').replace(/^import .*;\r?\n/gm, '');
  vm.runInNewContext(source + '\n globalThis.gameTest = { get level(){return level}, get state(){return gameState}, get target(){return currentRound.target.id}, get score(){return score}, get ready(){return gameReady}, get preview(){return previewMode}, selectAnswer, advanceRound, restartGame, setPaused, beginMelting, showGameOver, enablePreviewMode, previewJumpTo, previewNextLevel, previewNextStage, previewFinish, previewRestart };', context);
  await new Promise(resolve => setImmediate(resolve));
  const api = context.gameTest;
  function runFrame() {
    const work = [...frames.entries()];
    for (const [id, fn] of work) {
      if (!frames.has(id)) continue;
      frames.delete(id);
      fn(now);
    }
  }
  const settleCollision = () => { now += 1000; runFrame(); };
  async function elapse(ms) {
    const target = now + ms;
    while (true) {
      const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > target) break;
      timers.delete(next[0]);
      now = next[1].at;
      next[1].fn();
    }
    now = target;
    runFrame();
    await new Promise(resolve => setImmediate(resolve));
  }
  function dispatchDocument(name) { documentListeners.get(name)?.(); }
  return { api, elements, moves, answers, document, dispatchDocument, elapse, get towerScore() { return towerScore; }, correct: () => { api.selectAnswer(answers.find(a => a.dataset.memeId === api.target)); settleCollision(); }, failTransition: v => { failTransition = v; }, settleCollision };
}

test('only correct answers grow the tower and score; every answer raises lava once', async () => {
  const h = await setup();
  const lavaRise = () => Number.parseFloat(h.elements.get('.layout').style.values.get('--lava-rise'));
  h.api.selectAnswer(h.answers.find(a => a.dataset.memeId === h.api.target));
  assert.equal(h.api.score, 1);
  assert.equal(h.towerScore, 1);
  assert.equal(lavaRise(), 38 * .55);
  h.api.selectAnswer(h.answers[0]);
  assert.equal(h.api.score, 1, 'double clicks do not score twice');
  assert.equal(lavaRise(), 38 * .55);
  await h.api.advanceRound();
  assert.equal(h.api.level, 1, 'cannot skip the movement/collision check');
  h.settleCollision(); await h.api.advanceRound();
  h.api.selectAnswer(h.answers.find(a => a.dataset.memeId !== h.api.target));
  assert.equal(h.api.score, 1);
  assert.equal(h.towerScore, 1);
  assert.equal(lavaRise(), 2 * 38 * .55);
  h.settleCollision(); await h.api.advanceRound();
  h.correct();
  assert.equal(h.api.score, 2);
  assert.equal(h.towerScore, 2);
  assert.equal(lavaRise(), 3 * 38 * .55);
});

test('full run uses 50 different memes, blocks actions during ascent, wins and restarts', async () => {
  const h = await setup();
  assert.equal(h.api.ready, true);
  const seen = new Set();
  for (let n = 1; n <= 50; n++) {
    assert.equal(h.api.level, n);
    assert.ok(!seen.has(h.api.target)); seen.add(h.api.target);
    h.correct();
    const advance = h.api.advanceRound();
    if ([16, 33, 50].includes(n)) {
      assert.equal(h.api.state, 'ascending');
      const score = h.api.score;
      h.api.selectAnswer(h.answers[0]);
      const duplicate = h.api.advanceRound();
      h.api.setPaused(true);
      assert.equal(h.api.state, 'ascending');
      assert.equal(h.api.score, score);
      await duplicate;
    }
    await advance;
  }
  assert.equal(h.api.state, 'won');
  assert.equal(h.api.level, 50);
  assert.equal(h.api.score, 50);
  assert.deepEqual(h.moves, [1, 2, 3]);
  await h.api.advanceRound();
  assert.equal(h.api.level, 50);
  await h.api.restartGame();
  assert.equal(h.api.state, 'playing');
  assert.equal(h.api.level, 1);
  assert.equal(h.api.score, 0);
  assert.equal(h.moves.at(-1), 'reset');
});

test('failed background load retries automatically after three seconds', async () => {
  const h = await setup();
  for (let n = 1; n < 16; n++) { h.correct(); await h.api.advanceRound(); }
  h.correct(); h.failTransition(true);
  await h.api.advanceRound();
  assert.equal(h.api.state, 'playing');
  assert.equal(h.api.level, 16);
  assert.match(h.elements.get('#game-status').textContent, /Повторяем через несколько секунд/);

  h.failTransition(false);
  await h.elapse(2999);
  assert.equal(h.api.level, 16, 'retry waits for the full delay');
  await h.elapse(1);
  assert.equal(h.api.level, 17);
  assert.deepEqual(h.moves, [1]);
});

test('answer auto-advances after 1400ms without calling advanceRound', async () => {
  const h = await setup();
  h.api.selectAnswer(h.answers.find(a => a.dataset.memeId === h.api.target));
  await h.elapse(1000);
  assert.equal(h.api.level, 1);
  await h.elapse(1000);
  assert.equal(h.api.level, 2);
});

test('pause and hidden tab restart the automatic delay after resuming', async () => {
  const h = await setup();
  h.api.selectAnswer(h.answers.find(a => a.dataset.memeId === h.api.target));
  await h.elapse(1000);
  h.api.setPaused(true);
  await h.elapse(5000);
  assert.equal(h.api.level, 1);
  h.api.setPaused(false);
  await h.elapse(1399);
  assert.equal(h.api.level, 1);
  await h.elapse(1);
  assert.equal(h.api.level, 2);

  h.api.selectAnswer(h.answers.find(a => a.dataset.memeId === h.api.target));
  await h.elapse(600);
  h.document.hidden = true;
  h.dispatchDocument('visibilitychange');
  await h.elapse(4000);
  assert.equal(h.api.level, 2);
  h.document.hidden = false;
  h.dispatchDocument('visibilitychange');
  await h.elapse(1399);
  assert.equal(h.api.level, 2);
  await h.elapse(1);
  assert.equal(h.api.level, 3);
});

test('auto-advance waits for the pending collision check', async () => {
  const h = await setup();
  h.api.selectAnswer(h.answers.find(a => a.dataset.memeId !== h.api.target));
  await h.elapse(700);
  assert.equal(h.api.level, 1);
  await h.elapse(100);
  assert.equal(h.api.level, 1, 'collision clears before the result delay elapses');
  await h.elapse(600);
  assert.equal(h.api.level, 2);
});

test('wrong final answer waits for collision check; a surviving cat can finish, melting cannot', async () => {
  const h = await setup();
  for (let n = 1; n < 50; n++) { h.correct(); await h.api.advanceRound(); }
  h.api.selectAnswer(h.answers.find(a => a.dataset.memeId !== h.api.target));
  await h.api.advanceRound();
  assert.equal(h.api.state, 'playing');
  h.settleCollision(); await h.api.advanceRound();
  assert.equal(h.api.state, 'won');
  assert.equal(h.api.score, 49);
  await h.api.restartGame();
  h.api.beginMelting(); h.api.showGameOver();
  assert.equal(h.api.state, 'lost');
  await h.api.advanceRound();
  assert.equal(h.api.state, 'lost');
  await h.api.restartGame();
  assert.equal(h.api.state, 'playing');
  assert.equal(h.api.level, 1);
});

test('preview mode fast-forwards levels, locations and the finish, then restarts', async () => {
  const h = await setup();
  assert.equal(h.api.preview, false);
  assert.equal(h.api.enablePreviewMode(), true);
  assert.equal(h.api.preview, true);

  await h.api.previewJumpTo(17);
  assert.equal(h.api.level, 17);
  assert.equal(h.api.score, 16);
  assert.equal(h.api.state, 'playing');
  assert.deepEqual(h.moves, [1]);

  await h.api.previewNextStage();
  assert.equal(h.api.level, 34);
  assert.equal(h.api.score, 33);
  assert.deepEqual(h.moves, [1, 2]);

  await h.api.previewNextStage();
  assert.equal(h.api.level, 50);
  assert.equal(h.api.score, 50);
  assert.equal(h.api.state, 'won');
  assert.deepEqual(h.moves, [1, 2, 3]);

  assert.equal(await h.api.previewNextStage(), false);
  assert.equal(h.api.state, 'won');

  await h.api.previewRestart();
  assert.equal(h.api.level, 1);
  assert.equal(h.api.score, 0);
  assert.equal(h.api.state, 'playing');
  assert.equal(h.moves.at(-1), 'reset');

  await h.api.previewNextLevel();
  assert.equal(h.api.level, 2);
  assert.equal(h.api.score, 1);
  assert.deepEqual(h.moves, [1, 2, 3, 'reset']);
});




