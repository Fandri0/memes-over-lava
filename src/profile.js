import { items } from './catalog.js';

export const PROFILE_KEY = 'meme-over-lava-profile-v1';
export const PROFILE_VERSION = 1;
export const STARTER_ITEMS = ['lilac', 'stone'];
const itemById = new Map(items.map(item => [item.id, item]));

export function createDefaultProfile() {
  return {
    version: PROFILE_VERSION,
    balance: 0,
    owned: [...STARTER_ITEMS],
    hero: 'lilac',
    tower: 'stone',
    decor: [],
    dailyDate: '',
    giftDate: '',
    giftsToday: 0,
  };
}

/** Validate persisted data and normalize it to the current schema. */
export function validateProfile(value) {
  const safe = createDefaultProfile();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return safe;
  if (value.version !== PROFILE_VERSION) return safe;

  safe.balance = Number.isSafeInteger(value.balance) && value.balance >= 0 ? value.balance : 0;
  const owned = Array.isArray(value.owned)
    ? [...new Set(value.owned.filter(id => typeof id === 'string'))]
    : [];
  safe.owned = [...new Set([...STARTER_ITEMS, ...owned])];

  const validOwnedType = (id, type, fallback) => {
    const item = itemById.get(id);
    return item?.type === type && safe.owned.includes(id) ? id : fallback;
  };
  safe.hero = validOwnedType(value.hero, 'hero', 'lilac');
  safe.tower = validOwnedType(value.tower, 'tower', 'stone');
  safe.decor = Array.isArray(value.decor)
    ? [...new Set(value.decor.filter(id => itemById.get(id)?.type === 'decor' && safe.owned.includes(id)))]
    : [];
  safe.dailyDate = typeof value.dailyDate === 'string' ? value.dailyDate : '';
  safe.giftDate = typeof value.giftDate === 'string' ? value.giftDate : '';
  safe.giftsToday = value.giftDate === safe.giftDate && Number.isInteger(value.giftsToday)
    ? Math.max(0, Math.min(3, value.giftsToday))
    : 0;
  return safe;
}

export function getStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

/** Load safely; keep a copy of malformed data before replacing it. */
export function loadProfile(storage = getStorage()) {
  const fallback = createDefaultProfile();
  if (!storage) return { profile: fallback, persistent: false };
  try {
    const raw = storage.getItem(PROFILE_KEY);
    if (raw === null) return { profile: fallback, persistent: true };
    try {
      const parsed = JSON.parse(raw);
      const profile = validateProfile(parsed);
      if (parsed?.version !== PROFILE_VERSION) {
        try { storage.setItem(`${PROFILE_KEY}-backup`, raw); } catch { /* retain safe session defaults */ }
      }
      return { profile, persistent: true };
    } catch {
      try { storage.setItem(`${PROFILE_KEY}-backup`, raw); } catch { /* retain safe session defaults */ }
      return { profile: fallback, persistent: true };
    }
  } catch {
    return { profile: fallback, persistent: false };
  }
}

export function saveProfile(profile, storage = getStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(PROFILE_KEY, JSON.stringify(validateProfile(profile)));
    return true;
  } catch {
    return false;
  }
}
