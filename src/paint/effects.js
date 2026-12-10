import { parseLength, parseAngle, parseNumber, tokens } from '../css/values.js';

export function parseTransform(str, originX, originY) {
  if (!str || str === 'none') return null;
  let m = [1, 0, 0, 1, 0, 0];
  const list = str.match(/[a-z]+\([^)]*\)/gi) || [];
  for (const fn of list) {
    const name = fn.slice(0, fn.indexOf('(')).toLowerCase();
    const args = fn.slice(fn.indexOf('(') + 1, -1).split(',').map(s => s.trim());
    const n = args.map(a => parseFloat(a));
    let t = null;
    switch (name) {
      case 'translate': t = [1, 0, 0, 1, n[0] || 0, n[1] || 0]; break;
      case 'translatex': t = [1, 0, 0, 1, n[0] || 0, 0]; break;
      case 'translatey': t = [1, 0, 0, 1, 0, n[0] || 0]; break;
      case 'scale': t = [n[0] ?? 1, 0, 0, n[1] ?? n[0] ?? 1, 0, 0]; break;
      case 'scalex': t = [n[0] ?? 1, 0, 0, 1, 0, 0]; break;
      case 'scaley': t = [1, 0, 0, n[0] ?? 1, 0, 0]; break;
      case 'rotate': {
        const a = (parseAngle(args[0]) || 0) * Math.PI / 180;
        t = [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0];
        break;
      }
      case 'skew': t = [1, Math.tan((parseAngle(args[1]) || 0) * Math.PI / 180), Math.tan((parseAngle(args[0]) || 0) * Math.PI / 180), 1, 0, 0]; break;
      case 'skewx': t = [1, 0, Math.tan((parseAngle(args[0]) || 0) * Math.PI / 180), 1, 0, 0]; break;
      case 'skewy': t = [1, Math.tan((parseAngle(args[0]) || 0) * Math.PI / 180), 0, 1, 0, 0]; break;
      case 'matrix': t = [n[0] ?? 1, n[1] ?? 0, n[2] ?? 0, n[3] ?? 1, n[4] ?? 0, n[5] ?? 0]; break;
      case 'perspective': case 'translatez': case 'scalez': case 'rotatex': case 'rotatey': default: return null;
    }
    if (t) m = mul(m, t);
  }
  // apply transform-origin
  const T = [1, 0, 0, 1, originX, originY];
  const Ti = [1, 0, 0, 1, -originX, -originY];
  m = mul(mul(T, m), Ti);
  if (m.every((v, i) => v === [1, 0, 0, 1, 0, 0][i])) return null;
  return `matrix(${m.map(v => +v.toFixed(5)).join(' ')})`;
}

function mul(a, b) {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

export function parseRadii(style, w, h) {
  const get = side => {
    const raw = style[`border-${side}-radius`];
    if (!raw) return [0, 0];
    const parts = String(raw).trim().split(/\s+/);
    const rx = parseLength(parts[0], { fontSize: parseFloat(style['font-size']) || 16 });
    const ry = parseLength(parts[1] || parts[0], { fontSize: parseFloat(style['font-size']) || 16 });
    return [rx && !rx.auto ? (rx.pct ? rx.pct * w / 100 : rx.px) : 0, ry && !ry.auto ? (ry.pct ? ry.pct * h / 100 : ry.px) : 0];
  };
  let r = { tl: get('top-left'), tr: get('top-right'), br: get('bottom-right'), bl: get('bottom-left') };
  // CSS clamp: scale all radii if they overlap
  const clamp = (sideSum, dim) => {
    if (sideSum > dim && sideSum > 0) return dim / sideSum;
    return 1;
  };
  const f = Math.min(
    clamp(r.tl[0] + r.tr[0], w), clamp(r.bl[0] + r.br[0], w),
    clamp(r.tl[1] + r.bl[1], h), clamp(r.tr[1] + r.br[1], h),
  );
  for (const k of Object.keys(r)) r[k] = [r[k][0] * f, r[k][1] * f];
  return r;
}

export function roundedRectPath(x, y, w, h, r) {
  const { tl, tr, br, bl } = r;
  if (!tl[0] && !tr[0] && !br[0] && !bl[0]) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
  const maxW = w / 2, maxH = h / 2;
  const c = (p, dim) => Math.min(p, dim);
  const [tlx, tly] = [c(tl[0], maxW), c(tl[1], maxH)];
  const [trx, try_] = [c(tr[0], maxW), c(tr[1], maxH)];
  const [brx, bry] = [c(br[0], maxW), c(br[1], maxH)];
  const [blx, bly] = [c(bl[0], maxW), c(bl[1], maxH)];
  return [
    `M${x + tlx} ${y}`,
    `H${x + w - trx}`,
    trx || try_ ? `A${trx} ${try_} 0 0 1 ${x + w} ${y + try_}` : '',
    `V${y + h - bry}`,
    brx || bry ? `A${brx} ${bry} 0 0 1 ${x + w - brx} ${y + h}` : '',
    `H${x + blx}`,
    blx || bly ? `A${blx} ${bly} 0 0 1 ${x} ${y + h - bly}` : '',
    `V${y + tly}`,
    tlx || tly ? `A${tlx} ${tly} 0 0 1 ${x + tlx} ${y}` : '',
    'Z',
  ].filter(Boolean).join('');
}

export function rectRadiiUniform(r) {
  const eq = (a, b) => Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[1] - b[1]) < 0.01;
  if (eq(r.tl, r.tr) && eq(r.tr, r.br) && eq(r.br, r.bl)) return r.tl;
  return null;
}

