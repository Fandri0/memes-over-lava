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
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = window.matchMedia('(max-width: 600px) and (orientation: portrait)');
  const images = new Map();
  let current = 0;
  let width = 1;
  let height = 1;
  let pending = null;
  let cameraOffset = 0;
  let cameraFrame = null;
  let currentImage = null;
  let stageCameraStart = 0;

  function url(stage) {
    return narrow.matches && STAGES[stage].mobile ? STAGES[stage].mobile : STAGES[stage].image;
  }
  function load(stage) {
    const source = url(stage);
    if (!images.has(source)) {
      const promise = new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => { images.delete(source); reject(new Error(`Cannot load ${source}`)); };
        img.src = source;
      });
      images.set(source, promise);
    }
    return images.get(source);
  }
  function paintScene(image, cameraStart, shift = 0) {
    const scale = Math.max(width / image.width, height / image.height) * 1.18;
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    const travel = drawHeight - height;
    const pan = Math.max(0, Math.min(travel, (cameraOffset - cameraStart) * .2 + shift));
    ctx.drawImage(image, 0, 0, image.width, image.height,
      (width - drawWidth) / 2, -travel + pan, drawWidth, drawHeight);
  }
  function draw(image) {
    currentImage = image;
    ctx.clearRect(0, 0, width, height);
    ctx.globalAlpha = 1;
    paintScene(image, stageCameraStart);
  }
  async function resize() {
    const bounds = root.getBoundingClientRect();
    width = Math.max(1, bounds.width + 96);
    height = Math.max(1, bounds.height + 96);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    try {
      const image = await load(current);
      if (!pending) draw(image);
    } catch { /* Keep the existing artwork; transitionTo allows a retry. */ }
  }
  const observer = new ResizeObserver(resize);
  observer.observe(root);

  async function transitionTo(stage) {
    if (!Number.isInteger(stage) || !STAGES[stage]) throw new RangeError('Unknown stage');
    if (pending) return pending;
    if (stage === current) return;
    const from = current;
    pending = (async () => {
      const [oldImage, nextImage] = await Promise.all([load(from), load(stage)]);
      root.classList.add('is-ascending');
      const duration = reduced.matches ? 100 : 900;
      await new Promise(resolve => {
        let start;
        function tick(now) {
          start ??= now;
          const time = Math.min(1, (now - start) / duration);
          const eased = time ** 3 * (time * (time * 6 - 15) + 10);
          ctx.clearRect(0, 0, width, height);
          ctx.globalAlpha = 1;
          paintScene(oldImage, stageCameraStart, reduced.matches ? 0 : eased * 24);
          ctx.globalAlpha = eased;
          paintScene(nextImage, cameraOffset);
          ctx.globalAlpha = 1;
          if (time < 1) requestAnimationFrame(tick);
          else resolve();
        }
        requestAnimationFrame(tick);
      });
      current = stage;
      stageCameraStart = cameraOffset;
      draw(nextImage);
      root.dataset.stage = String(stage);
    })();
    try { await pending; }
    finally { pending = null; root.classList.remove('is-ascending'); }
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
      if (cameraFrame !== null) cancelAnimationFrame(cameraFrame);
      cameraFrame = null;
      cameraOffset = 0;
      stageCameraStart = 0;
      current = 0;
      root.dataset.stage = '0';
      draw(await load(0));
    },
  };
}
