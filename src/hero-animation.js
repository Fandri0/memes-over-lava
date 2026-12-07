const ACTIONS = {
  blink: { min: 3000, max: 6000, duration: 220, className: 'cat-blinking' },
  lick: { min: 10000, max: 16000, duration: 1200, className: 'cat-face-licking' },
  groom: { min: 18000, max: 30000, firstMin: 6500, firstMax: 9500, duration: 2700, className: 'cat-grooming' },
};

const randomBetween = (min, max) => min + Math.random() * (max - min);

/** Schedules small, non-overlapping cat actions and returns a destroy handle. */
export function installHeroAnimation(hero) {
  const noopHandle = { destroy() {} };
  if (!hero || !hero.classList) return noopHandle;

  const doc = hero.ownerDocument || globalThis.document;
  const view = doc?.defaultView || globalThis.window;
  if (!doc || !view?.setTimeout) return noopHandle;

  const media = view.matchMedia?.('(prefers-reduced-motion: reduce)');
  const layout = hero.closest?.('.layout');
  let reducedMotion = Boolean(media?.matches);
  let activeAction = null;
  let actionTimer = 0;
  let scheduleTimer = 0;
  let actionEndsAt = 0;
  let remainingAction = 0;
  let destroyed = false;

  const now = () => view.performance?.now?.() ?? Date.now();
  const due = {
    blink: now() + randomBetween(ACTIONS.blink.min, ACTIONS.blink.max),
    lick: now() + randomBetween(ACTIONS.lick.min, ACTIONS.lick.max),
    groom: now() + randomBetween(ACTIONS.groom.firstMin, ACTIONS.groom.firstMax),
  };

  function isPaused() {
    return Boolean(doc.hidden || doc.body?.classList.contains('paused') || layout?.inert);
  }

  function clearSchedule() {
    if (scheduleTimer) view.clearTimeout(scheduleTimer);
    scheduleTimer = 0;
  }

  function finishAction() {
    if (actionTimer) view.clearTimeout(actionTimer);
    actionTimer = 0;
    if (activeAction) hero.classList.remove(ACTIONS[activeAction].className);
    activeAction = null;
    remainingAction = 0;

    const timestamp = now();
    for (const [name, action] of Object.entries(ACTIONS)) {
      if (due[name] <= timestamp) due[name] = timestamp + randomBetween(action.min, action.max);
    }
    scheduleNext();
  }

  function startAction(name) {
    const action = ACTIONS[name];
    activeAction = name;
    hero.classList.add(action.className);
    remainingAction = action.duration;
    actionEndsAt = now() + action.duration;
    actionTimer = view.setTimeout(finishAction, action.duration);
  }

  function scheduleNext() {
    clearSchedule();
    if (destroyed || reducedMotion || isPaused() || activeAction) return;

    const name = Object.keys(due).reduce((earliest, candidate) => due[candidate] < due[earliest] ? candidate : earliest);
    scheduleTimer = view.setTimeout(() => {
      scheduleTimer = 0;
      if (destroyed || reducedMotion || isPaused()) return;
      due[name] = now() + randomBetween(ACTIONS[name].min, ACTIONS[name].max);
      startAction(name);
    }, Math.max(0, due[name] - now()));
  }

  function syncMotion() {
    if (destroyed) return;
    const paused = isPaused() || reducedMotion;
    hero.classList.toggle('cat-motion-paused', paused);
    if (paused) {
      clearSchedule();
      if (actionTimer) {
        remainingAction = Math.max(0, actionEndsAt - now());
        view.clearTimeout(actionTimer);
        actionTimer = 0;
      }
      return;
    }

    if (activeAction && !actionTimer) {
      if (remainingAction <= 0) finishAction();
      else {
        actionEndsAt = now() + remainingAction;
        actionTimer = view.setTimeout(finishAction, remainingAction);
      }
    } else {
      scheduleNext();
    }
  }

  const Observer = view.MutationObserver || globalThis.MutationObserver;
  const observer = Observer ? new Observer(syncMotion) : null;
  if (doc.body) observer?.observe(doc.body, { attributes: true, attributeFilter: ['class'] });
  if (layout) observer?.observe(layout, { attributes: true, attributeFilter: ['inert'] });

  const onVisibilityChange = () => syncMotion();
  const onMotionPreferenceChange = (event) => {
    reducedMotion = Boolean(event.matches);
    if (reducedMotion && activeAction) {
      hero.classList.remove(ACTIONS[activeAction].className);
      activeAction = null;
      remainingAction = 0;
      if (actionTimer) view.clearTimeout(actionTimer);
      actionTimer = 0;
      const timestamp = now();
      due.blink = timestamp + randomBetween(ACTIONS.blink.min, ACTIONS.blink.max);
      due.lick = timestamp + randomBetween(ACTIONS.lick.min, ACTIONS.lick.max);
      due.groom = timestamp + randomBetween(ACTIONS.groom.min, ACTIONS.groom.max);
    }
    syncMotion();
  };

  doc.addEventListener('visibilitychange', onVisibilityChange);
  if (media?.addEventListener) media.addEventListener('change', onMotionPreferenceChange);
  else media?.addListener?.(onMotionPreferenceChange);

  syncMotion();

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearSchedule();
      if (actionTimer) view.clearTimeout(actionTimer);
      actionTimer = 0;
      if (activeAction) hero.classList.remove(ACTIONS[activeAction].className);
      observer?.disconnect();
      doc.removeEventListener('visibilitychange', onVisibilityChange);
      if (media?.removeEventListener) media.removeEventListener('change', onMotionPreferenceChange);
      else media?.removeListener?.(onMotionPreferenceChange);
    },
  };
}


