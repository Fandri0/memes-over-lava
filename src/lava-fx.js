const MAX_PARTICLES = 120;
const DPR_LIMIT = 2;
const TAU = Math.PI * 2;

/**
 * Installs ambient sparks and lava droplets on a positioned game root.
 * Returns a cleanup function so the effect can be safely re-mounted.
 */
export function installLavaEffects(root) {
  const noop = () => {};
  if (!root || typeof root.appendChild !== 'function') return noop;

  const doc = root.ownerDocument || globalThis.document;
  const view = doc?.defaultView || globalThis.window;
  if (!doc?.createElement || !view?.requestAnimationFrame) return noop;

  const canvas = doc.createElement('canvas');
  canvas.className = 'lava-fx';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.pointerEvents = 'none';

  let context;
  try {
    context = canvas.getContext('2d', { alpha: true });
  } catch {
    return noop;
  }
  if (!context) return noop;

  root.appendChild(canvas);

  const reducedMotionQuery = view.matchMedia?.('(prefers-reduced-motion: reduce)');
  const particles = [];
  const lavaImage = root.querySelector?.('.lava-art') || null;
  const random = (min, max) => min + Math.random() * (max - min);

  let width = 0;
  let height = 0;
  let dpr = 1;
  let surfaceY = 0;
  let sparkClock = 0;
  let bubbleClock = 0;
  let slowBubbleClock = 0;
  let frameId = 0;
  let previousTime = 0;
  let disposed = false;
  let reducedMotion = Boolean(reducedMotionQuery?.matches);

  function suspended() {
    return Boolean(doc.hidden || root.inert || root.hasAttribute?.('inert'));
  }

  function updateSurface() {
    const rootTop = root.getBoundingClientRect().top;
    const lavaRect = lavaImage?.getBoundingClientRect?.();
    surfaceY = lavaRect?.height
      ? Math.max(0, Math.min(height, lavaRect.top - rootTop + lavaRect.height * 0.18))
      : height;
  }

  function updateSize() {
    if (disposed) return;

    const rootRect = root.getBoundingClientRect();
    const nextWidth = Math.max(0, rootRect.width);
    const nextHeight = Math.max(0, rootRect.height);
    if (!nextWidth || !nextHeight) {
      width = 0;
      height = 0;
      syncLoop();
      return;
    }

    width = nextWidth;
    height = nextHeight;
    dpr = Math.min(Math.max(1, view.devicePixelRatio || 1), DPR_LIMIT);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);

    updateSurface();

    particles.length = 0;
    sparkClock = 0;
    bubbleClock = 0;
    slowBubbleClock = 0;
    context.clearRect(0, 0, width, height);
    syncLoop();
  }

  function makeParticle(kind) {
    const x = random(0, width);
    const surface = surfaceY;
    if (kind === 'spark') {
      return {
        kind,
        x,
        y: surface - random(0, 5),
        vx: random(-48, 48),
        vy: -random(155, 340),
        gravity: random(410, 560),
        radius: random(1.3, 2.6),
        age: 0,
        life: random(1.9, 2.6),
        hue: Math.random() < 0.5 ? '#ffd45b' : '#fff1aa',
      };
    }

    if (kind === 'drop') {
      const bubble = Math.random() < 0.6;
      return {
        kind: bubble ? 'bubble' : 'drop',
        x,
        y: surface - random(0, 4),
        vx: random(-32, 32),
        vy: -random(190, 300),
        gravity: random(250, 360),
        radius: bubble ? random(5, 9) : random(3, 5.2),
        age: 0,
        life: random(3, 3.6),
      };
    }

    return {
      kind: 'lava-bubble',
      x,
      y: Math.min(height, surface + random(5, 30)),
      vx: random(-7, 7),
      vy: -random(25, 50),
      gravity: random(10, 28),
      radius: random(4, 7.5),
      age: 0,
      life: random(2.8, 4.4),
    };
  }

  function makeSplash(x, y, radius, hue) {
    return {
      kind: 'splash',
      x,
      y,
      radius: Math.max(1.5, radius * 0.45),
      maxRadius: Math.max(5, radius * 2.2),
      age: 0,
      life: 0.2,
      hue: hue || '#ffd45b',
    };
  }

  function emit(kind) {
    if (particles.length >= MAX_PARTICLES) return;
    particles.push(makeParticle(kind));
  }

  function drawSpark(particle, alpha) {
    const trailX = particle.x - particle.vx * 0.024;
    const trailY = particle.y - particle.vy * 0.024;
    context.globalAlpha = alpha * 0.7;
    context.strokeStyle = particle.hue;
    context.lineWidth = particle.radius;
    context.beginPath();
    context.moveTo(trailX, trailY);
    context.lineTo(particle.x, particle.y);
    context.stroke();

    context.globalAlpha = alpha;
    context.fillStyle = '#fff6c9';
    context.shadowColor = particle.hue;
    context.shadowBlur = 7;
    context.beginPath();
    context.arc(particle.x, particle.y, particle.radius, 0, TAU);
    context.fill();
    context.shadowBlur = 0;
  }

  function drawDrop(particle, alpha) {
    const tailX = particle.x - particle.vx * 0.02;
    const tailY = particle.y - particle.vy * 0.02;
    context.globalAlpha = alpha * 0.5;
    context.strokeStyle = '#ff8a34';
    context.lineWidth = Math.max(1, particle.radius * 0.7);
    context.beginPath();
    context.moveTo(tailX, tailY);
    context.lineTo(particle.x, particle.y);
    context.stroke();

    context.globalAlpha = alpha;
    context.fillStyle = '#ffd45b';
    context.shadowColor = '#ff8a34';
    context.shadowBlur = 8;
    context.beginPath();
    context.arc(particle.x, particle.y, particle.radius, 0, TAU);
    context.fill();
    context.shadowBlur = 0;
  }

  function drawBubble(particle, alpha, insideLava = false) {
    const radius = particle.radius;
    const tailLength = insideLava ? 0.015 : 0.035;
    if (!insideLava) {
      context.globalAlpha = alpha * 0.35;
      context.strokeStyle = '#ff9c43';
      context.lineWidth = Math.max(1, radius * 0.45);
      context.beginPath();
      context.moveTo(particle.x - particle.vx * tailLength, particle.y - particle.vy * tailLength);
      context.lineTo(particle.x, particle.y);
      context.stroke();
    }

    context.globalAlpha = alpha * (insideLava ? 0.48 : 0.84);
    context.fillStyle = insideLava ? '#ff8a3440' : '#ffae4b55';
    context.strokeStyle = insideLava ? '#ffd45b' : '#ffe08a';
    context.lineWidth = insideLava ? 1.5 : 1.2;
    context.shadowColor = '#ff9a3e';
    context.shadowBlur = insideLava ? 8 : 6;
    context.beginPath();
    context.arc(particle.x, particle.y, radius, 0, TAU);
    context.fill();
    context.stroke();
    context.shadowBlur = 0;

    context.globalAlpha = alpha * 0.85;
    context.fillStyle = '#fff1b7';
    context.beginPath();
    context.arc(particle.x - radius * 0.32, particle.y - radius * 0.34, Math.max(1, radius * 0.17), 0, TAU);
    context.fill();
  }

  function drawSplash(particle, alpha) {
    const progress = particle.age / particle.life;
    const radius = particle.radius + (particle.maxRadius - particle.radius) * progress;
    context.globalAlpha = alpha * (1 - progress);
    context.strokeStyle = particle.hue;
    context.lineWidth = 1.5 * (1 - progress * 0.45);
    context.beginPath();
    context.ellipse(particle.x, particle.y, radius, Math.max(1, radius * 0.32), 0, Math.PI, TAU);
    context.stroke();

    context.fillStyle = '#fff0b0';
    context.beginPath();
    context.arc(particle.x, particle.y - 1, 1.5 * (1 - progress), 0, TAU);
    context.fill();
  }

  function drawParticles() {
    context.clearRect(0, 0, width, height);
    context.save();
    context.beginPath();
    context.rect(0, 0, width, surfaceY + 1);
    context.clip();
    for (const particle of particles) {
      if (particle.kind === 'lava-bubble') continue;
      const alpha = Math.max(0, 1 - particle.age / particle.life);
      if (particle.kind === 'spark') drawSpark(particle, alpha);
      else if (particle.kind === 'drop') drawDrop(particle, alpha);
      else if (particle.kind === 'bubble') drawBubble(particle, alpha);
      else if (particle.kind === 'splash') drawSplash(particle, alpha);
    }
    context.restore();

    context.save();
    context.beginPath();
    context.rect(0, surfaceY, width, Math.max(0, height - surfaceY));
    context.clip();
    for (const particle of particles) {
      if (particle.kind !== 'lava-bubble') continue;
      const alpha = Math.max(0, 1 - particle.age / particle.life);
      drawBubble(particle, alpha, true);
    }
    context.restore();

    context.globalAlpha = 1;
    context.shadowBlur = 0;
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const particle = particles[i];
      particle.age += dt;
      if (particle.kind === 'splash') {
        if (particle.age >= particle.life) particles.splice(i, 1);
        continue;
      }

      const previousY = particle.y;
      particle.vy += particle.gravity * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;

      const crossedSurface = particle.kind === 'lava-bubble'
        ? previousY >= surfaceY && particle.y < surfaceY && particle.vy < 0
        : previousY <= surfaceY && particle.y > surfaceY && particle.vy > 0;
      if (crossedSurface) {
        const hue = particle.kind === 'spark' ? '#ffd45b' : '#ffb84c';
        particles[i] = makeSplash(particle.x, surfaceY, particle.radius, hue);
        continue;
      }

      if (particle.age >= particle.life || particle.x < -24 || particle.x > width + 24 || particle.y > height + 12) {
        particles.splice(i, 1);
      }
    }
  }

  function tick(time) {
    frameId = 0;
    if (!canAnimate()) return;
    updateSurface();

    const dt = previousTime ? Math.min(0.05, Math.max(0, (time - previousTime) / 1000)) : 0;
    previousTime = time;

    if (dt > 0) {
      const mobile = width < 600;
      const rateScale = mobile ? 0.4 : 1;
      sparkClock += dt * rateScale;
      bubbleClock += dt * rateScale;
      slowBubbleClock += dt * (mobile ? 0.14 : 0.35);

      while (sparkClock >= 1 / 19) {
        sparkClock -= 1 / 19;
        if (Math.random() < 0.72) emit('spark');
      }
      while (bubbleClock >= 1 / 4) {
        bubbleClock -= 1 / 4;
        if (Math.random() < 0.9) emit('drop');
      }
      while (slowBubbleClock >= 1) {
        slowBubbleClock -= 1;
        emit('lava-bubble');
      }
      updateParticles(dt);
    }

    drawParticles();
    frameId = view.requestAnimationFrame(tick);
  }

  function canAnimate() {
    return !disposed && !reducedMotion && !suspended() && width > 0 && height > 0;
  }

  function syncLoop() {
    if (canAnimate()) {
      if (!frameId) {
        previousTime = 0;
        frameId = view.requestAnimationFrame(tick);
      }
      return;
    }

    if (frameId) {
      view.cancelAnimationFrame(frameId);
      frameId = 0;
    }
    previousTime = 0;
    if (reducedMotion) {
      particles.length = 0;
      context.clearRect(0, 0, width, height);
    }
  }

  const ResizeObserverCtor = view.ResizeObserver || globalThis.ResizeObserver;
  let resizeObserver = null;
  if (ResizeObserverCtor) {
    resizeObserver = new ResizeObserverCtor(updateSize);
    resizeObserver.observe(root);
    if (lavaImage) resizeObserver.observe(lavaImage);
  } else {
    view.addEventListener?.('resize', updateSize, { passive: true });
  }

  const MutationObserverCtor = view.MutationObserver || globalThis.MutationObserver;
  const mutationObserver = MutationObserverCtor
    ? new MutationObserverCtor(syncLoop)
    : null;
  mutationObserver?.observe(root, { attributes: true, attributeFilter: ['inert'] });

  const onVisibilityChange = () => syncLoop();
  const onReducedMotionChange = (event) => {
    reducedMotion = Boolean(event.matches);
    syncLoop();
  };
  doc.addEventListener?.('visibilitychange', onVisibilityChange);
  if (reducedMotionQuery?.addEventListener) {
    reducedMotionQuery.addEventListener('change', onReducedMotionChange);
  } else {
    reducedMotionQuery?.addListener?.(onReducedMotionChange);
  }
  lavaImage?.addEventListener?.('load', updateSize);

  updateSize();

  return function disposeLavaEffects() {
    if (disposed) return;
    disposed = true;
    if (frameId) view.cancelAnimationFrame(frameId);
    frameId = 0;
    resizeObserver?.disconnect();
    mutationObserver?.disconnect();
    doc.removeEventListener?.('visibilitychange', onVisibilityChange);
    if (reducedMotionQuery?.removeEventListener) {
      reducedMotionQuery.removeEventListener('change', onReducedMotionChange);
    } else {
      reducedMotionQuery?.removeListener?.(onReducedMotionChange);
    }
    view.removeEventListener?.('resize', updateSize);
    lavaImage?.removeEventListener?.('load', updateSize);
    particles.length = 0;
    canvas.remove();
  };
}


