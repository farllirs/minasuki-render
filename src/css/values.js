// Value parsing: lengths, colors, numbers, angles, times, calc()/min()/max()/clamp().
import colorString from 'color-string';

export function splitTopLevel(str, sep = ',') {
  const out = [];
  let depth = 0, quote = null, cur = '';
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (quote) { cur += c; if (c === quote && str[i - 1] !== '\\') quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; cur += c; continue; }
    if (c === '(') depth++;
    else if (c === ')') depth--;
    if (c === sep && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim() !== '' || out.length) out.push(cur.trim());
  return out;
}

const UNITS = {
  px: 1, pt: 96 / 72, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, q: 96 / 101.6,
};

function num(n) { return { n: true, v: n }; }
function len(px = 0, pct = 0) { return { n: false, px, pct }; }

/** Parse a length-ish value into {px,pct} or {auto:true} or null. */
export function parseLength(input, ctx = {}) {
  if (input == null) return null;
  let v = String(input).trim().toLowerCase();
  if (v === '') return null;
  if (v === 'auto') return { auto: true };
  if (v === 'none') return { auto: true };
  if (v === 'normal') return { auto: true };
  if (v === 'fit-content') return { fitContent: true };
  if (v === 'min-content') return { minContent: true };
  if (v === 'max-content') return { maxContent: true };
  if (/^(calc|min|max|clamp)\(/.test(v)) return evalMath(v, ctx);
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)$/.exec(v);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const u = m[2] || '';
  if (!u) return n === 0 ? len(0) : null; // unitless zero
  if (u === '%') return len(0, n);
  if (u === 'em') return len(n * (ctx.fontSize ?? 16));
  if (u === 'rem') return len(n * (ctx.rootFontSize ?? 16));
  if (u === 'ex' || u === 'ch') return len(n * 0.5 * (ctx.fontSize ?? 16));
  if (u === 'vw') return len(n * (ctx.vw ?? 800) / 100);
  if (u === 'vh') return len(n * (ctx.vh ?? 600) / 100);
  if (u === 'vmin') return len(n * Math.min(ctx.vw ?? 800, ctx.vh ?? 600) / 100);
  if (u === 'vmax') return len(n * Math.max(ctx.vw ?? 800, ctx.vh ?? 600) / 100);
  if (UNITS[u]) return len(n * UNITS[u]);
  return null;
}

export function resolveLength(input, ctx = {}, percentBase = 0) {
  const l = parseLength(input, ctx);
  if (!l) return undefined;
  if (l.auto) return 'auto';
  if (l.fitContent) return 'auto';
  if (l.minContent || l.maxContent) return 'auto';
  return l.px + (l.pct / 100) * (percentBase || 0);
}

export function isPercent(input) {
  const l = parseLength(input);
  return !!l && !l.auto && l.px === 0 && l.pct !== 0;
}

export function percentOf(input) {
  const l = parseLength(input);
  return l && !l.auto && l.px === 0 ? l.pct : null;
}

function evalMath(expr, ctx) {
  let i = 0;
  const s = expr;
  const peek = () => s[i];
  const skip = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  function parseExpr() { return parseAdd(); }
  function parseAdd() {
    let a = parseMul();
    for (;;) {
      skip();
      const op = s[i];
      if (op !== '+' && op !== '-') break;
      i++;
      const b = parseMul();
      if (!a || !b) return null;
      if (a.n !== b.n) return null;
      if (a.n) a = num(op === '+' ? a.v + b.v : a.v - b.v);
      else a = len(op === '+' ? a.px + b.px : a.px - b.px, op === '+' ? a.pct + b.pct : a.pct - b.pct);
    }
    return a;
  }
  function parseMul() {
    let a = parseUnary();
    for (;;) {
      skip();
      const op = s[i];
      if (op !== '*' && op !== '/') break;
      i++;
      const b = parseUnary();
      if (!a || !b) return null;
      if (op === '*') {
        if (a.n && b.n) a = num(a.v * b.v);
        else if (a.n && !b.n) a = len(a.v * b.px, a.v * b.pct);
        else if (!a.n && b.n) a = len(a.px * b.v, a.pct * b.v);
        else return null;
      } else {
        if (!b.n || b.v === 0) return null;
        if (a.n) a = num(a.v / b.v);
        else a = len(a.px / b.v, a.pct / b.v);
      }
    }
    return a;
  }
  function parseUnary() {
    skip();
    if (s[i] === '-') { i++; const a = parseUnary(); if (!a) return null; return a.n ? num(-a.v) : len(-a.px, -a.pct); }
    if (s[i] === '+') { i++; return parseUnary(); }
    return parsePrimary();
  }
  function parsePrimary() {
    skip();
    if (s[i] === '(') { i++; const a = parseExpr(); skip(); if (s[i] === ')') i++; return a; }
    const idm = /^(calc|min|max|clamp)\s*\(/.exec(s.slice(i));
    if (idm) {
      const fn = idm[1];
      i += idm[0].length;
      const args = [];
      for (;;) {
        const a = parseExpr();
        if (!a) return null;
        args.push(a);
        skip();
        if (s[i] === ',') { i++; continue; }
        if (s[i] === ')') { i++; break; }
        return null;
      }
      if (fn === 'calc') return args[0] ?? null;
      const base = ctx.percentBase ?? ctx.width ?? 0;
      const vals = args.map(a => a.n ? a.v : a.px + a.pct * base / 100);
      let r;
      if (fn === 'min') r = Math.min(...vals);
      else if (fn === 'max') r = Math.max(...vals);
      else { const [lo, val, hi] = vals; r = Math.max(lo, Math.min(val, hi)); }
      return len(r);
    }
    const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)/.exec(s.slice(i));
    if (!m) return null;
    i += m[0].length;
    const n = parseFloat(m[1]);
    const u = m[2];
    if (!u) return num(n);
    if (u === '%') return len(0, n);
    if (u === 'em') return len(n * (ctx.fontSize ?? 16));
    if (u === 'rem') return len(n * (ctx.rootFontSize ?? 16));
    if (u === 'vw') return len(n * (ctx.vw ?? 800) / 100);
    if (u === 'vh') return len(n * (ctx.vh ?? 600) / 100);
    if (u === 'vmin') return len(n * Math.min(ctx.vw ?? 800, ctx.vh ?? 600) / 100);
    if (u === 'vmax') return len(n * Math.max(ctx.vw ?? 800, ctx.vh ?? 600) / 100);
    if (UNITS[u]) return len(n * UNITS[u]);
    return null;
  }
  try {
    const r = parseExpr();
    skip();
    if (!r || i < s.length) return null;
    return r;
  } catch { return null; }
}

