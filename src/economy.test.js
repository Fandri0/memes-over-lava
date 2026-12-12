import test from 'node:test';
import assert from 'node:assert/strict';
import { items } from './catalog.js';
import { createEconomy } from './economy.js';
import { PROFILE_KEY } from './profile.js';

class MemoryStorage {
  data = new Map();
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}

function withStorage(storage, callback) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  try { return callback(); }
  finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  }
}

test('catalog lists all cosmetics at plan prices', () => {
  assert.deepEqual(items.filter(x => x.type === 'hero').map(x => [x.id, x.price]), [
    ['lilac', 0], ['ginger', 150], ['midnight', 250], ['tiger', 500],
    ['royal', 1000], ['rainbow', 2000], ['dragon', 5000],
  ]);
  assert.deepEqual(items.filter(x => x.type === 'tower').map(x => [x.id, x.price]), [
    ['stone', 0], ['wood', 300], ['ice', 600], ['neon', 1200],
  ]);
  assert.deepEqual(items.filter(x => x.type === 'decor').map(x => [x.id, x.price]), [
    ['bowl', 150], ['yarn', 250], ['bed', 400], ['house', 900], ['swing', 1500], ['friend', 2500],
  ]);
  assert.ok(items.every(x => Object.keys(x).sort().join(',') === 'id,name,price,type'));
});

test('answers, streak rewards, errors, win and doubling match plan examples', () => withStorage(new MemoryStorage(), () => {
  const economy = createEconomy();
  for (let i = 1; i <= 9; i++) economy.answer(i, i !== 4);
  assert.equal(economy.profile.balance, 26);
  assert.deepEqual(economy.run, { answers: 16, series: 10, bonus: 0, total: 26, streak: 5, doubled: false, rescued: false });
  // Duplicate question delivery cannot grant twice.
  assert.equal(economy.answer(8, true), 0);
  assert.equal(economy.profile.balance, 26);
  assert.equal(economy.win(), true);
  assert.equal(economy.win(), false);
  assert.equal(economy.run.total, 126);
  assert.equal(economy.double(), true);
  assert.equal(economy.profile.balance, 252);
  assert.equal(economy.run.total, 252);
  assert.equal(economy.double(), false);
}));

test('all-correct wins produce 300 and doubling adds exactly the run payout', () => withStorage(new MemoryStorage(), () => {
  const economy = createEconomy();
  for (let i = 1; i <= 50; i++) economy.answer(i, true);
  assert.equal(economy.run.answers, 100);
  assert.equal(economy.run.series, 100);
  assert.equal(economy.profile.balance, 200);
  assert.equal(economy.win(), true);
  assert.equal(economy.run.total, 300);
  assert.equal(economy.profile.balance, 300);
  assert.equal(economy.double(), true);
  assert.equal(economy.profile.balance, 600);
}));

test('buying checks funds and expected balance; owned cosmetics can be equipped', () => withStorage(new MemoryStorage(), () => {
  const economy = createEconomy();
  assert.equal(economy.choose('ginger'), false);
  assert.equal(economy.spend(0), false);
  assert.equal(economy.spend(-1), false);
  assert.equal(economy.profile.balance, 0);
  for (let i = 1; i <= 25; i++) economy.answer(i, true);
  assert.equal(economy.profile.balance, 100);
  assert.equal(economy.choose('ginger', 99), false);
  assert.equal(economy.choose('ginger', 100), false);
  assert.equal(economy.spend(10), true);
  for (let i = 26; i <= 75; i++) economy.answer(i, true);
  assert.equal(economy.profile.balance, 290);
  assert.equal(economy.choose('ginger', 289), false);
  assert.equal(economy.choose('ginger', 290), true);
  assert.equal(economy.profile.balance, 140);
  assert.equal(economy.profile.hero, 'ginger');
  assert.equal(economy.choose('lilac'), true);
  assert.equal(economy.profile.hero, 'lilac');
  assert.equal(economy.profile.balance, 140);
  assert.equal(economy.choose('unknown'), false);
}));

test('tower purchases and decor visibility are persisted', () => withStorage(new MemoryStorage(), () => {
  const storage = globalThis.localStorage;
  let economy = createEconomy();
  for (let i = 1; i <= 150; i++) economy.answer(i, true);
  assert.equal(economy.profile.balance, 600);
  assert.equal(economy.choose('wood'), true);
  assert.equal(economy.profile.tower, 'wood');
  assert.equal(economy.choose('bowl'), true);
  assert.deepEqual(economy.profile.decor, ['bowl']);
  assert.equal(economy.choose('bowl'), true);
  assert.deepEqual(economy.profile.decor, []);
  economy = createEconomy();
  assert.equal(economy.profile.tower, 'wood');
  assert.ok(economy.profile.owned.includes('bowl'));
  assert.deepEqual(economy.profile.decor, []);
  assert.ok(storage.getItem(PROFILE_KEY));
}));

test('daily gift is once a day and store gift is limited to three', () => withStorage(new MemoryStorage(), () => {
  const economy = createEconomy();
  assert.equal(economy.dailyAvailable, true);
  assert.equal(economy.daily(), true);
  assert.equal(economy.profile.balance, 50);
  assert.equal(economy.dailyAvailable, false);
  assert.equal(economy.daily(), false);
  assert.equal(economy.giftAvailable, true);
  assert.equal(economy.gift(), true);
  assert.equal(economy.gift(), true);
  assert.equal(economy.gift(), true);
  assert.equal(economy.giftAvailable, false);
  assert.equal(economy.gift(), false);
  assert.equal(economy.profile.balance, 200);
}));