export function parseFilter(str, idGen) {
  if (!str || str === 'none') return null;
  const fns = str.match(/[a-z-]+\([^)]*\)/gi) || [];
  if (!fns.length) return null;
  const prims = [];
  for (const fn of fns) {
    const name = fn.slice(0, fn.indexOf('(')).toLowerCase();
    const arg = fn.slice(fn.indexOf('(') + 1, -1).trim();
    const n = parseFloat(arg);
    switch (name) {
      case 'blur': prims.push(`<feGaussianBlur stdDeviation="${Number.isFinite(n) ? n / 2 : 0}"/>`); break;
      case 'brightness': prims.push(`<feComponentTransfer><feFuncR type="linear" slope="${n}"/><feFuncG type="linear" slope="${n}"/><feFuncB type="linear" slope="${n}"/></feComponentTransfer>`); break;
      case 'contrast': prims.push(`<feComponentTransfer><feFuncR type="linear" slope="${n}" intercept="${0.5 - 0.5 * n}"/><feFuncG type="linear" slope="${n}" intercept="${0.5 - 0.5 * n}"/><feFuncB type="linear" slope="${n}" intercept="${0.5 - 0.5 * n}"/></feComponentTransfer>`); break;
      case 'grayscale': prims.push(`<feColorMatrix type="saturate" values="${1 - n}"/>`); break;
      case 'sepia': prims.push(`<feColorMatrix type="matrix" values="${0.393 + 0.607 * (1 - n)} ${0.769 - 0.769 * (1 - n)} ${0.189 - 0.189 * (1 - n)} 0 0 ${0.349 - 0.349 * (1 - n)} ${0.686 + 0.314 * (1 - n)} ${0.168 - 0.168 * (1 - n)} 0 0 ${0.272 - 0.272 * (1 - n)} ${0.534 - 0.534 * (1 - n)} ${0.131 + 0.869 * (1 - n)} 0 0 0 0 0 1 0"/>`); break;
      case 'saturate': prims.push(`<feColorMatrix type="saturate" values="${n}"/>`); break;
      case 'hue-rotate': prims.push(`<feColorMatrix type="hueRotate" values="${parseAngle(arg) || 0}"/>`); break;
      case 'invert': prims.push(`<feComponentTransfer><feFuncR type="table" tableValues="${n} ${1 - n}"/><feFuncG type="table" tableValues="${n} ${1 - n}"/><feFuncB type="table" tableValues="${n} ${1 - n}"/></feComponentTransfer>`); break;
      case 'opacity': prims.push(`<feComponentTransfer><feFuncA type="linear" slope="${n}"/></feComponentTransfer>`); break;
      case 'drop-shadow': {
        const parts = arg.split(/\s+/);
        let px = 0, py = 0, blur = 0, color = 'rgba(0,0,0,0.3)';
        for (const p of parts) {
          if (/^(-?[\d.]+)px$/.test(p)) { if (px === 0 && py === 0) px = parseFloat(p); else py = parseFloat(p); }
          else if (/rgba?\(|#[0-9a-f]/i.test(p)) color = p;
        }
        prims.push(`<feDropShadow dx="${px}" dy="${py}" stdDeviation="${blur || 0}" flood-color="${color}"/>`);
        break;
      }
      default: break;
    }
  }
  if (!prims.length) return null;
  const id = idGen('filter');
  return { id, content: `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB">${prims.join('')}</filter>` };
}

export function opacityOf(style) {
  const o = parseFloat(style['opacity']);
  return Number.isFinite(o) ? Math.max(0, Math.min(1, o)) : 1;
}

export function shadowSpecs(raw) {
  if (!raw || raw === 'none') return [];
  const specs = [];
  // split by commas at top level
  const parts = [];
  let depth = 0, cur = '';
  for (const c of raw) {
    if (c === '(') depth++;
    else if (c === ')') depth--;
    if (c === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; } else cur += c;
  }
  if (cur.trim()) parts.push(cur.trim());
  for (const part of parts) {
    const toks = tokens(part);
    const inset = toks.includes('inset');
    const lengths = toks.filter(t => /^-?[\d.]+(px|pt|em|rem|%)?$/.test(t)).map(t => parseFloat(t));
    if (lengths.length < 2) continue;
    const color = toks.find(t => /^#|rgb|hsl|transparent|currentcolor|^[a-z]+$/i.test(t) && !/inset|px/.test(t)) || 'rgba(0,0,0,0.3)';
    specs.push({ x: lengths[0] || 0, y: lengths[1] || 0, blur: lengths[2] || 0, spread: lengths[3] || 0, color, inset });
  }
  return specs;
}