/** Resolve a list of four sides (margin/padding/inset) from one shorthand. */
export function expandFour(value) {
  const t = splitTopLevel(String(value).trim(), ' ');
  const parts = [];
  for (const x of t) if (x.trim()) parts.push(x.trim());
  if (parts.length === 1) return [parts[0], parts[0], parts[0], parts[0]];
  if (parts.length === 2) return [parts[0], parts[1], parts[0], parts[1]];
  if (parts.length === 3) return [parts[0], parts[1], parts[2], parts[1]];
  if (parts.length >= 4) return [parts[0], parts[1], parts[2], parts[3]];
  return ['0', '0', '0', '0'];
}

const colorCache = new Map();
const COLOR_CACHE_LIMIT = 4000;

export function parseColor(input, currentColor = 'rgba(0,0,0,1)') {
  if (input == null) return null;
  const s0 = String(input).trim().toLowerCase();
  if (!s0) return null;
  if (s0 === 'currentcolor') return currentColor;
  if (s0 === 'transparent') return 'rgba(0,0,0,0)';
  const ckey = s0;
  const hit = colorCache.get(ckey);
  if (hit !== undefined) {
    colorCache.delete(ckey);
    colorCache.set(ckey, hit);
    return hit;
  }
  const c = colorString.get(s0);
  let result = null;
  if (c) {
    let r, g, b, a;
    if (Array.isArray(c.value)) {
      [r, g, b] = c.value; a = c.value[3] ?? 1;
      if (c.model === 'hsl') [r, g, b] = hslToRgb(r, g, b);
      else if (c.model === 'hwb') [r, g, b] = hwbToRgb(r, g, b);
    } else {
      r = c.value.r; g = c.value.g; b = c.value.b; a = c.value.alpha ?? c.value.a ?? 1;
    }
    result = `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${+Number(a).toFixed(4)})`;
  }
  if (colorCache.size >= COLOR_CACHE_LIMIT) colorCache.delete(colorCache.keys().next().value);
  colorCache.set(ckey, result);
  return result;
}

function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360;
  s = Math.max(0, Math.min(100, s)) / 100;
  l = Math.max(0, Math.min(100, l)) / 100;
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = t => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [hue(h + 1 / 3) * 255, hue(h) * 255, hue(h - 1 / 3) * 255];
}

function hwbToRgb(h, w, b) {
  w = Math.max(0, Math.min(100, w)) / 100;
  b = Math.max(0, Math.min(100, b)) / 100;
  if (w + b >= 1) { const g = (w / (w + b)) * 255; return [g, g, g]; }
  const [r0, g0, b0] = hslToRgb(h, 100, 50);
  const f = k => (k / 255) * (1 - w - b) * 255 + w * 255;
  return [f(r0), f(g0), f(b0)];
}

export function parseNumber(input, def = 0) {
  if (input == null) return def;
  const v = parseFloat(input);
  return Number.isFinite(v) ? v : def;
}

export function parseAngle(input) {
  const s = String(input || '').trim().toLowerCase();
  const m = /^([+-]?[\d.]+)(deg|grad|rad|turn)?$/.exec(s);
  if (!m) return null;
  const n = parseFloat(m[1]);
  switch (m[2]) {
    case 'rad': return n * 180 / Math.PI;
    case 'grad': return n * 0.9;
    case 'turn': return n * 360;
    default: return n;
  }
}

export function parseTime(input) {
  const s = String(input || '').trim().toLowerCase();
  const m = /^([+-]?[\d.]+)(ms|s)?$/.exec(s);
  if (!m) return null;
  const n = parseFloat(m[1]);
  return m[2] === 'ms' ? n / 1000 : n;
}

/** Split a value into space-separated tokens, respecting functions. */
export function tokens(value) {
  const out = [];
  let depth = 0, cur = '';
  for (const c of String(value)) {
    if (c === '(') depth++;
    else if (c === ')') depth--;
    if (/\s/.test(c) && depth === 0) { if (cur) { out.push(cur); cur = ''; } continue; }
    cur += c;
  }
  if (cur) out.push(cur);
  return out;
}

/** Normalize a CSS property value used in animations or painting. */
export function formatNumber(n, digits = 3) {
  const r = +n.toFixed(digits);
  return Object.is(r, -0) ? 0 : r;
}
