const SDK_URL = 'https://bridge.playgama.com/v1/stable/playgama-bridge.js';
const DEFAULT_TIMEOUT_MS = 60_000;

function isLocalhost(location) {
  const hostname = String(location?.hostname ?? '').toLowerCase();
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
}

function hasFlag(location, flag) {
  try { return new URLSearchParams(location?.search ?? '').has(flag); } catch { return false; }
}

function loadBridge(root, document) {
  if (root.bridge) return Promise.resolve(root.bridge);
  if (!document?.createElement || !document.head?.append) return Promise.resolve(null);
  return new Promise(resolve => {
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.async = true;
    script.addEventListener('load', () => resolve(root.bridge ?? null), { once: true });
    script.addEventListener('error', () => resolve(null), { once: true });
    document.head.append(script);
  });
}

async function initializeBridge(bridge) {
  if (!bridge || typeof bridge.initialize !== 'function') return null;
  try {
    if (!bridge.isInitialized) await bridge.initialize();
    return bridge;
  } catch { return null; }
}

function waitForGameLoaded(root, document) {
  return new Promise(resolve => {
    let settled = false;
    let observer;
    let timer;
    const clean = () => {
      if (timer) clearTimeout(timer);
      observer?.disconnect();
      root.removeEventListener?.('load', check);
      document?.removeEventListener?.('readystatechange', check);
    };
    const finish = () => {
      if (settled) return;
      settled = true;
      clean();
      resolve();
    };
    const check = () => {
      if (document?.readyState !== 'complete') return;
      const play = document.querySelector?.('#play');
      if (!play || !play.disabled) finish();
    };
    root.addEventListener?.('load', check);
    document?.addEventListener?.('readystatechange', check);
    const Observer = root.MutationObserver ?? globalThis.MutationObserver;
    const play = document?.querySelector?.('#play');
    if (play && Observer) {
      observer = new Observer(check);
      observer.observe(play, { attributes: true, attributeFilter: ['disabled'] });
    }
    // Avoid holding game startup forever in embedded documents without observable DOM changes.
    timer = setTimeout(finish, 2_000);
    check();
  });
}

function makeDemoDialog(document, placement, onResult) {
  if (!document?.createElement || !document.body?.append) return false;
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', 'Демонстрация rewarded-рекламы');
  Object.assign(dialog.style, {
    maxWidth: '420px', padding: '24px', border: '0', borderRadius: '16px',
    background: '#222', color: '#fff', font: '16px system-ui, sans-serif',
    boxShadow: '0 8px 40px #0008', zIndex: '2147483647',
  });
  const title = document.createElement('h2'); title.textContent = 'Тест рекламы';
  const message = document.createElement('p'); message.textContent = `Локальный демо-режим (${String(placement)}). Выберите результат показа.`;
  const yes = document.createElement('button'); yes.type = 'button'; yes.textContent = 'Подтвердить награду';
  const no = document.createElement('button'); no.type = 'button'; no.textContent = 'Закрыть без награды';
  dialog.append(title, message, yes, no);
  document.body.append(dialog);
  let done = false;
  const finish = result => {
    if (done) return;
    done = true;
    if (dialog.open) dialog.close();
    dialog.remove();
    onResult(result);
  };
  yes.addEventListener('click', () => finish(true));
  no.addEventListener('click', () => finish(false));
  dialog.addEventListener('cancel', event => { event.preventDefault(); finish(false); });
  try { dialog.showModal(); } catch { dialog.remove(); return false; }
  yes.focus?.();
  return true;
}

