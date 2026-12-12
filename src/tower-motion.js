const DEFAULT_BLOCK_HEIGHT = 38;
const HUD_GAP = 12;
const TRANSITION_EPSILON = 0.25;

function noopMotion() {
  const metrics = {
    score: 0,
    blockHeight: DEFAULT_BLOCK_HEIGHT,
    initialLavaGap: DEFAULT_BLOCK_HEIGHT * 10,
    towerWorld: 0,
    safeScreenLift: 0,
    screenLift: 0,
    cameraOffset: 0,
  };
  return {
    setScore() { return { ...metrics }; },
    reset() { return { ...metrics }; },
    refresh() { return { ...metrics }; },
    getMetrics() { return { ...metrics }; },
    destroy() {},
  };
}

/**
 * Keeps the cat on a growing tower while limiting its screen rise to the
 * space between the initial hero position and the HUD. Remaining ascent is
 * exposed as cameraOffset for the journey background and lava layer.
 */
export function createTowerMotion(layout, onChange = () => {}) {
  if (!layout?.querySelector || typeof onChange !== 'function') return noopMotion();

  const towerWrap = layout.querySelector('.tower-wrap');
  const tower = layout.querySelector('#blocks');
  const hero = layout.querySelector('.hero');
  const hud = layout.querySelector('.hud');
  const view = layout.ownerDocument?.defaultView || globalThis.window;
  if (!towerWrap || !tower || !hero || !hud || !view?.getComputedStyle) return noopMotion();

  const originalTranslate = towerWrap.style.translate;
  const blockNodes = [...tower.querySelectorAll(':scope > .tower-block')];
  const addedBlocks = [];
  let score = 0;
  let cameraOffset = 0;
  let screenLift = 0;
  let safeScreenLift = 0;
  let blockHeight = DEFAULT_BLOCK_HEIGHT;
  let destroyed = false;

  function readRenderedScreenLift() {
    const value = view.getComputedStyle(towerWrap).translate;
    if (!value || value === 'none') return screenLift;
    const parts = value.match(/-?(?:\d+\.?\d*|\.\d+)px/g);
    if (!parts || parts.length < 2) return screenLift;
    return Math.max(0, -Number.parseFloat(parts[1]));
  }

  function blockCountLabel(count) {
    return `Блоков в башне: ${count}`;
  }

  function updateAriaLabel() {
    tower.setAttribute('aria-label', blockCountLabel(blockNodes.length + addedBlocks.length));
  }

  function updateBlockCount() {
    while (addedBlocks.length < score) {
      const template = blockNodes[0];
      if (!template) break;
      const block = template.cloneNode(false);
      block.dataset.motionBlock = 'true';
      tower.insertBefore(block, tower.firstElementChild);
      addedBlocks.push(block);
    }
    while (addedBlocks.length > score) addedBlocks.pop().remove();
    updateAriaLabel();
  }

  function calculateMetrics() {
    const renderedLift = readRenderedScreenLift();
    const heroRect = hero.getBoundingClientRect();
    const hudRect = hud.getBoundingClientRect();
    const layoutRect = layout.getBoundingClientRect();
    const lavaArt = layout.querySelector('.lava-art');
    const cssBlockHeight = Number.parseFloat(view.getComputedStyle(tower).getPropertyValue('--block-height'));
    const measuredBlockHeight = tower.querySelector('.tower-block')?.getBoundingClientRect().height;

    blockHeight = Number.isFinite(cssBlockHeight) && cssBlockHeight > 0
      ? cssBlockHeight
      : (measuredBlockHeight > 0 ? measuredBlockHeight : DEFAULT_BLOCK_HEIGHT);
    const heroTopAtRest = heroRect.top + renderedLift;
    safeScreenLift = Math.max(0, heroTopAtRest - hudRect.bottom - HUD_GAP);

    const lavaHeight = lavaArt?.offsetHeight;
    const initialLavaGap = Number.isFinite(layoutRect.bottom)
      && Number.isFinite(lavaHeight)
      && Number.isFinite(heroRect.bottom)
      ? layoutRect.bottom - 0.82 * lavaHeight - (heroRect.bottom + renderedLift - 6)
      : blockHeight * 10;

    const towerWorld = score * blockHeight;
    screenLift = Math.min(towerWorld, safeScreenLift);
    cameraOffset = Math.max(0, towerWorld - screenLift);
    towerWrap.style.translate = `0px ${-screenLift}px`;

    return {
      score,
      blockHeight,
      initialLavaGap,
      towerWorld,
      safeScreenLift,
      screenLift,
      cameraOffset,
      layoutHeight: layoutRect.height,
    };
  }

  let metrics = calculateMetrics();

  function publish(force = false) {
    if (destroyed) return metrics;
    const previous = metrics;
    const next = calculateMetrics();
    const changed = force
      || Math.abs(next.blockHeight - previous.blockHeight) > TRANSITION_EPSILON
      || Math.abs(next.initialLavaGap - previous.initialLavaGap) > TRANSITION_EPSILON
      || Math.abs(next.safeScreenLift - previous.safeScreenLift) > TRANSITION_EPSILON
      || Math.abs(next.cameraOffset - previous.cameraOffset) > TRANSITION_EPSILON
      || Math.abs(next.layoutHeight - previous.layoutHeight) > TRANSITION_EPSILON
      || next.score !== previous.score;
    metrics = next;
    if (changed) onChange({ ...metrics });
    return { ...metrics };
  }

  function setScore(nextScore) {
    const value = Number(nextScore);
    score = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
    updateBlockCount();
    return publish(true);
  }

  function reset() {
    score = 0;
    while (addedBlocks.length) addedBlocks.pop().remove();
    updateAriaLabel();
    towerWrap.style.translate = '0px 0px';
    void towerWrap.offsetHeight;
    return publish(true);
  }

  function refresh() {
    return publish(false);
  }

  function getMetrics() {
    return { ...metrics };
  }


  const ResizeObserverCtor = view.ResizeObserver || globalThis.ResizeObserver;
  let resizeObserver = null;
  if (ResizeObserverCtor) {
    resizeObserver = new ResizeObserverCtor(refresh);
    resizeObserver.observe(layout);
    resizeObserver.observe(tower);
    resizeObserver.observe(hud);
    resizeObserver.observe(hero);
  } else {
    view.addEventListener?.('resize', refresh, { passive: true });
  }


  return {
    setScore,
    reset,
    refresh,
    getMetrics,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      resizeObserver?.disconnect();
      view.removeEventListener?.('resize', refresh);
      towerWrap.style.translate = originalTranslate;
      while (addedBlocks.length) addedBlocks.pop().remove();
    },
  };
}


