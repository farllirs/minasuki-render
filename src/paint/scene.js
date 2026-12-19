import { parseLength, parseColor, parseNumber, tokens } from '../css/values.js';
import { paintBackground, element, esc, elementToSvg } from './background.js';
import { paintLines } from './text.js';
import { parseTransform, parseRadii, roundedRectPath, parseFilter, opacityOf, shadowSpecs } from './effects.js';
import { serializeAnimated } from '../dom.js';

export function createPaintContext(ctx = {}) {
  const c = {
    ...ctx,
    defs: [],
    idCounter: 0,
    nodeCounter: 0,
    idGen: null,
    paintBox: null,
  };
  c.idGen = prefix => `${prefix}${++c.idCounter}`;
  c.paintBox = (box, ox, oy, context) => paintBox(box, ox, oy, context || c);
  return c;
}

export function buildScene(root, width, height, ctx) {
  const nodes = paintBox(root, 0, 0, ctx);
  return {
    width, height, nodes,
    defs: ctx.defs,
  };
}

export function sceneToSvg(scene) {
  const defs = scene.defs.length ? `<defs>${scene.defs.join('')}</defs>` : '';
  const body = scene.nodes.map(elementToSvg).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${scene.width}" height="${scene.height}" viewBox="0 0 ${scene.width} ${scene.height}">${defs}${body}</svg>`;
}

function paintBox(box, ox, oy, ctx) {
  if (!box || box.kind === 'text' || box.kind === 'br') return [];
  const s = box.s || {};
  if (s['display'] === 'none') return [];
  if (box.kind === 'contents') {
    const out = [];
    for (const c of orderChildren(box)) out.push(...paintBox(c, ox, oy, ctx));
    return out;
  }
  if (s['visibility'] === 'hidden' || s['visibility'] === 'collapse') return [];
  if ([s['backdrop-filter'], s['-webkit-backdrop-filter']].some(v => v && v !== 'none')) {
    const seen = ctx.__paintWarnings || (ctx.__paintWarnings = new Set());
    if (!seen.has('backdrop-filter')) {
      seen.add('backdrop-filter');
      ctx.warnings?.({ code: 'css-unsupported', message: 'backdrop-filter no está implementado; se pintará el fondo sin desenfoque.' });
    }
  }

  const x = ox + (box.x || 0);
  const y = oy + (box.y || 0);
  const w = box.w || 0;
  const h = box.h || 0;
  if (w <= 0 || h <= 0) {
    // zero-size boxes can still contain overflowing children
    if (!(box.children || []).length) return [];
  }

  const children = [];
  const opacity = opacityOf(s);
  const filter = parseFilter(s['filter'], ctx.idGen);
  if (filter) ctx.defs.push(filter.content);
  const transform = parseTransform(s['transform'], parseOrigin(s['transform-origin'], w, h).x + x, parseOrigin(s['transform-origin'], w, h).y + y);
  const radii = parseRadii(s, w, h);

  // overflow clip: el área de recorte es la caja de padding (incluye padding,
  // excluye borde). Recortar a la caja de contenido dejaba fuera el fondo.
  let clipId = null;
  if (/hidden|clip|scroll|auto/.test(`${s['overflow-x'] || ''} ${s['overflow-y'] || ''}`)) {
    clipId = ctx.idGen('clip');
    const bl = num(s['border-left-width']), bt = num(s['border-top-width']);
    const br = num(s['border-right-width']), bb = num(s['border-bottom-width']);
    const cx = x + bl, cy = y + bt;
    const cw = Math.max(0, w - bl - br);
    const ch = Math.max(0, h - bt - bb);
    ctx.defs.push(`<clipPath id="${clipId}"><rect x="${cx}" y="${cy}" width="${cw}" height="${ch}"/></clipPath>`);
  }
  const cssClip = parseClipPath(s['clip-path'], x, y, w, h, ctx);
  if (cssClip) clipId = cssClip;

  // outer shadows behind, inset shadows above background/border
  const shadowList = shadowSpecs(s['box-shadow']);
  for (const sh of shadowList) if (!sh.inset) children.push(...shadowNodes(sh, x, y, w, h, radii, ctx));

  // background
  for (const n of paintBackground(box, x, y, ctx)) children.push(n);

  // border
  children.push(...borderNodes(box, x, y, w, h, radii, ctx));

  // inset shadows over background and border
  for (const sh of shadowList) if (sh.inset) children.push(...shadowNodes(sh, x, y, w, h, radii, ctx));

  // content
  const bl = num(s['border-left-width']), bt = num(s['border-top-width']);
  const pl = num(s['padding-left']), pt = num(s['padding-top']);
  const cx = x + bl + pl;
  const cy = y + bt + pt;

  if (box.kind === 'replaced') {
    children.push(...paintReplaced(box, x + bl + pl, y + bt + pt, w - bl - num(s['border-right-width']) - pl - num(s['padding-right']), h - bt - num(s['border-bottom-width']) - pt - num(s['padding-bottom']), ctx));
  } else if (box.kind === 'grid' || box.kind === 'table') {
    for (const c of orderChildren(box)) children.push(...paintBox(c, x, y, ctx));
  } else if (box.kind === 'inline-ctx' || box.lines || s['display'] === 'inline') {
    if (box.lines) children.push(...paintLines(box, cx, cy, ctx));
  } else {
    for (const c of orderChildren(box)) children.push(...paintBox(c, x, y, ctx));
  }

  // outline
  children.push(...outlineNodes(box, x, y, w, h, radii, ctx));

  // id for animations
  const id = ctx.nextNodeId ? ctx.nextNodeId(box) : `n${++ctx.nodeCounter}`;
  box.__paintId = id;
  const attrs = { id };
  if (opacity < 1) attrs.opacity = +opacity.toFixed(4);
  if (transform) attrs.transform = transform;
  if (clipId) attrs['clip-path'] = `url(#${clipId})`;
  if (filter) attrs.filter = `url(#${filter.id})`;
  if (s['mix-blend-mode'] && s['mix-blend-mode'] !== 'normal') attrs.style = `mix-blend-mode:${s['mix-blend-mode']}`;
  return [element('g', attrs, children)];
}

