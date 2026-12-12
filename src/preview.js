const PREVIEW_HASHES = new Set(['#preview', '#demo']);
const PREVIEW_PARAMS = ['preview', 'demo'];

export function isPreviewRequested(location = globalThis.location) {
  if (!location) return false;
  if (PREVIEW_HASHES.has(String(location.hash || '').toLowerCase())) return true;
  try {
    const params = new URLSearchParams(String(location.search || ''));
    return PREVIEW_PARAMS.some(name => params.has(name));
  } catch {
    return false;
  }
}

/** Adds a small opt-in panel for fast-forwarding through levels and locations. */
export function installPreviewMode(options = {}) {
  const doc = options.document || globalThis.document;
  const view = options.window || globalThis.window || doc?.defaultView;
  const enabled = options.enabled ?? isPreviewRequested(view?.location || globalThis.location);
  if (!enabled || !doc?.body || typeof doc.createElement !== 'function') return null;

  const panel = doc.createElement('aside');
  panel.className = 'preview-tools';
  panel.setAttribute('aria-label', 'Просмотр анимаций');
  panel.innerHTML = `
    <p class="preview-tools__title">Просмотр анимаций</p>
    <p class="preview-tools__status" data-preview-status>Загрузка…</p>
    <div class="preview-tools__actions">
      <button type="button" data-preview-next title="Следующий уровень (↑)">↑ Уровень</button>
      <button type="button" data-preview-stage title="Следующая локация (Shift + ↑)">↑ Локация</button>
      <button type="button" data-preview-restart title="Начать заново (R)">↻ Заново</button>
    </div>`;
  doc.body.append(panel);
  doc.body.classList.add('preview-mode');

  const status = panel.querySelector('[data-preview-status]');
  const nextButton = panel.querySelector('[data-preview-next]');
  const stageButton = panel.querySelector('[data-preview-stage]');
  const restartButton = panel.querySelector('[data-preview-restart]');
  const buttons = [nextButton, stageButton, restartButton].filter(Boolean);
  let busy = false;
  let pending = Promise.resolve();

  function refreshStatus() {
    if (!status) return;
    const label = typeof options.getStatus === 'function' ? options.getStatus() : '';
    status.textContent = label || 'Просмотр анимаций';
  }

  function setBusy(value) {
    busy = value;
    panel.classList.toggle('is-busy', value);
    buttons.forEach(button => { button.disabled = value; });
  }

  function run(action) {
    if (typeof action !== 'function') return Promise.resolve();
    if (busy) return pending;
    setBusy(true);
    pending = Promise.resolve()
      .then(action)
      .catch(error => { view?.console?.error?.('Не удалось выполнить действие просмотра', error); })
      .finally(() => {
        setBusy(false);
        refreshStatus();
      });
    return pending;
  }

  nextButton?.addEventListener('click', () => run(options.onNextLevel));
  stageButton?.addEventListener('click', () => run(options.onNextStage));
  restartButton?.addEventListener('click', () => run(options.onRestart));

  function onKeydown(event) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      run(event.shiftKey ? options.onNextStage : options.onNextLevel);
      return;
    }
    if (!event.shiftKey && String(event.key).toLowerCase() === 'r') {
      event.preventDefault();
      run(options.onRestart);
    }
  }
  doc.addEventListener('keydown', onKeydown);

  const api = {
    nextLevel: () => run(options.onNextLevel),
    nextStage: () => run(options.onNextStage),
    restart: () => run(options.onRestart),
    refresh: refreshStatus,
  };
  if (view) view.memePreview = api;
  refreshStatus();

  return {
    api,
    panel,
    refresh: refreshStatus,
    dispose() {
      doc.removeEventListener('keydown', onKeydown);
      panel.remove();
      doc.body.classList.remove('preview-mode');
      if (view?.memePreview === api) delete view.memePreview;
    },
  };
}
