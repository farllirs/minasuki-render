import { parseLength, parseNumber } from '../css/values.js';
import { attr, textOf } from '../dom.js';

export function cssLength(style, prop, ctx, base = 0) {
  const l = parseLength(style[prop], { ...ctx, fontSize: parseFloat(style['font-size']) || 16 });
  if (!l || l.auto) return null;
  return l.px + (l.pct / 100) * base;
}

export function measureReplaced(box, availWidth, fm, ctx) {
  const el = box.el;
  const s = box.s;
  const tag = el?.name || box.replacedTag;
  const cw = cssLength(s, 'width', ctx, availWidth);
  const ch = cssLength(s, 'height', ctx, availWidth);
  const ratioRaw = s['aspect-ratio'];
  let ratio = null;
  if (ratioRaw && ratioRaw !== 'auto') {
    const m = String(ratioRaw).match(/^([\d.]+)\s*(?:\/\s*([\d.]+))?$/);
    if (m) ratio = m[2] ? parseFloat(m[1]) / parseFloat(m[2]) : parseFloat(m[1]);
  }

  let iw = 0, ih = 0;
  if (tag === 'img') {
    const src = attr(el, 'src');
    const info = ctx.resolveImage?.(src);
    iw = info?.width || parseNumber(attr(el, 'width'), 0);
    ih = info?.height || parseNumber(attr(el, 'height'), 0);
    box.image = info || null;
    if (ratio) { if (cw != null && ch == null) ih = cw / ratio; else if (ch != null && cw == null) iw = ch * ratio; }
  } else if (tag === 'svg') {
    iw = parseNumber(attr(el, 'width'), 0) || parseViewBox(el)?.w || 300;
    ih = parseNumber(attr(el, 'height'), 0) || parseViewBox(el)?.h || 150;
    box.svgInline = true;
  } else if (tag === 'video' || tag === 'canvas' || tag === 'iframe' || tag === 'object' || tag === 'embed') {
    iw = parseNumber(attr(el, 'width'), 0) || 300;
    ih = parseNumber(attr(el, 'height'), 0) || 150;
    ctx.warn?.({ code: 'replaced-empty', message: `<${tag}> se pinta como caja vacía` });
  } else {
    // form controls
    const fs = parseFloat(s['font-size']) || 16;
    const face = fm?.resolve(s['font-family'], s['font-weight'], s['font-style']);
    const inner = tag === 'textarea'
      ? ''
      : (attr(el, 'value') ?? (tag === 'button' ? textOf(el) : ''));
    const txt = inner || attr(el, 'placeholder') || '';
    const tw = fm ? fm.measure(txt, face, fs) : txt.length * fs * 0.5;
    const padW = sumSides(s, 'padding', 'left', 'right');
    const padH = sumSides(s, 'padding', 'top', 'bottom');
    const bordW = sumSides(s, 'border-width', 'left', 'right');
    const bordH = sumSides(s, 'border-width', 'top', 'bottom');
    const isTextarea = tag === 'textarea';
    const cols = parseNumber(attr(el, 'cols'), isTextarea ? 20 : 0);
    const rows = parseNumber(attr(el, 'rows'), isTextarea ? 2 : 0);
    iw = isTextarea ? Math.max(tw, cols * fs * 0.5) + padW + bordW + 4 : Math.max(tw, fs * 2) + padW + bordW + 4;
    ih = isTextarea ? rows * (fs * 1.2) + padH + bordH : fs * 1.3 + padH + bordH + 2;
    box.controlText = txt;
  }

  let w = cw, h = ch;
  if (w == null && h == null) { w = iw; h = ih; }
  else if (w == null) { w = ratio ? h * ratio : (ih ? h * (iw / ih) : iw); }
  else if (h == null) { h = ratio ? w / ratio : (iw ? w * (ih / iw) : ih); }
  const maxW = cssLength(s, 'max-width', ctx, availWidth);
  const minW = cssLength(s, 'min-width', ctx, availWidth);
  if (maxW != null && w > maxW) w = maxW;
  if (minW != null && w < minW) w = minW;
  if (['img', 'svg', 'video', 'canvas'].includes(tag) && iw && ih) {
    if (ch == null) h = ratio ? w / ratio : w * (ih / iw);
    if (cw == null) w = ratio ? h * ratio : h * (iw / ih);
  }
  return { width: Math.max(0, w || 0), height: Math.max(0, h || 0) };
}

function sumSides(s, kind, a, b) {
  const get = side => {
    const l = parseLength(s[`${kind === 'border-width' ? `border-${side}-width` : `padding-${side}`}`], { fontSize: parseFloat(s['font-size']) || 16 });
    return l && !l.auto ? l.px : 0;
  };
  return get(a) + get(b);
}

function parseViewBox(el) {
  const vb = attr(el, 'viewBox') || attr(el, 'viewbox');
  if (!vb) return null;
  const p = vb.trim().split(/[\s,]+/).map(Number);
  if (p.length !== 4 || !p.every(Number.isFinite)) return null;
  return { w: p[2], h: p[3] };
}