function orderChildren(box) {
  const kids = (box.children || []).filter(c => c.kind !== 'text' && c.kind !== 'br');
  const normal = [], neg = [], pos = [];
  for (const c of kids) {
    const z = c.s?.['z-index'];
    const zn = parseInt(z, 10);
    if (Number.isFinite(zn) && zn < 0) neg.push([zn, c]);
    else if (Number.isFinite(zn) && zn > 0) pos.push([zn, c]);
    else normal.push(c);
  }
  neg.sort((a, b) => a[0] - b[0]);
  pos.sort((a, b) => a[0] - b[0]);
  return [...neg.map(x => x[1]), ...normal, ...pos.map(x => x[1])];
}

function paintReplaced(box, x, y, w, h, ctx) {
  const tag = box.el?.name || box.replacedTag;
  const s = box.s;
  if (tag === 'img') {
    const info = box.image;
    if (!info?.dataUri) return [];
    const fit = s['object-fit'] || 'fill';
    const par = fit === 'contain' ? 'xMidYMid meet'
      : fit === 'cover' ? 'xMidYMid slice'
        : fit === 'none' ? 'none'
          : fit === 'scale-down' ? 'xMidYMid meet'
            : 'none';
    return [element('image', { href: info.dataUri, x, y, width: Math.max(0, w), height: Math.max(0, h), preserveAspectRatio: fit === 'fill' ? 'none' : par })];
  }
  if (tag === 'svg') {
    let inner = '';
    try { inner = (box.el.children || []).map(c => serializeAnimated(c)).join(''); } catch { inner = ''; }
    const vb = box.el.attribs?.viewBox || box.el.attribs?.viewbox || `0 0 ${infoSize(box).w} ${infoSize(box).h}`;
    return [{ raw: `<svg x="${x}" y="${y}" width="${Math.max(0, w)}" height="${Math.max(0, h)}" viewBox="${esc(vb)}" preserveAspectRatio="xMidYMid meet">${inner}</svg>` }];
  }
  if (/^(input|button|textarea|select)$/.test(tag)) {
    const txt = box.controlText || '';
    if (!txt) return [];
    const fs = parseFloat(s['font-size']) || 16;
    const color = parseColor(s['color']) || 'rgba(0,0,0,1)';
    const face = ctx.fm.resolve(s['font-family'], s['font-weight'], s['font-style']);
    const path = ctx.fm.pathFor(txt, face, fs);
    const tx = x + 2;
    const ty = y + (h - fs) / 2 + fs * 0.8;
    return [element('path', { d: path, transform: `translate(${tx} ${ty})`, fill: color })];
  }
  return [];
}

function infoSize(box) { return { w: box.w || 300, h: box.h || 150 }; }

function parseOrigin(raw, w, h) {
  const t = tokens(raw || '50% 50%');
  const v = (tok, dim) => {
    if (!tok) return dim / 2;
    if (tok === 'center') return dim / 2;
    if (tok === 'left' || tok === 'top') return 0;
    if (tok === 'right' || tok === 'bottom') return dim;
    if (tok.endsWith('%')) return parseFloat(tok) * dim / 100;
    const n = parseFloat(tok);
    return Number.isFinite(n) ? n : dim / 2;
  };
  return { x: v(t[0], w), y: v(t[1] ?? '50%', h) };
}

function num(v) { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; }

