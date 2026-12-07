const BAT_SVG = `
  <svg viewBox="0 0 96 48" role="presentation" focusable="false">
    <g class="cave-bat-wing cave-bat-wing-left">
      <path d="M46 22C36 10 24 5 6 8c5 4 7 9 2 13 7 0 10 4 9 10 8-3 14-1 18 5 4-5 7-9 12-11Z" />
    </g>
    <g transform="translate(96 0) scale(-1 1)"><g class="cave-bat-wing cave-bat-wing-right">
      <path d="M46 22C36 10 24 5 6 8c5 4 7 9 2 13 7 0 10 4 9 10 8-3 14-1 18 5 4-5 7-9 12-11Z" />
    </g></g>
    <path class="cave-bat-body" d="M40 23c0-7 3-12 8-12s8 5 8 12c0 8-3 13-8 13s-8-5-8-13Z" />
    <path class="cave-bat-ear" d="M41 17 37 7l9 7m9 3 4-10-9 7" />
    <ellipse class="cave-bat-eye" cx="45" cy="23" rx="1.2" ry="1.6" />
    <ellipse class="cave-bat-eye" cx="51" cy="23" rx="1.2" ry="1.6" />
    <path class="cave-bat-muzzle" d="M46 28q2 2 4 0" />
  </svg>`;

function makeBat(doc, className) {
  const bat = doc.createElement('span');
  bat.className = `cave-bat ${className}`;
  bat.setAttribute('aria-hidden', 'true');
  bat.innerHTML = BAT_SVG;
  return bat;
}

/** Adds quiet, ambient bat silhouettes to a cave scene. */
export function installCaveLife(root) {
  const noop = () => {};
  if (!root || typeof root.appendChild !== 'function') return noop;

  const doc = root.ownerDocument || globalThis.document;
  const view = doc?.defaultView || globalThis.window;
  if (!doc?.createElement) return noop;

  const layer = doc.createElement('div');
  layer.className = 'cave-life';
  layer.setAttribute('aria-hidden', 'true');
  layer.append(
    makeBat(doc, 'cave-bat-flyer cave-bat-flyer-one'),
    makeBat(doc, 'cave-bat-flyer cave-bat-flyer-two'),
    makeBat(doc, 'cave-bat-flyer cave-bat-flyer-three'),
    makeBat(doc, 'cave-bat-hanging cave-bat-hanging-left'),
    makeBat(doc, 'cave-bat-hanging cave-bat-hanging-right'),
  );
  root.appendChild(layer);

  const syncVisibility = () => {
    const stopped = Boolean(doc.hidden || root.inert || root.hasAttribute?.('inert'));
    layer.classList.toggle('cave-life--stopped', stopped);
  };

  const Observer = view?.MutationObserver || globalThis.MutationObserver;
  const observer = Observer ? new Observer(syncVisibility) : null;
  observer?.observe(root, { attributes: true, attributeFilter: ['inert'] });
  doc.addEventListener?.('visibilitychange', syncVisibility);
  syncVisibility();

  return function disposeCaveLife() {
    observer?.disconnect();
    doc.removeEventListener?.('visibilitychange', syncVisibility);
    layer.remove();
  };
}
