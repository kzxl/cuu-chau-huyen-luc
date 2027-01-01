const SVG_NS = 'http://www.w3.org/2000/svg';

export const MERIDIAN_VIEWBOX = Object.freeze({ w: 320, h: 400 });
export const MERIDIAN_NODES = Object.freeze({
  nham: Object.freeze([{ x: 92, y: 270 }, { x: 78, y: 194 }, { x: 96, y: 118 }]),
  xung: Object.freeze([{ x: 160, y: 270 }, { x: 160, y: 194 }, { x: 160, y: 118 }]),
  doc: Object.freeze([{ x: 228, y: 270 }, { x: 242, y: 194 }, { x: 224, y: 118 }]),
  DANTIAN: Object.freeze({ x: 160, y: 340 }),
  CROWN: Object.freeze({ x: 160, y: 48 }),
});

export const MERIDIAN_PATHS = Object.freeze(Object.fromEntries(
  Object.entries(MERIDIAN_NODES)
    .filter(([lane]) => ['nham', 'xung', 'doc'].includes(lane))
    .map(([lane, points]) => [lane, points.slice(0, 2).map((from, index) => {
      const to = points[index + 1];
      return `M ${from.x} ${from.y} C ${from.x} ${from.y - 26}, ${to.x} ${to.y + 26}, ${to.x} ${to.y}`;
    })]),
));

export function meridianLayout(widthPx) {
  const scale = Number(widthPx) / MERIDIAN_VIEWBOX.w;
  const positions = Object.fromEntries(Object.entries(MERIDIAN_NODES)
    .filter(([, points]) => Array.isArray(points))
    .map(([lane, points]) => [lane, points.map((point) => ({ x: point.x * scale, y: point.y * scale }))]));
  return { scale, positions, minNodeGap: 68 * scale, nodeGap: 68 * scale };
}

function svgNode(name, attributes = {}) {
  const element = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return element;
}

export function buildConduitSvg(data = {}, state = {}) {
  const svg = svgNode('svg', {
    class: 'qi-conduit-svg', viewBox: '0 0 320 400', 'aria-hidden': 'true', focusable: 'false',
  });
  svg.append(svgNode('ellipse', { cx: 160, cy: 198, rx: 112, ry: 166, class: 'qi-body-aura' }));
  for (const lane of ['nham', 'xung', 'doc']) {
    for (const d of MERIDIAN_PATHS[lane]) {
      svg.append(svgNode('path', { d, class: `qi-conduit qi-${lane}` }));
      if (state.smallCycleActive) svg.append(svgNode('path', { d, class: 'qi-flow-ink' }));
    }
  }
  const relation = data?.evaluation?.resonance?.relation || data?.relation || 'neutral';
  const relationKind = ['generate', 'clash'].includes(relation) ? relation : 'neutral';
  svg.append(svgNode('path', {
    d: 'M 92 270 Q 160 300 228 270', class: `qi-relation is-${relationKind}`,
  }));
  svg.append(svgNode('circle', { cx: 160, cy: 340, r: 17, class: 'qi-dantian' }));
  svg.append(svgNode('circle', { cx: 160, cy: 48, r: 12, class: 'qi-crown' }));
  if (state.grandCycleActive) svg.append(svgNode('circle', { cx: 160, cy: 48, r: 17, class: 'qi-crown qi-crown-outer' }));
  for (const lane of data?.lanes || []) {
    for (const [index, slot] of (lane.slots || []).entries()) {
      const point = MERIDIAN_NODES[lane.key]?.[index];
      if (slot.scarred && point) svg.append(svgNode('path', {
        d: `M ${point.x - 6} ${point.y - 5} l 5 5 -4 5 8 4`, class: 'qi-crack',
      }));
    }
  }
  return svg;
}

export function buildAcupointButton(slot = {}, lane = 'nham', index = 0, flags = {}) {
  const button = document.createElement('button');
  const point = MERIDIAN_NODES[lane]?.[index] || { x: 0, y: 0 };
  button.type = 'button';
  button.style.setProperty('--x', `${point.x / MERIDIAN_VIEWBOX.w * 100}%`);
  button.style.setProperty('--y', `${point.y / MERIDIAN_VIEWBOX.h * 100}%`);
  button.className = `qi-slot${slot.nodeId ? ' is-filled' : ''}${slot.scarred ? ' is-scarred' : ''} el-${slot.element || 'void'}${flags.locked ? ' is-locked' : ''}${flags.fresh ? ' is-fresh' : ''}`;
  button.setAttribute('aria-label', slot.nameVi || `Huyệt ${index + 1}`);
  button.setAttribute('aria-pressed', String(Boolean(flags.selected)));
  button.disabled = Boolean(flags.locked);
  button.textContent = slot.nameVi || `Huyệt ${index + 1}`;
  if (Number(slot.temper) > 0) {
    const badge = document.createElement('span');
    badge.className = 'qi-temper-badge';
    badge.textContent = `Tôi ×${slot.temper}`;
    button.append(badge);
  }
  if (slot.scarred) {
    const scar = document.createElement('span');
    scar.className = 'qi-scar-mark';
    scar.textContent = 'Sẹo';
    button.append(scar);
  }
  return button;
}