/** Create a Playgama Bridge rewarded-ad adapter. */
export function createAds(options = {}) {
  const root = options.global ?? globalThis;
  const location = options.location ?? root.location;
  const document = options.document ?? root.document;
  const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
  const local = isLocalhost(location);
  const demo = local && hasFlag(location, 'testAds');
  const enabled = local ? hasFlag(location, 'playgama') : true;
  let bridge = null;
  let failed = false;
  let active = false;
  let ready = false;

  const bridgePromise = enabled && !demo
    ? loadBridge(root, document).then(initializeBridge).then(value => {
      bridge = value;
      if (!value) failed = true;
      return value;
    }).catch(() => { failed = true; return null; })
    : Promise.resolve(null);

  if (enabled && !demo) {
    bridgePromise.then(async sdk => {
      if (!sdk) return;
      await waitForGameLoaded(root, document);
      if (failed || !sdk.platform?.sendMessage || sdk.PLATFORM_MESSAGE?.GAME_READY == null) return;
      try {
        await sdk.platform.sendMessage(sdk.PLATFORM_MESSAGE.GAME_READY);
        ready = true;
      } catch { failed = true; }
    });
  }

  function isMockPlatform(sdk) {
    const id = sdk?.platform?.id ?? sdk?.platform?.platformId;
    return String(id ?? '').toLowerCase() === 'mock';
  }

  function available() {
    if (demo) return true;
    return Boolean(enabled && ready && !failed && bridge && !isMockPlatform(bridge) && bridge.advertisement?.isRewardedSupported);
  }

  function blockKeyboard(event) {
    if (!active) return;
    event.preventDefault();
    event.stopImmediatePropagation?.();
    event.stopPropagation?.();
  }

  async function show(placement, onReward) {
    if (active || typeof onReward !== 'function' || !available()) return false;
    active = true;
    const keyboardTargets = new Set([root, document].filter(Boolean));
    keyboardTargets.forEach(target => {
      target.addEventListener?.('keydown', blockKeyboard, true);
      target.addEventListener?.('keyup', blockKeyboard, true);
    });
    const unbindKeyboard = () => keyboardTargets.forEach(target => {
      target.removeEventListener?.('keydown', blockKeyboard, true);
      target.removeEventListener?.('keyup', blockKeyboard, true);
    });
    try {
      if (demo) {
        return await new Promise(resolve => {
          const installed = makeDemoDialog(document, placement, async result => {
            if (!result) { resolve(false); return; }
            try { resolve(Boolean(await onReward())); } catch { resolve(false); }
          });
          if (!installed) resolve(false);
        });
      }
      const sdk = bridge ?? await Promise.race([bridgePromise, new Promise(resolve => setTimeout(() => resolve(null), timeoutMs))]);
      if (isMockPlatform(sdk) || !sdk?.advertisement?.isRewardedSupported || typeof sdk.advertisement.showRewarded !== 'function') return false;
      const ad = sdk.advertisement;
      const eventName = sdk.EVENT_NAME?.REWARDED_STATE_CHANGED;
      if (!eventName || typeof ad.on !== 'function' || typeof ad.off !== 'function') return false;
      const blockingDialog = [...(document?.querySelectorAll?.('dialog[open]') ?? [])].find(item => item.matches?.(':modal'));
      const returnValue = blockingDialog?.returnValue;
      if (blockingDialog) blockingDialog.close();
      try {
        return await new Promise(resolve => {
          let done = false;
          let terminal = false;
          let rewarded = false;
          let rewardResult;
          let timer;
          let unsubscribed = false;
          const unsubscribe = () => {
            if (unsubscribed) return;
            unsubscribed = true;
            ad.off(eventName, handler);
          };
          const cleanup = () => {
            clearTimeout(timer);
            unsubscribe();
          };
          const finish = result => {
            if (done) return;
            done = true;
            cleanup();
            resolve(Boolean(result));
          };
          const handler = state => {
            const status = typeof state === 'string' ? state : state?.state;
            if (status === sdk.REWARDED_STATE?.FAILED) {
              if (terminal) return;
              terminal = true;
              finish(false);
              return;
            }
            if (status === sdk.REWARDED_STATE?.CLOSED) {
              if (terminal) return;
              terminal = true;
              unsubscribe();
              if (!rewarded) { finish(false); return; }
              Promise.resolve(rewardResult).then(value => finish(value), () => finish(false));
              return;
            }
            if (status === sdk.REWARDED_STATE?.REWARDED && !rewarded && !terminal) {
              rewarded = true;
              try { rewardResult = onReward(); } catch { rewardResult = false; }
            }
          };
          timer = setTimeout(() => finish(false), timeoutMs);
          try {
            ad.on(eventName, handler);
            Promise.resolve(ad.showRewarded(placement)).catch(() => finish(false));
          } catch { finish(false); }
        });
      } finally {
        if (blockingDialog && !blockingDialog.open && blockingDialog.isConnected) {
          try { blockingDialog.showModal(); blockingDialog.returnValue = returnValue; } catch {}
        }
      }
    } finally {
      unbindKeyboard();
      active = false;
    }
  }

  return { available, show };
}
