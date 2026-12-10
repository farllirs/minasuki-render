import { splitTopLevel, tokens, parseColor, parseLength, parseAngle } from '../css/values.js';

/** Interpolate two CSS values of the same kind. */
export function interpolateValue(prop, a, b, t) {
  if (a == null || b == null) return t < 0.5 ? a : b;
  const sa = String(a).trim(), sb = String(b).trim();
  if (sa === sb) return sa;
  if (prop === 'transform') return interpolateTransform(sa, sb, t);
  if (prop === 'filter') return interpolateFilter(sa, sb, t);
  if (/color|fill|stroke/.test(prop)) {
    const ca = parseColor(sa), cb = parseColor(sb);
    if (ca && cb) return mixColor(ca, cb, t);
  }
  if (/shadow/.test(prop)) return t < 0.5 ? sa : sb;
  if (/gradient\(/.test(sa) || /gradient\(/.test(sb)) return t < 0.5 ? sa : sb;
  const pairs = splitCommon(sa, sb);
  if (pairs && pairs.length) {
    const parts = pairs.map(([x, y]) => interpolateValue(prop, x, y, t));
    return parts.join(' ');
  }
  const na = parseNumeric(sa), nb = parseNumeric(sb);
  if (na && nb) {
    if (na.pct || nb.pct) {
      const v = na.value + (nb.value - na.value) * t;
      return `${+v.toFixed(3)}${na.pct || nb.pct ? '%' : na.unit}`;
    }
    const v = na.value + (nb.value - na.value) * t;
    return `${+v.toFixed(3)}${na.unit}`;
  }
  return t < 0.5 ? sa : sb;
}

function parseNumeric(s) {
  const m = /^(-?[\d.]+)([a-z%]*)$/i.exec(s);
  if (!m) return null;
  return { value: parseFloat(m[1]), unit: m[2] || '', pct: m[2] === '%' };
}

function splitCommon(a, b) {
  const ta = splitTopLevel(a, ' '); // placeholder; tokens handles functions
  const A = tokens(a), B = tokens(b);
  if (A.length !== B.length || A.length < 2) return null;
  return A.map((x, i) => [x, B[i]]);
}

function mixColor(a, b, t) {
  const pa = rgbaArr(a), pb = rgbaArr(b);
  if (!pa || !pb) return t < 0.5 ? a : b;
  const r = pa.map((v, i) => v + (pb[i] - v) * t);
  return `rgba(${Math.round(r[0])},${Math.round(r[1])},${Math.round(r[2])},${+r[3].toFixed(4)})`;
}

function rgbaArr(c) {
  const m = /^rgba?\(([^)]+)\)$/.exec(c);
  if (!m) return null;
  const p = m[1].split(',').map(Number);
  return [p[0], p[1], p[2], p[3] ?? 1];
}

function interpolateTransform(a, b, t) {
  const fa = a.match(/[a-z]+\([^)]*\)/gi) || [];
  const fb = b.match(/[a-z]+\([^)]*\)/gi) || [];
  if (fa.length !== fb.length) return t < 0.5 ? a : b;
  const out = [];
  for (let i = 0; i < fa.length; i++) {
    const nameA = fa[i].slice(0, fa[i].indexOf('('));
    const nameB = fb[i].slice(0, fb[i].indexOf('('));
    if (nameA !== nameB) return t < 0.5 ? a : b;
    const aa = splitArgs(fa[i]), ba = splitArgs(fb[i]);
    const args = [];
    for (let j = 0; j < Math.max(aa.length, ba.length); j++) {
      const va = parseNumeric(aa[j] || '0'), vb = parseNumeric(ba[j] || '0');
      if (!va || !vb) { args.push(t < 0.5 ? aa[j] : ba[j]); continue; }
      const v = va.value + (vb.value - va.value) * t;
      args.push(`${+v.toFixed(4)}${va.unit || vb.unit}`);
    }
    out.push(`${nameA}(${args.join(', ')})`);
  }
  return out.join(' ');
}

function splitArgs(fn) {
  const inner = fn.slice(fn.indexOf('(') + 1, -1);
  return inner.split(',').map(s => s.trim());
}

function interpolateFilter(a, b, t) {
  const fa = a.match(/[a-z-]+\([^)]*\)/gi) || [];
  const fb = b.match(/[a-z-]+\([^)]*\)/gi) || [];
  if (fa.length !== fb.length) return t < 0.5 ? a : b;
  const out = [];
  for (let i = 0; i < fa.length; i++) {
    const n = fa[i].slice(0, fa[i].indexOf('('));
    const va = parseFloat(fa[i].slice(fa[i].indexOf('(') + 1));
    const vb = parseFloat(fb[i].slice(fb[i].indexOf('(') + 1));
    if (!Number.isFinite(va) || !Number.isFinite(vb)) return t < 0.5 ? a : b;
    out.push(`${n}(${+(va + (vb - va) * t).toFixed(3)}${/deg/.test(fa[i]) ? 'deg' : ''})`);
  }
  return out.join(' ');
}

export const LAYOUT_PROPS = new Set([
  'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height',
  'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-width', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
  'top', 'left', 'right', 'bottom', 'inset', 'font-size', 'line-height',
  'flex', 'flex-grow', 'flex-shrink', 'flex-basis', 'gap', 'row-gap', 'column-gap',
  'grid-template-columns', 'grid-template-rows', 'display', 'position', 'letter-spacing', 'word-spacing', 'border-radius',
]);

export function isLayoutProp(prop) {
  return LAYOUT_PROPS.has(prop) || prop.startsWith('grid-');
}
