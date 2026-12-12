import { items } from './catalog.js';
import { applySkin, createSkinPreview } from './hero-skins.js';

const TAB_NAMES = { hero: 'Котики', tower: 'Башни', decor: 'Полянка' };
const DECOR_ICONS = { bowl: '🥣', yarn: '🧶', bed: '🛏️', house: '🏠', swing: '🎠', friend: '🐾' };
const CAT_IDS = new Set(items.filter(item => item.type === 'hero').map(item => item.id));
const towerUrl = id => `/assets/${id === 'stone' ? 'tower' : `tower-${id}`}.svg`;

export function installWardrobe(eco, ads) {
  if (!eco?.profile || typeof eco.choose !== 'function') throw new TypeError('installWardrobe ожидает экономику eco');

  const dialog = document.createElement('dialog');
  dialog.className = 'wardrobe-dialog';
  dialog.setAttribute('aria-label', 'Магазин');
  dialog.innerHTML = `<div class="wardrobe-shell"><header class="wardrobe-head"><div><span class="wardrobe-kicker">ТВОЯ КОЛЛЕКЦИЯ</span><h2>Магазин</h2></div><div class="wardrobe-wallet" aria-live="polite">🐟 <b data-balance>0</b></div><button class="wardrobe-close" type="button" aria-label="Закрыть магазин" data-focus-key="close">×</button></header><nav class="wardrobe-tabs" aria-label="Разделы"></nav><main class="wardrobe-content"><section class="wardrobe-showcase"><div class="wardrobe-scene"><div class="wardrobe-sun"></div><div class="wardrobe-cloud cloud-one"></div><div class="wardrobe-cloud cloud-two"></div><div class="wardrobe-grass"></div><div class="wardrobe-platform"><span class="platform-spark">✦</span></div><div class="wardrobe-scene-cat"></div><div class="wardrobe-decor-layer"></div><div class="wardrobe-preview"></div></div><div class="wardrobe-selected"><h3 data-selected-name></h3><p data-item-copy></p><button class="wardrobe-action" type="button" data-focus-key="action"></button></div><div class="wardrobe-status" role="status" aria-live="polite"></div></section><section class="wardrobe-shop"><div class="shop-heading"><div><h3 data-section-title>Коллекция</h3><p>Собирай своё уютное место ✨</p></div></div><div class="wardrobe-grid"></div><div class="wardrobe-gifts"><button type="button" data-daily>🎁 Ежедневный подарок <b>+50</b></button><button type="button" data-adgift>▶ Подарок за видео <b>+50</b></button></div><p class="wardrobe-storage" hidden>Прогресс сохранится только до закрытия страницы.</p></section></main></div>`;
  document.body.append(dialog);

  const $ = selector => dialog.querySelector(selector);
  const preview = $('.wardrobe-preview');
  const grid = $('.wardrobe-grid');
  const tabs = $('.wardrobe-tabs');
  const sceneCat = $('.wardrobe-scene-cat');
  const decorLayer = $('.wardrobe-decor-layer');
  let tab = 'hero';
  let selected = null;
  let previousFocus = null;
  let confirmId = null;
  let confirmationBalance = null;
  let busy = false;
  let statusTimer;

  function profile() { return eco.profile; }
  function own(id) { return profile().owned.includes(id); }
  function itemById(id) { return items.find(item => item.id === id); }
  function current(id) {
    const item = itemById(id);
    if (item?.type === 'hero') return profile().hero === id;
    if (item?.type === 'tower') return profile().tower === id;
    return (profile().decor || []).includes(id);
  }
  function syncHero() {
    const hero = document.querySelector('.hero');
    const heroId = CAT_IDS.has(profile().hero) ? profile().hero : 'lilac';
    if (hero) {
      applySkin(hero, heroId);
      hero.setAttribute('aria-label', `${itemById(heroId).name} котик в наушниках`);
    }
    const tower = items.some(item => item.type === 'tower' && item.id === profile().tower) ? profile().tower : 'stone';
    document.documentElement.style.setProperty('--tower-texture', `url("${towerUrl(tower)}")`);
    document.querySelectorAll('.tower-block').forEach(element => element.style.setProperty('--tower-texture', `url("${towerUrl(tower)}")`));
  }
  function showStatus(text) {
    const status = $('.wardrobe-status');
    status.textContent = text;
    status.classList.add('is-visible');
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => status.classList.remove('is-visible'), 3000);
  }
  function catPreview(id, animated = false) { return createSkinPreview(id, animated); }
  function towerArt(id, className = '') {
    const stack = document.createElement('span');
    stack.className = `wardrobe-tower-art ${className}`.trim();
    stack.setAttribute('aria-hidden', 'true');
    for (let index = 0; index < 3; index += 1) {
      const block = document.createElement('span');
      block.className = 'wardrobe-tower-block';
      block.style.backgroundImage = `url("${towerUrl(id)}")`;
      stack.append(block);
    }
    return stack;
  }
  function itemArt(item, className = '') {
    if (item.type === 'hero') {
      const art = catPreview(item.id);
      art.classList.add(className);
      art.setAttribute('aria-hidden', 'true');
      return art;
    }
    if (item.type === 'tower') return towerArt(item.id, className);
    const art = document.createElement('span');
    art.className = `wardrobe-decor-art ${className}`.trim();
    art.textContent = DECOR_ICONS[item.id] || '✨';
    art.setAttribute('aria-hidden', 'true');
    return art;
  }
  function renderScene(item) {
    sceneCat.replaceChildren();
    decorLayer.replaceChildren();
    preview.replaceChildren();

    if (item?.type === 'hero') {
      preview.append(catPreview(item.id, true));
      return;
    }
    if (item?.type === 'tower') {
      preview.append(towerArt(item.id, 'wardrobe-selected-art'));
      return;
    }

    sceneCat.append(catPreview(profile().hero, true));
    const addDecor = (id, ghost = false) => {
      const decor = itemById(id);
      if (!decor) return;
      const element = document.createElement('span');
      element.className = `wardrobe-scene-decor decor-${id}${ghost ? ' is-preview' : ''}`;
      element.textContent = DECOR_ICONS[id] || '✨';
      element.title = decor.name;
      element.setAttribute('aria-label', decor.name);
      decorLayer.append(element);
    };
    for (const id of profile().decor || []) addDecor(id);
    if (item?.type === 'decor' && !current(item.id)) addDecor(item.id, true);
  }
  function captureFocus() {
    const active = document.activeElement;
    return dialog.contains(active) ? active.dataset.focusKey || active.dataset.itemId || null : null;
  }
  function restoreFocus(key) {
    if (!key) return;
    const target = [...dialog.querySelectorAll('[data-focus-key], [data-item-id]')]
      .find(element => element.dataset.focusKey === key || element.dataset.itemId === key);
    target?.focus({ preventScroll: true });
  }
  function select(id) { selected = id; confirmId = null; confirmationBalance = null; render(); }
  function renderTabs() {
    tabs.replaceChildren();
    Object.entries(TAB_NAMES).forEach(([key, label]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.dataset.focusKey = `tab-${key}`;
      button.setAttribute('aria-pressed', String(tab === key));
      button.addEventListener('click', () => { tab = key; selected = null; confirmId = null; render(); });
      tabs.append(button);
    });
  }
  function render() {
    const focusKey = captureFocus();
    syncHero();
    renderTabs();
    const group = items.filter(item => item.type === tab);
    if (!selected || !group.some(item => item.id === selected)) selected = group[0]?.id || null;
    const item = itemById(selected);
    grid.replaceChildren();
    group.forEach(entry => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'wardrobe-card';
      card.dataset.itemId = entry.id;
      card.classList.toggle('is-selected', entry.id === selected);
      card.classList.toggle('is-worn', current(entry.id));
      card.setAttribute('aria-pressed', String(entry.id === selected));
      const art = document.createElement('span');
      art.className = `wardrobe-card-art art-${entry.type} art-${entry.id}`;
      art.append(itemArt(entry, 'wardrobe-card-thumbnail'));
      const label = document.createElement('span');
      label.className = 'wardrobe-card-name'; label.textContent = entry.name;
      const meta = document.createElement('span');
      meta.className = 'wardrobe-card-meta';
      meta.textContent = entry.type === 'decor' ? (current(entry.id) ? 'На полянке' : own(entry.id) ? 'В коллекции' : `${entry.price} 🐟`) : current(entry.id) ? '✓ Надето' : own(entry.id) ? 'В коллекции' : `${entry.price} 🐟`;
      card.append(art, label, meta);
      card.addEventListener('click', () => select(entry.id));
      grid.append(card);
    });
    $('[data-balance]').textContent = String(Number(profile().balance) || 0);
    $('[data-section-title]').textContent = TAB_NAMES[tab];
    $('[data-selected-name]').textContent = item?.name || '';
    $('[data-item-copy]').textContent = item?.type === 'hero' ? 'Примерь нового пушистого друга на следующую игру.' : item?.type === 'tower' ? 'Новая фактура для твоей башни в пещере.' : 'Укрась полянку и покажи, что уже собрано.';
    renderScene(item);

    const action = $('.wardrobe-action');
    action.disabled = busy || !item || eco.preview;
    action.classList.remove('is-confirm');
    action.onclick = null;
    if (!item) action.textContent = 'Нет предметов';
    else if (current(item.id)) {
      action.textContent = item.type === 'decor' ? 'Убрать с полянки' : '✓ Уже надето';
      action.disabled = busy || eco.preview || item.type !== 'decor';
      if (item.type === 'decor') action.onclick = () => choose(item);
    } else if (own(item.id)) {
      action.textContent = item.type === 'decor' ? 'Добавить на полянку' : 'Надеть';
      action.onclick = () => choose(item);
    } else if (Number(profile().balance) < item.price) {
      action.textContent = `Не хватает ${item.price - Number(profile().balance)} 🐟`;
      action.disabled = true;
    } else if (confirmId === item.id) {
      action.textContent = `Подтвердить · ${item.price} 🐟`;
      action.classList.add('is-confirm');
      action.onclick = () => choose(item, confirmationBalance);
    } else {
      action.textContent = `Купить за ${item.price} 🐟`;
      action.onclick = () => { confirmId = item.id; confirmationBalance = Number(profile().balance); render(); };
    }

    const daily = $('[data-daily]');
    daily.disabled = busy || eco.preview || !eco.dailyAvailable;
    daily.textContent = eco.dailyAvailable ? '🎁 Ежедневный подарок  +50' : '✓ Подарок получен';
    daily.onclick = () => {
      if (eco.preview || busy) return;
      const ok = eco.daily?.();
      showStatus(ok ? 'Рыбки зачислены! +50 🐟' : 'Сегодня подарок уже получен');
      render();
    };
    const adgift = $('[data-adgift]');
    const adok = !eco.preview && eco.persistent && !!ads?.available?.();
    adgift.hidden = !adok;
    adgift.disabled = busy || !adok || !eco.giftAvailable;
    adgift.textContent = eco.giftAvailable ? '▶ Подарок за видео  +50' : 'Сегодня подарки закончились';
    adgift.onclick = runAdGift;
    $('.wardrobe-storage').hidden = !!eco.persistent;
    restoreFocus(focusKey);
  }
  function choose(item, expectedBalance = Number(profile().balance)) {
    if (busy || eco.preview) return;
    const wasWorn = current(item.id);
    busy = true;
    render();
    let ok = false;
    try { ok = eco.choose(item.id, expectedBalance) === true; } catch {}
    busy = false;
    confirmId = null;
    confirmationBalance = null;
    if (ok) {
      syncHero();
      showStatus(item.type === 'decor' ? (wasWorn ? `${item.name} убрано с полянки.` : `${item.name} добавлено на полянку!`) : `${item.name} теперь с тобой!`);
    } else showStatus('Не удалось сохранить. Проверь баланс и попробуй ещё раз.');
    render();
  }
  async function runAdGift() {
    if (busy || eco.preview || !eco.persistent || !ads?.available?.() || !eco.giftAvailable) return;
    busy = true;
    render();
    let ok = false;
    try { ok = await ads.show('gift', () => eco.gift()) === true; } catch {}
    busy = false;
    showStatus(ok ? 'Подарок получен! +50 🐟' : 'Видео недоступно. Попробуй позже.');
    render();
  }
  function close() {
    if (!busy && dialog.open) dialog.close();
  }
  $('.wardrobe-close').addEventListener('click', close);
  dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
  let onClose = null;
  dialog.addEventListener('close', () => {
    if (busy || dialog.open) return;
    clearTimeout(statusTimer);
    preview.replaceChildren();
    if (previousFocus?.isConnected) previousFocus.focus();
    previousFocus = null;
    const callback = onClose;
    onClose = null;
    callback?.();
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    if (confirmId) { confirmId = null; confirmationBalance = null; render(); return; }
    close();
  });
  eco.subscribe?.(() => { syncHero(); if (dialog.open) render(); });
  syncHero();
  render();
  return function openWardrobe(onCloseCallback) {
    onClose = typeof onCloseCallback === 'function' ? onCloseCallback : null;
    previousFocus = document.activeElement;
    selected = null; tab = 'hero'; confirmId = null; confirmationBalance = null;
    render();
    if (!dialog.open) dialog.showModal();
    $('.wardrobe-close').focus();
  };
}
