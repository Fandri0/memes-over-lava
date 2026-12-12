const SKINS = new Set(['lilac', 'ginger', 'midnight', 'tiger', 'royal', 'rainbow', 'dragon']);
const LABELS = {
  lilac: 'Сиреневый котик в золотистых наушниках', ginger: 'Рыжий котик в бирюзовых наушниках',
  midnight: 'Ночной котик в серебристых наушниках', tiger: 'Котёнок-тигр в янтарных наушниках',
  royal: 'Королевский котик с короной', rainbow: 'Радужный котик', dragon: 'Кот-дракон с крыльями'
};
let pristineSvg;
let instanceNumber = 0;

function sourceSvg() {
  if (!pristineSvg) {
    const source = document.querySelector('svg.cat-illustration');
    if (!source) throw new Error('Не найден исходный рисунок кота');
    pristineSvg = source.cloneNode(true);
    pristineSvg.classList.remove('hero');
    pristineSvg.removeAttribute('style');
    pristineSvg.removeAttribute('data-skin');
    pristineSvg.removeAttribute('aria-label');
  }
  return pristineSvg;
}

function uniqueIds(svg, prefix) {
  const ids = new Map();
  svg.querySelectorAll('[id]').forEach((node) => {
    const old = node.id;
    const replacement = `${prefix}-${old}`;
    ids.set(old, replacement);
    node.id = replacement;
  });
  const refs = ['href', 'xlink:href', 'aria-labelledby', 'aria-describedby'];
  svg.querySelectorAll('*').forEach((node) => {
    for (const attr of refs) {
      const value = node.getAttribute(attr);
      if (!value) continue;
      if (value.startsWith('#') && ids.has(value.slice(1))) node.setAttribute(attr, `#${ids.get(value.slice(1))}`);
      else if (attr.startsWith('aria-')) node.setAttribute(attr, value.split(/\s+/).map((id) => ids.get(id) || id).join(' '));
    }
    for (const attr of ['fill', 'stroke', 'filter', 'clip-path', 'mask', 'style']) {
      const value = node.getAttribute(attr);
      if (!value) continue;
      node.setAttribute(attr, value.replace(/url\(#([^)]+)\)/g, (match, id) => ids.has(id) ? `url(#${ids.get(id)})` : match));
    }
  });
}

export function applySkin(svg, id) {
  if (!(svg instanceof SVGElement)) throw new TypeError('applySkin ожидает SVG-элемент');
  const skin = SKINS.has(id) ? id : 'lilac';
  svg.setAttribute('data-skin', skin);
  svg.setAttribute('aria-label', LABELS[skin]);
  return svg;
}

export function createSkinPreview(id, animated = false) {
  const svg = sourceSvg().cloneNode(true);
  const prefix = `skin-preview-${++instanceNumber}`;
  uniqueIds(svg, prefix);
  svg.classList.remove('hero', 'hero-melting', 'hero-melted', 'cat-motion-paused', 'cat-grooming', 'cat-blinking', 'cat-face-licking');
  svg.classList.add('cat-skin-preview');
  svg.removeAttribute('style');
  svg.removeAttribute('data-skin');
  applySkin(svg, id);
  svg.dataset.previewId = prefix;
  if (animated) svg.classList.add('cat-skin-preview-animated');
  return svg;
}
