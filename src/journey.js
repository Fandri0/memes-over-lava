export const STAGES = [
  { title: 'Глубины', image: '/assets/cave-natural-desktop.webp', mobile: '/assets/cave-natural-mobile.webp' },
  { title: 'Живой грот', image: '/assets/stage-2-living-grotto.webp' },
  { title: 'У самого выхода', image: '/assets/stage-3-sunlit-exit.webp' },
  { title: 'Свобода!', image: '/assets/final-sunlit-clearing.webp' },
];

export function stageForRound(round, total) {
  if (round <= Math.round((total - 1) / 3)) return 0;
  if (round <= Math.round(2 * (total - 1) / 3)) return 1;
  return 2;
}

/** Overscanned scenery pans within its edges; locations dissolve without tiling. */
export function createJourney(root) {
  const canvas = document.createElement('canvas');
  canvas.className = 'journey-background';
  canvas.setAttribute('aria-hidden', 'true');
  root.prepend(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable');
  const overlay = document.createElement('canvas');
  const overlayCtx = overlay.getContext('2d');
  if (!overlayCtx) throw new Error('Canvas is unavailable');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = window.matchMedia('(max-width: 600px) and (orientation: portrait)');
  const images = new Map();
  let current = 0;
  let width = 1;
  let height = 1;
  let pending = null;
  let cameraOffset = 0;
  let cameraFrame = null;
  let transitionFrame = null;
  let previewFrame = null;
  let previewLoad = null;
  let currentImage = null;
  let stageCameraStart = 0;
  let round = 1;
  let total = 1;
  let previewStage = null;
  let previewImage = null;
  let previewProgress = 0;
  let previewTarget = 0;
  let previewGeneration = 0;
  let ctxDpr = 1;

  function url(stage) {
    return narrow.matches && STAGES[stage].mobile ? STAGES[stage].mobile : STAGES[stage].image;
  }
  function load(stage) {
    const source = url(stage);
    if (!images.has(source)) {
      images.set(source, new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => { images.delete(source); reject(new Error(`Cannot load ${source}`)); };
        img.src = source;
      }));
    }
    return images.get(source);
  }
  function paintScene(target, image, cameraStart, shift = 0) {
    const scale = Math.max(width / image.width, height / image.height) * 1.18;
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    const travel = drawHeight - height;
    const pan = Math.max(0, Math.min(travel, (cameraOffset - cameraStart) * .2));
    target.drawImage(image, 0, 0, image.width, image.height,
      (width - drawWidth) / 2, -travel + pan + shift, drawWidth, drawHeight);
  }
  function paintPreview(nextImage, progress) {
    ctx.clearRect(0, 0, width, height);
    ctx.globalAlpha = 1;
    paintScene(ctx, currentImage, stageCameraStart, Math.max(0, 1.5 * progress - .5) * .75 * height);
    overlayCtx.setTransform(ctxDpr, 0, 0, ctxDpr, 0, 0);
    overlayCtx.clearRect(0, 0, width, height);
    paintScene(overlayCtx, nextImage, cameraOffset, -Math.max(0, 1 - 1.5 * progress) * .6 * height);
    overlayCtx.globalCompositeOperation = 'destination-in';
    const gradient = overlayCtx.createLinearGradient(0, (1.5 * progress - .5) * height, 0, 1.5 * progress * height);
    gradient.addColorStop(0, 'rgba(0,0,0,1)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    overlayCtx.fillStyle = gradient;
    overlayCtx.fillRect(0, 0, width, height);
    overlayCtx.globalCompositeOperation = 'source-over';
    ctx.drawImage(overlay, 0, 0, canvas.width, canvas.height, 0, 0, width, height);
  }
  function draw(image) {
    currentImage = image;
    ctx.clearRect(0, 0, width, height);
    ctx.globalAlpha = 1;
    if (previewStage !== null && previewImage && !reduced.matches) paintPreview(previewImage, previewProgress);
    else paintScene(ctx, image, stageCameraStart);
  }
  async function resize() {
    const bounds = root.getBoundingClientRect();
    width = Math.max(1, bounds.width + 96);
    height = Math.max(1, bounds.height + 96);
    ctxDpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = overlay.width = Math.round(width * ctxDpr);
    canvas.height = overlay.height = Math.round(height * ctxDpr);
    ctx.setTransform(ctxDpr, 0, 0, ctxDpr, 0, 0);
    overlayCtx.setTransform(ctxDpr, 0, 0, ctxDpr, 0, 0);
    try {
      const image = await load(current);
      if (!pending) draw(image);
    } catch { /* Keep the existing artwork; transitionTo allows a retry. */ }
  }
  new ResizeObserver(resize).observe(root);

  function clearPreview() {
    previewGeneration++;
    if (previewFrame !== null) cancelAnimationFrame(previewFrame);
    previewFrame = null;
    previewStage = null;
    previewImage = null;
    previewLoad = null;
    previewProgress = 0;
    previewTarget = 0;
  }
  function locatePreview() {
    let targetStage = null;
    let target = 0;
    for (let i = 1; i <= 3; i++) {
      const upcoming = round + i;
      const stage = upcoming > total ? 3 : stageForRound(upcoming, total);
      if (stage > current) {
        targetStage = stage;
        target = .34 * (4 - i) / 3;
        break;
      }
    }
    if (reduced.matches || targetStage === null) {
      clearPreview();
      if (currentImage && !pending) draw(currentImage);
      return;
    }
    if (previewStage !== targetStage) {
      clearPreview();
      previewStage = targetStage;
      const generation = previewGeneration;
      previewLoad = load(targetStage);
      previewLoad.then(image => {
        if (generation !== previewGeneration || previewStage !== targetStage) return;
        previewImage = image;
        if (!pending) animatePreview(previewTarget);
      }).catch(() => {});
    }
    previewTarget = target;
    if (previewImage) animatePreview(target);
  }
  function animatePreview(target) {
    if (previewFrame !== null) cancelAnimationFrame(previewFrame);
    previewFrame = null;
    const from = previewProgress;
    if (from === target) { if (currentImage && !pending) draw(currentImage); return; }
    let started;
    function tick(now) {
      started ??= now;
      const t = Math.min(1, (now - started) / 650);
      const eased = t * t * (3 - 2 * t);
      previewProgress = from + (target - from) * eased;
      if (currentImage && !pending) draw(currentImage);
      previewFrame = t < 1 ? requestAnimationFrame(tick) : null;
    }
    previewFrame = requestAnimationFrame(tick);
  }
  async function transitionTo(stage) {
    if (!Number.isInteger(stage) || !STAGES[stage]) throw new RangeError('Unknown stage');
    if (pending) return pending;
    if (stage === current) return;
    if (previewFrame !== null) cancelAnimationFrame(previewFrame);
    previewFrame = null;
    const from = current;
    const initial = previewStage === stage ? previewProgress : 0;
    pending = (async () => {
      const [oldImage, nextImage] = await Promise.all([load(from), load(stage)]);
      root.classList.add('is-ascending');
      const duration = reduced.matches ? 100 : 900;
      await new Promise(resolve => {
        let start;
        function tick(now) {
          start ??= now;
          const time = Math.min(1, (now - start) / duration);
          const eased = time * time * time * (time * (time * 6 - 15) + 10);
          const progress = initial + (1 - initial) * eased;
          if (reduced.matches) {
            ctx.clearRect(0, 0, width, height);
            ctx.globalAlpha = 1;
            paintScene(ctx, oldImage, stageCameraStart);
            ctx.globalAlpha = time;
            paintScene(ctx, nextImage, cameraOffset);
            ctx.globalAlpha = 1;
          } else paintPreview(nextImage, progress);
          if (time < 1) transitionFrame = requestAnimationFrame(tick);
          else resolve();
        }
        transitionFrame = requestAnimationFrame(tick);
      });
      current = stage;
      clearPreview();
      stageCameraStart = cameraOffset;
      draw(nextImage);
      root.dataset.stage = String(stage);
    })();
    try { await pending; }
    finally { pending = null; transitionFrame = null; root.classList.remove('is-ascending'); }
  }

  return {
    async init() {
      await resize();
      draw(await load(0));
      root.dataset.stage = '0';
      root.classList.add('journey-ready');
      for (let stage = 1; stage < STAGES.length; stage++) load(stage).catch(() => {});
    },
    transitionTo,
    setRound(value, count) {
      round = Math.max(1, Number(value) || 1);
      total = Math.max(1, Number(count) || 1);
      locatePreview();
    },
    setCameraOffset(value) {
      const target = Math.max(0, Number(value) || 0);
      if (cameraFrame !== null) cancelAnimationFrame(cameraFrame);
      cameraFrame = null;
      if (reduced.matches || target === cameraOffset) {
        cameraOffset = target;
        if (currentImage && !pending) draw(currentImage);
        return;
      }
      const from = cameraOffset;
      let start;
      function tick(now) {
        start ??= now;
        const progress = Math.min(1, (now - start) / 650);
        const eased = progress * progress * (3 - 2 * progress);
        cameraOffset = from + (target - from) * eased;
        if (currentImage && !pending) draw(currentImage);
        cameraFrame = progress < 1 ? requestAnimationFrame(tick) : null;
      }
      cameraFrame = requestAnimationFrame(tick);
    },
    async reset() {
      if (pending) await pending;
      if (transitionFrame !== null) cancelAnimationFrame(transitionFrame);
      transitionFrame = null;
      clearPreview();
      if (cameraFrame !== null) cancelAnimationFrame(cameraFrame);
      cameraFrame = null;
      cameraOffset = 0;
      stageCameraStart = 0;
      current = 0;
      round = 1;
      root.dataset.stage = '0';
      draw(await load(0));
    },
  };
}
