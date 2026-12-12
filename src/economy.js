import { items } from './catalog.js';
import { getStorage, loadProfile, PROFILE_KEY, saveProfile, validateProfile } from './profile.js';

const itemById = new Map(items.map(item => [item.id, item]));
const nowDate = () => new Date().toISOString().slice(0, 10);
const freshRun = () => ({ answers: 0, series: 0, bonus: 0, total: 0, streak: 0, doubled: false, rescued: false });

export function createEconomy(preview = false) {
  const storage = getStorage();
  const loaded = loadProfile(storage);
  let profile = loaded.profile;
  let persistent = loaded.persistent;
  let run = freshRun();
  let dailyAvailable = profile.dailyDate !== nowDate();
  let giftAvailable = profile.giftDate !== nowDate() || profile.giftsToday < 3;
  const seenLevels = new Set();
  const listeners = new Set();
  const isPreview = Boolean(preview);

  const emit = () => {
    for (const listener of [...listeners]) {
      try { listener(api); } catch (error) { queueMicrotask(() => { throw error; }); }
    }
  };
  const syncProfile = () => {
    if (isPreview || !persistent) return;
    const latest = loadProfile(storage);
    if (latest.persistent) profile = latest.profile;
    else persistent = false;
  };
  const persist = () => {
    if (isPreview) return true;
    if (!persistent) return false;
    if (!saveProfile(profile, storage)) {
      persistent = false;
      return false;
    }
    return true;
  };
  const changed = () => { persist(); emit(); };
  const award = amount => {
    if (!Number.isSafeInteger(amount) || amount <= 0 || isPreview) return;
    profile = { ...profile, balance: profile.balance + amount };
  };
  const refreshDaily = () => {
    const today = nowDate();
    dailyAvailable = profile.dailyDate !== today;
    giftAvailable = profile.giftDate !== today || profile.giftsToday < 3;
  };
  const api = {
    get profile() {
      return { balance: profile.balance, owned: [...profile.owned], hero: profile.hero, tower: profile.tower, decor: [...profile.decor] };
    },
    get persistent() { return persistent; },
    get run() { return { ...run }; },
    get preview() { return isPreview; },
    get dailyAvailable() { refreshDaily(); return dailyAvailable; },
    get giftAvailable() { refreshDaily(); return giftAvailable; },
    subscribe(fn) {
      if (typeof fn !== 'function') return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    answer(level, correct) {
      if (level === undefined || level === null || seenLevels.has(level)) return 0;
      seenLevels.add(level);
      if (!correct) {
        run.streak = 0;
        emit();
        return 0;
      }
      if (isPreview) { run.streak += 1; emit(); return 0; }
      syncProfile();
      const answerReward = 2;
      run.answers += answerReward;
      run.total += answerReward;
      run.streak += 1;
      let reward = answerReward;
      if (run.streak % 5 === 0) {
        run.series += 10;
        run.total += 10;
        reward += 10;
      }
      award(reward);
      changed();
      return reward;
    },
    win() {
      if (isPreview || run.bonus > 0) return false;
      syncProfile();
      run.bonus = 100;
      run.total += 100;
      award(100);
      changed();
      return true;
    },
    reset() {
      run = freshRun();
      seenLevels.clear();
      emit();
      return true;
    },
    double() {
      if (isPreview || run.doubled || run.total <= 0) return false;
      syncProfile();
      const amount = run.total;
      run.doubled = true;
      run.total += amount;
      award(amount);
      changed();
      return true;
    },
    rescue(free = false) {
      if (isPreview || run.rescued) return false;
      syncProfile();
      if (!free && profile.balance < 100) return false;
      if (!free) profile = { ...profile, balance: profile.balance - 100 };
      run.rescued = true;
      changed();
      return true;
    },
    spend(amount) {
      if (isPreview || !Number.isSafeInteger(amount) || amount <= 0) return false;
      syncProfile();
      if (profile.balance < amount) return false;
      profile = { ...profile, balance: profile.balance - amount };
      changed();
      return true;
    },
    daily() {
      if (isPreview) return false;
      syncProfile();
      refreshDaily();
      if (!dailyAvailable) return false;
      profile = { ...profile, balance: profile.balance + 50, dailyDate: nowDate() };
      refreshDaily();
      changed();
      return true;
    },
    gift() {
      if (isPreview) return false;
      syncProfile();
      refreshDaily();
      if (!giftAvailable) return false;
      const today = nowDate();
      const count = profile.giftDate === today ? profile.giftsToday : 0;
      profile = { ...profile, balance: profile.balance + 50, giftDate: today, giftsToday: count + 1 };
      refreshDaily();
      changed();
      return true;
    },
    choose(id, expectedBalance) {
      if (isPreview) return false;
      syncProfile();
      if (expectedBalance !== undefined && expectedBalance !== profile.balance) return false;
      const item = itemById.get(id);
      if (!item) return false;
      const owned = profile.owned.includes(id);
      if (!owned && (item.price <= 0 || profile.balance < item.price)) return false;
      let next = { ...profile, owned: [...profile.owned] };
      if (!owned) {
        next.balance -= item.price;
        next.owned.push(id);
      }
      if (item.type === 'hero') next.hero = id;
      else if (item.type === 'tower') next.tower = id;
      else next.decor = next.decor.includes(id) ? next.decor.filter(decorId => decorId !== id) : [...next.decor, id];
      const previous = profile;
      profile = validateProfile(next);
      const wasPersistent = persistent;
      if (!persist()) {
        if (wasPersistent) {
          profile = previous;
          return false;
        }
      }
      emit();
      return true;
    },
  };

  if (typeof globalThis.addEventListener === 'function') {
    globalThis.addEventListener('storage', event => {
      if (event.key !== PROFILE_KEY) return;
      const latest = loadProfile(storage);
      profile = latest.profile;
      persistent = latest.persistent;
      refreshDaily();
      emit();
    });
  }
  return api;
}