test('rescue charges once or is free, and spend validates amount', () => withStorage(new MemoryStorage(), () => {
  const economy = createEconomy();
  assert.equal(economy.rescue(), false);
  assert.equal(economy.rescue(true), true);
  assert.equal(economy.rescue(true), false);
  assert.equal(economy.run.rescued, true);
  economy.reset();
  economy.daily();
  economy.daily();
  assert.equal(economy.rescue(), false);
  for (let i = 1; i <= 25; i++) economy.answer(i, true);
  assert.equal(economy.profile.balance, 150);
  assert.equal(economy.rescue(), true);
  assert.equal(economy.profile.balance, 50);
  assert.equal(economy.spend(51), false);
  assert.equal(economy.spend(50), true);
}));

test('reset clears only the run; preview never changes currency or storage', () => withStorage(new MemoryStorage(), () => {
  const economy = createEconomy();
  economy.answer(1, true);
  economy.daily();
  const balance = economy.profile.balance;
  assert.equal(economy.reset(), true);
  assert.equal(economy.profile.balance, balance);
  assert.equal(economy.run.total, 0);
  assert.equal(economy.answer(1, true), 2);
  const afterAnswerBalance = economy.profile.balance;
  const preview = createEconomy(true);
  const before = globalThis.localStorage.getItem(PROFILE_KEY);
  assert.equal(preview.preview, true);
  assert.equal(preview.answer(1, true), 0);
  assert.equal(preview.win(), false);
  assert.equal(preview.double(), false);
  assert.equal(preview.daily(), false);
  assert.equal(preview.gift(), false);
  assert.equal(preview.spend(1), false);
  assert.equal(preview.choose('ginger'), false);
  assert.equal(preview.profile.balance, afterAnswerBalance);
  assert.equal(globalThis.localStorage.getItem(PROFILE_KEY), before);
}));

test('corrupt persisted data is backed up and recovered with safe defaults', () => withStorage(new MemoryStorage(), () => {
  const storage = globalThis.localStorage;
  storage.setItem(PROFILE_KEY, '{broken');
  const economy = createEconomy();
  assert.equal(economy.profile.balance, 0);
  assert.deepEqual(economy.profile.owned, ['lilac', 'stone']);
  assert.equal(storage.getItem(`${PROFILE_KEY}-backup`), '{broken');
}));

test('unavailable storage degrades to a session economy', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
  try {
    const economy = createEconomy();
    assert.equal(economy.persistent, false);
    assert.equal(economy.answer(1, true), 2);
    assert.equal(economy.profile.balance, 2);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  }
});

test('subscribers receive changes and can unsubscribe', () => withStorage(new MemoryStorage(), () => {
  const economy = createEconomy();
  let updates = 0;
  const unsubscribe = economy.subscribe(() => updates++);
  economy.answer(1, true);
  economy.daily();
  assert.equal(updates, 2);
  unsubscribe();
  economy.answer(2, false);
  assert.equal(updates, 2);
}));

test('persistent mutations read the latest profile before updating it', () => withStorage(new MemoryStorage(), () => {
  const first = createEconomy();
  const stale = createEconomy();
  first.answer('first', true);
  assert.equal(stale.answer('second', true), 2);
  assert.equal(stale.profile.balance, 4);
  assert.equal(stale.spend(3), true);
  assert.equal(stale.profile.balance, 1);
  assert.equal(createEconomy().profile.balance, 1);
}));

test('choose rolls back and returns false when a persistent save fails', () => withStorage(new MemoryStorage(), () => {
  const storage = globalThis.localStorage;
  const economy = createEconomy();
  for (let i = 1; i <= 75; i++) economy.answer(i, true);
  const before = economy.profile;
  const saved = storage.getItem(PROFILE_KEY);
  storage.setItem = () => { throw new Error('quota exceeded'); };
  assert.equal(economy.choose('ginger'), false);
  assert.deepEqual(economy.profile, before);
  assert.equal(storage.getItem(PROFILE_KEY), saved);
  assert.equal(economy.persistent, false);
}));

test('validation preserves unknown owned IDs without allowing them to be chosen', () => withStorage(new MemoryStorage(), () => {
  const storage = globalThis.localStorage;
  storage.setItem(PROFILE_KEY, JSON.stringify({
    version: 1, balance: 0, owned: ['lilac', 'stone', 'future-skin'],
    hero: 'future-skin', tower: 'stone', decor: ['future-skin'],
  }));
  const economy = createEconomy();
  assert.ok(economy.profile.owned.includes('future-skin'));
  assert.equal(economy.profile.hero, 'lilac');
  assert.equal(economy.choose('future-skin'), false);
}));

test('storage events reread the current persisted profile', () => withStorage(new MemoryStorage(), () => {
  const previous = globalThis.addEventListener;
  let onStorage;
  globalThis.addEventListener = (name, listener) => { if (name === 'storage') onStorage = listener; };
  try {
    const economy = createEconomy();
    globalThis.localStorage.setItem(PROFILE_KEY, JSON.stringify({
      version: 1, balance: 73, owned: ['lilac', 'stone'], hero: 'lilac', tower: 'stone', decor: [],
    }));
    onStorage({ key: PROFILE_KEY, newValue: '{ignored event payload}' });
    assert.equal(economy.profile.balance, 73);
  } finally {
    if (previous) globalThis.addEventListener = previous;
    else delete globalThis.addEventListener;
  }
}));
