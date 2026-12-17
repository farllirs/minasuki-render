import { parseLength, parseAngle, splitTopLevel, tokens, parseColor } from '../css/values.js';
import { roundedRectPath, parseRadii, rectRadiiUniform } from './effects.js';

export function element(tag, attrs = {}, children = []) {
  return { tag, attrs, children };
}

export function paintBackground(box, x, y, ctx) {
  const s = box.s;
  if (String(s['background-clip'] || '').split(',')[0].trim() === 'text') return [];
  const w = box.w, h = box.h;
  if (w <= 0 || h <= 0) return [];
  const radii = parseRadii(s, w, h);
  const nodes = [];
  const bg = parseColor(s['background-color']);
  if (bg && bg !== 'rgba(0,0,0,0)') {
    nodes.push(element('path', { d: roundedRectPath(x, y, w, h, radii), fill: bg }));
  }
  const images = splitTopLevel(s['background-image'] || 'none', ',');
  const positions = splitTopLevel(s['background-position'] || '0% 0%', ',');
  const sizes = splitTopLevel(s['background-size'] || 'auto', ',');
  const repeats = splitTopLevel(s['background-repeat'] || 'repeat', ',');
  // First image paints on top; painting order is reverse.
  for (let i = images.length - 1; i >= 0; i--) {
    const img = (images[i] || '').trim();
    if (img === 'none' || !img) continue;
    const clipId = ctx.idGen('bgclip');
    ctx.defs.push(`<clipPath id="${clipId}">${elementToSvg(element('path', { d: roundedRectPath(x, y, w, h, radii) }))}</clipPath>`);
    if (/gradient\(/.test(img)) {
      const def = gradientDef(img, ctx, w, h);
      if (def) {
        const paint = element('rect', { x, y, width: w, height: h, 'clip-path': `url(#${clipId})`, fill: def });
        nodes.push(paint);
      }
    } else {
      const m = /url\(\s*['"]?([^'")]+)['"]?\s*\)/.exec(img);
      if (!m) continue;
      const info = ctx.resolveImage?.(m[1]);
      if (!info?.dataUri) continue;
      const size = parseBgSize(sizes[i] || 'auto', info, w, h);
      const pos = parsePosition(positions[i] || '0% 0%', w, h, size.w, size.h);
      const href = info.dataUri;
      const preserve = size.cover ? 'xMidYMid slice' : size.contain ? 'xMidYMid meet' : 'none';
      if (/repeat/.test(repeats[i] || 'repeat') && !size.cover && !size.contain) {
        const pid = ctx.idGen('bgpat');
        ctx.defs.push(`<pattern id="${pid}" width="${size.w}" height="${size.h}" patternUnits="userSpaceOnUse" x="${pos.x}" y="${pos.y}"><image href="${esc(href)}" x="0" y="0" width="${size.w}" height="${size.h}"/></pattern>`);
        nodes.push(element('rect', { x, y, width: w, height: h, 'clip-path': `url(#${clipId})`, fill: `url(#${pid})` }));
      } else {
        nodes.push(element('image', {
          href, x: pos.x, y: pos.y, width: size.w, height: size.h,
          preserveAspectRatio: preserve, 'clip-path': `url(#${clipId})`,
        }));
      }
    }
  }
  return nodes;
}

function parseBgSize(raw, info, boxW, boxH) {
  const t = tokens(raw);
  if (raw === 'cover') return { w: boxW, h: boxH, cover: true };
  if (raw === 'contain') {
    const r = Math.min(boxW / (info.width || 1), boxH / (info.height || 1));
    return { w: (info.width || boxW) * r, h: (info.height || boxH) * r, contain: true };
  }
  if (!t.length || raw === 'auto') {
    return { w: info.width || boxW, h: info.height || boxH };
  }
  const lw = parseLenPct(t[0], boxW), lh = t[1] ? parseLenPct(t[1], boxH) : null;
  if (raw === 'cover' || raw === 'contain') return { w: boxW, h: boxH };
  let w = lw == null ? (info.width || boxW) : lw;
  let h = lh == null ? (info.height && w ? w * info.height / info.width : boxH) : lh;
  return { w, h };
}

function parseLenPct(str, base) {
  if (!str || str === 'auto') return null;
  if (str.endsWith('%')) return parseFloat(str) * base / 100;
  const l = parseLength(str);
  return l && !l.auto ? l.px : null;
}

function parsePosition(raw, boxW, boxH, imgW, imgH) {
  const t = tokens(raw);
  const fx = keyword(t[0], 'x'), fy = keyword(t[1] ?? t[0], 'y');
  const px = posValue(t[0], boxW - imgW, fx);
  const py = posValue(t[1] ?? t[0], boxH - imgH, fy);
  return { x: px, y: py };
}

function keyword(tok, axis) {
  if (!tok) return 'start';
  if (tok === 'center') return 0.5;
  if (/^\d/.test(tok) || tok.endsWith('%') || tok.endsWith('px')) return 'num';
  if ((axis === 'x' && (tok === 'left')) || (axis === 'y' && tok === 'top')) return 0;
  if ((axis === 'x' && tok === 'right') || (axis === 'y' && tok === 'bottom')) return 1;
  return 'start';
}

function posValue(tok, range, kw) {
  if (tok == null) return 0;
  if (kw !== 'num') return range * (kw === 'start' ? 0.5 : kw);
  if (tok.endsWith('%')) return range * parseFloat(tok) / 100;
  const l = parseLength(tok);
  return l && !l.auto ? l.px : 0;
}

export function gradientDef(raw, ctx, boxW, boxH) {
  const isRepeating = /repeating-/.test(raw);
  const isRadial = /radial-gradient/.test(raw);
  const isConic = /conic-gradient/.test(raw);
  const inner = raw.slice(raw.indexOf('(') + 1, raw.lastIndexOf(')'));
  const parts = splitTopLevel(inner, ',');
  let first = parts[0].trim();
  let angle = null;
  if (!isRadial && !isConic) {
    if (/^-?[\d.]+(deg|rad|turn|grad)$/.test(first)) { angle = parseAngle(first); parts.shift(); }
    else if (/^to\s+/.test(first)) { angle = sideAngle(first); parts.shift(); }
    else if (!hasColor(first)) { angle = 180; }
    if (angle == null) angle = 180;
    const stops = parseStops(parts, ctx);
    if (stops.length < 2) return null;
    const rad = (angle - 90) * Math.PI / 180;
    const dx = Math.cos(rad), dy = Math.sin(rad);
    const x1 = 0.5 - dx / 2, y1 = 0.5 - dy / 2, x2 = 0.5 + dx / 2, y2 = 0.5 + dy / 2;
    let finalStops = stops;
    if (isRepeating) finalStops = repeatStops(stops);
    const id = ctx.idGen('lg');
    const stopSvg = finalStops.map(st => `<stop offset="${+(st.pos / 100).toFixed(4)}" stop-color="${st.color}"/>`).join('');
    ctx.defs.push(`<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stopSvg}</linearGradient>`);
    return `url(#${id})`;
  }
  if (isRadial) {
    if (hasColor(first)) { /* no shape */ } else parts.shift();
    const stops = parseStops(parts, ctx);
    if (stops.length < 2) return null;
    const id = ctx.idGen('rg');
    const stopSvg = (isRepeating ? repeatStops(stops) : stops).map(st => `<stop offset="${+(st.pos / 100).toFixed(4)}" stop-color="${st.color}"/>`).join('');
    ctx.defs.push(`<radialGradient id="${id}" cx="50%" cy="50%" r="70%">${stopSvg}</radialGradient>`);
    return `url(#${id})`;
  }
  // conic gradient: approximate with radial
  if (hasColor(first)) { /* keep */ } else parts.shift();
  const stops = parseStops(parts, ctx);
  if (stops.length < 2) return null;
  const id = ctx.idGen('cg');
  const stopSvg = stops.map(st => `<stop offset="${+(st.pos / 100).toFixed(4)}" stop-color="${st.color}"/>`).join('');
  ctx.defs.push(`<radialGradient id="${id}" cx="50%" cy="50%" r="70%">${stopSvg}</radialGradient>`);
  ctx.warn?.({ code: 'conic-gradient', message: 'conic-gradient aproximado como radial' });
  return `url(#${id})`;
}

function hasColor(str) {
  return /^#|^(rgb|hsl|hwb|lab|lch|color)\(|^(transparent|currentcolor)$/i.test(str) ||
    /^[a-z]+$/i.test(str) && !/^(to|circle|ellipse|closest|farthest|at|from|in)$/i.test(str);
}

function parseStops(parts, ctx) {
  const stops = [];
  for (const p of parts) {
    const toks = tokens(p);
    if (!toks.length) continue;
    let colorTok = toks[0];
    let posToks = toks.slice(1);
    if (!hasColor(colorTok)) {
      colorTok = toks.find(t => hasColor(t));
      posToks = toks.filter(t => t !== colorTok);
    }
    const color = parseColor(colorTok);
    if (!color) continue;
    let pos = null;
    if (posToks.length) {
      const pt = posToks[posToks.length - 1];
      if (pt.endsWith('%')) pos = parseFloat(pt);
      else { const l = parseLength(pt); if (l && !l.auto) pos = (l.px / 100) * 100; }
    }
    stops.push({ color, pos });
  }
  // fill missing positions evenly
  if (stops.length) {
    if (stops[0].pos == null) stops[0].pos = 0;
    for (let i = 1; i < stops.length; i++) {
      if (stops[i].pos == null) {
        let j = i + 1;
        while (j < stops.length && stops[j].pos == null) j++;
        const end = j < stops.length ? stops[j].pos : 100;
        const steps = j - i + 1;
        const start = stops[i - 1].pos;
        for (let k = i; k < j; k++) stops[k].pos = start + (end - start) * (k - i + 1) / steps;
      }
    }
    for (let i = 1; i < stops.length; i++) if (stops[i].pos < stops[i - 1].pos) stops[i].pos = stops[i - 1].pos;
  }
  return stops;
}

function repeatStops(stops) {
  const period = stops[stops.length - 1].pos;
  if (!period || period >= 100) return stops;
  const out = [];
  const times = Math.ceil(100 / period) + 1;
  for (let i = 0; i < times; i++) {
    for (const st of stops) {
      const pos = st.pos + i * period;
      if (pos > 100.001) break;
      out.push({ color: st.color, pos });
    }
  }
  return out;
}

function sideAngle(str) {
  const s = str.replace(/^to\s+/, '').trim();
  if (s === 'top') return 0;
  if (s === 'right') return 90;
  if (s === 'bottom') return 180;
  if (s === 'left') return 270;
  if (s === 'top right' || s === 'right top') return 45;
  if (s === 'bottom right' || s === 'right bottom') return 135;
  if (s === 'bottom left' || s === 'left bottom') return 225;
  if (s === 'top left' || s === 'left top') return 315;
  return 180;
}

export function elementToSvg(el) {
  if (el.raw) return el.raw;
  const attrs = Object.entries(el.attrs || {}).map(([k, v]) => `${k}="${esc(String(v))}"`).join(' ');
  const kids = (el.children || []).map(elementToSvg).join('');
  if (el.tag === 'text') return `<text ${attrs}>${esc(el.text || '')}</text>`;
  if (!kids && ['path', 'rect', 'circle', 'ellipse', 'line', 'image', 'use', 'stop'].includes(el.tag)) return `<${el.tag}${attrs ? ' ' + attrs : ''}/>`;
  return `<${el.tag}${attrs ? ' ' + attrs : ''}>${kids}</${el.tag}>`;
}

export function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