function borderNodes(box, x, y, w, h, radii, ctx) {
  const s = box.s;
  const sides = ['top', 'right', 'bottom', 'left'];
  const widths = sides.map(side => {
    if ((s[`border-${side}-style`] || 'none') === 'none') return 0;
    return num(s[`border-${side}-width`]);
  });
  if (!widths.some(v => v > 0)) return [];
  const styles = sides.map(side => s[`border-${side}-style`] || 'none');
  const colors = sides.map(side => parseColor(s[`border-${side}-color`]) || parseColor(s['color']));
  const uniform = widths.every(v => Math.abs(v - widths[0]) < 0.01) && styles.every(v => v === styles[0]) && colors.every(c => c === colors[0]) && /solid|double|dashed|dotted/.test(styles[0]);
  if (uniform && widths[0] > 0) {
    const bw = widths[0];
    if (styles[0] === 'dashed' || styles[0] === 'dotted') {
      const inset = bw / 2;
      const r = shrinkRadii(radii, inset);
      const dash = styles[0] === 'dotted' ? `0 ${bw * 1.6}` : `${bw * 3} ${bw * 2}`;
      return [element('path', { d: roundedRectPath(x + inset, y + inset, Math.max(0, w - bw), Math.max(0, h - bw), r), fill: 'none', stroke: colors[0], 'stroke-width': bw, 'stroke-dasharray': dash })];
    }
    if (styles[0] === 'double') {
      const outer = Math.max(1, bw / 3);
      const ring = (inset, width) => {
        const r1 = shrinkRadii(radii, inset);
        const r2 = shrinkRadii(radii, inset + width);
        const p1 = roundedRectPath(x + inset, y + inset, Math.max(0, w - inset * 2), Math.max(0, h - inset * 2), r1);
        const p2 = roundedRectPath(x + inset + width, y + inset + width, Math.max(0, w - (inset + width) * 2), Math.max(0, h - (inset + width) * 2), r2);
        return p1 + p2;
      };
      return [element('path', { d: ring(0, outer) + ring(bw - outer, outer), 'fill-rule': 'evenodd', fill: colors[0] })];
    }
    const outer = roundedRectPath(x, y, w, h, radii);
    const inner = roundedRectPath(x + bw, y + bw, Math.max(0, w - bw * 2), Math.max(0, h - bw * 2), shrinkRadii(radii, bw));
    return [element('path', { d: outer + inner, 'fill-rule': 'evenodd', fill: colors[0] })];
  }
  // per-side trapezoids
  const out = [];
  const t = widths[0], r = widths[1], b = widths[2], l = widths[3];
  if (t > 0) out.push(element('path', { d: `M${x} ${y}H${x + w}L${x + w - r} ${y + t}H${x + l}Z`, fill: colors[0] }));
  if (r > 0) out.push(element('path', { d: `M${x + w} ${y}V${y + h}L${x + w - r} ${y + h - b}V${y + t}Z`, fill: colors[1] }));
  if (b > 0) out.push(element('path', { d: `M${x + w} ${y + h}H${x}L${x + l} ${y + h - b}H${x + w - r}Z`, fill: colors[2] }));
  if (l > 0) out.push(element('path', { d: `M${x} ${y + h}V${y}L${x + l} ${y + t}V${y + h - b}Z`, fill: colors[3] }));
  return out;
}

function shrinkRadii(r, d) {
  return {
    tl: [Math.max(0, r.tl[0] - d), Math.max(0, r.tl[1] - d)],
    tr: [Math.max(0, r.tr[0] - d), Math.max(0, r.tr[1] - d)],
    br: [Math.max(0, r.br[0] - d), Math.max(0, r.br[1] - d)],
    bl: [Math.max(0, r.bl[0] - d), Math.max(0, r.bl[1] - d)],
  };
}

function outlineNodes(box, x, y, w, h, radii, ctx) {
  const s = box.s;
  if (!s['outline-style'] || s['outline-style'] === 'none') return [];
  const bw = s['outline-width'] === 'thin' ? 1 : s['outline-width'] === 'thick' ? 5 : num(s['outline-width']) || 3;
  const off = num(s['outline-offset']);
  const color = parseColor(s['outline-color']) || parseColor(s['color']);
  return [element('path', {
    d: roundedRectPath(x - off - bw, y - off - bw, w + (off + bw) * 2, h + (off + bw) * 2, expandRadii(radii, off + bw)),
    fill: 'none', stroke: color, 'stroke-width': bw,
  })];
}

function expandRadii(r, d) {
  return { tl: [r.tl[0] + d, r.tl[1] + d], tr: [r.tr[0] + d, r.tr[1] + d], br: [r.br[0] + d, r.br[1] + d], bl: [r.bl[0] + d, r.bl[1] + d] };
}

