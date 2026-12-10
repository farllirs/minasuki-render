import { parseAngle, splitTopLevel, tokens, parseColor } from '../css/values.js';

export function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sampleX = t => ((ax * t + bx) * t + cx) * t;
  const sampleY = t => ((ay * t + by) * t + cy) * t;
  const sampleDX = t => (3 * ax * t + 2 * bx) * t + cx;
  return function bezier(x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const xe = sampleX(t) - x;
      if (Math.abs(xe) < 1e-5) return sampleY(t);
      const d = sampleDX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= xe / d;
    }
    let lo = 0, hi = 1;
    t = x;
    for (let i = 0; i < 30; i++) {
      const v = sampleX(t);
      if (Math.abs(v - x) < 1e-5) break;
      if (v < x) lo = t; else hi = t;
      t = (lo + hi) / 2;
    }
    return sampleY(t);
  };
}

const KEYWORDS = {
  linear: x => x,
  ease: cubicBezier(0.25, 0.1, 0.25, 1),
  'ease-in': cubicBezier(0.42, 0, 1, 1),
  'ease-out': cubicBezier(0, 0, 0.58, 1),
  'ease-in-out': cubicBezier(0.42, 0, 0.58, 1),
  'step-start': x => x < 1 ? 1 : 1,
  'step-end': x => x < 1 ? 0 : 1,
};

export function easingFunction(raw) {
  const s = String(raw || 'ease').trim();
  if (KEYWORDS[s]) return KEYWORDS[s];
  const cb = /^cubic-bezier\(([^)]*)\)$/.exec(s);
  if (cb) {
    const n = cb[1].split(',').map(Number);
    if (n.length === 4 && n.every(Number.isFinite)) return cubicBezier(n[0], n[1], n[2], n[3]);
  }
  const st = /^steps\(([^)]*)\)$/.exec(s);
  if (st) {
    const parts = st[1].split(',').map(x => x.trim());
    const count = parseInt(parts[0], 10) || 1;
    const pos = parts[1] || 'end';
    return x => {
      let v = x;
      if (pos === 'start' || pos === 'jump-start') v = Math.floor(x * count + 1) / count;
      else if (pos === 'end' || pos === 'jump-end') v = Math.ceil(x * count) / count;
      else v = Math.round(x * count) / count;
      return Math.max(0, Math.min(1, v));
    };
  }
  return KEYWORDS.linear;
}

export function parseTimingFunctionForCSS(raw) {
  return String(raw || 'linear').trim();
}

export { splitTopLevel, tokens, parseColor, parseAngle };