function shadowFilter(filt, bx, by, bw, bh, sigma) {
  const margin = Math.ceil(sigma * 3) + 2;
  return `<filter id="${filt}" x="${+(bx - margin).toFixed(2)}" y="${+(by - margin).toFixed(2)}" width="${+(bw + margin * 2).toFixed(2)}" height="${+(bh + margin * 2).toFixed(2)}" filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="${sigma}"/></filter>`;
}

function shadowNodes(sh, x, y, w, h, radii, ctx) {
  const { x: dx, y: dy, blur, spread, color, inset } = sh;
  const sigma = Math.max(0, blur / 2);
  if (inset) {
    const id = ctx.idGen('inset');
    ctx.defs.push(`<clipPath id="${id}">${elementToSvg(element('path', { d: roundedRectPath(x, y, w, h, radii) }))}</clipPath>`);
    const inner = roundedRectPath(x + dx + spread, y + dy + spread, Math.max(0, w - spread * 2), Math.max(0, h - spread * 2), shrinkRadii(radii, spread));
    const outer = roundedRectPath(x - 2, y - 2, w + 4, h + 4, { tl: [0, 0], tr: [0, 0], br: [0, 0], bl: [0, 0] });
    if (sigma <= 0) {
      return [element('g', { 'clip-path': `url(#${id})` }, [element('path', { d: inner + outer, 'fill-rule': 'evenodd', fill: color })])];
    }
    const filt = ctx.idGen('blur');
    ctx.defs.push(shadowFilter(filt, x - 2, y - 2, w + 4, h + 4, sigma));
    return [element('g', { filter: `url(#${filt})`, 'clip-path': `url(#${id})` }, [element('path', { d: inner + outer, 'fill-rule': 'evenodd', fill: color })])];
  }
  const sx = x + dx - spread;
  const sy = y + dy - spread;
  const sw = w + spread * 2;
  const shh = h + spread * 2;
  const outer = roundedRectPath(sx, sy, sw, shh, radii);
  const hole = roundedRectPath(x, y, w, h, radii);
  if (sigma <= 0) {
    return [element('path', { d: outer + hole, 'fill-rule': 'evenodd', fill: color })];
  }
  const filt = ctx.idGen('blur');
  ctx.defs.push(shadowFilter(filt, sx, sy, sw, shh, sigma));
  return [element('path', { d: outer + hole, 'fill-rule': 'evenodd', fill: color, filter: `url(#${filt})` })];
}

function parseClipPath(raw, x, y, w, h, ctx) {
  if (!raw || raw === 'none') return null;
  const m = /^([a-z-]+)\(([^)]*)\)$/i.exec(raw.trim());
  if (!m) return null;
  const kind = m[1].toLowerCase();
  const args = m[2].trim();
  const id = ctx.idGen('cssclip');
  let inner = '';
  const pct = (v, base) => v.endsWith('%') ? parseFloat(v) * base / 100 : parseFloat(v) || 0;
  if (kind === 'inset') {
    const t = tokens(args);
    let top = pct(t[0] || '0', h), right = pct(t[1] || t[0] || '0', w), bottom = pct(t[2] || t[0] || '0', h), left = pct(t[3] || t[1] || t[0] || '0', w);
    inner = elementToSvg(element('rect', { x: x + left, y: y + top, width: Math.max(0, w - left - right), height: Math.max(0, h - top - bottom) }));
  } else if (kind === 'circle') {
    const parts = args.split(/\s+at\s+/);
    const r = pct(parts[0] || '50%', Math.min(w, h));
    const c = tokens(parts[1] || '50% 50%');
    const cxp = x + pct(c[0] || '50%', w), cyp = y + pct(c[1] || '50%', h);
    inner = elementToSvg(element('circle', { cx: cxp, cy: cyp, r }));
  } else if (kind === 'ellipse') {
    const parts = args.split(/\s+at\s+/);
    const rr = tokens(parts[0] || '50% 50%');
    const c = tokens(parts[1] || '50% 50%');
    inner = elementToSvg(element('ellipse', { cx: x + pct(c[0] || '50%', w), cy: y + pct(c[1] || '50%', h), rx: pct(rr[0] || '50%', w), ry: pct(rr[1] || '50%', h) }));
  } else if (kind === 'polygon') {
    const pts = args.split(',').map(p => {
      const t = tokens(p.trim());
      return `${x + pct(t[0] || '0', w)},${y + pct(t[1] || '0', h)}`;
    }).join(' ');
    inner = elementToSvg(element('polygon', { points: pts }));
  } else if (kind === 'path') {
    inner = `<path d="${esc(args.replace(/^['"]|['"]$/g, ''))}" transform="translate(${x} ${y})"/>`;
  } else return null;
  ctx.defs.push(`<clipPath id="${id}">${inner}</clipPath>`);
  return id;
}
