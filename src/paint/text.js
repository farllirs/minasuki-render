import { element, gradientDef } from './background.js';
import { shadowSpecs, parseFilter } from './effects.js';
import { parseColor, parseLength, splitTopLevel } from '../css/values.js';

export function paintLines(box, contentX, contentY, ctx) {
  const nodes = [];
  const lines = box.lines || [];
  const fm = ctx.fm;
  const style = box.s;

  for (const line of lines) {
    const lineY = contentY + line.y;
    const baselineY = lineY + line.baseline;
    // inline span backgrounds/borders (one rect per fragment)
    for (const frag of line.frags) {
      if (!frag.ancestors || !frag.ancestors.length) continue;
      for (const anc of frag.ancestors) {
        const st = anc.s || {};
        const clipText = String(st['background-clip'] || '').split(',')[0].trim() === 'text';
        const bg = clipText ? null : parseColor(st['background-color']);
        const hasBg = bg && bg !== 'rgba(0,0,0,0)';
        const bw = parseFloat(st['border-top-width']) || 0;
        if (!hasBg && !bw) continue;
        const bx = contentX + frag.x;
        const by = lineY;
        const bh = line.h;
        if (hasBg) nodes.push(element('rect', { x: bx, y: by, width: frag.w, height: bh, fill: bg }));
        if (bw) nodes.push(element('rect', { x: bx, y: by, width: frag.w, height: bh, fill: 'none', stroke: st['border-top-color'] || st['color'], 'stroke-width': bw }));
      }
    }
    for (const frag of line.frags) {
      if (frag.atom) {
        const ab = frag.measured?.box;
        if (ctx.paintBox && ab) {
          if (!ab.w) ab.w = frag.measured.width || 0;
          if (!ab.h) ab.h = frag.measured.height || 0;
          nodes.push(...ctx.paintBox(ab, contentX + frag.x, lineY + frag.y, ctx));
        }
        continue;
      }
      if (frag.type === 'spacer' || !frag.str) continue;
      nodes.push(...paintFrag(frag, contentX, baselineY, fm, ctx, style));
    }
  }
  return nodes;
}

function paintFrag(frag, contentX, baselineY, fm, ctx, blockStyle) {
  const s = frag.style || blockStyle;
  const color = parseColor(s['color']) || 'rgba(0,0,0,1)';
  const clipText = String(s['background-clip'] || '').split(',')[0].trim() === 'text';
  const bgImage = splitTopLevel(s['background-image'] || '', ',')[0] || '';
  const textGradient = clipText && /gradient\(/i.test(bgImage)
    ? gradientDef(bgImage, ctx, frag.w || 1, frag.fs || 16)
    : null;
  if (clipText && bgImage !== 'none' && !textGradient) {
    warnOnce(ctx, 'background-clip:text', { code: 'css-unsupported', message: 'background-clip:text solo pinta gradientes CSS compatibles o background-color.' });
  }
  const textFill = clipText
    ? (textGradient ? textGradient : (parseColor(s['background-color']) || 'rgba(0,0,0,0)'))
    : color;
  const nodes = [];
  const x0 = contentX + frag.x;
  const fs = frag.fs || parseFloat(s['font-size']) || 16;
  const face = frag.runs?.[0]?.face || fm.resolve(s['font-family'], s['font-weight'], s['font-style']);
  if (!frag.runs) return nodes;

  const synthBold = /^(bold|[6-9]00)$/.test(String(s['font-weight'] || '400').trim()) && !(face && face.weight >= 600);
  const synthItalic = /italic|oblique/.test(s['font-style'] || '') && face && face.style !== 'italic';

  const shadows = shadowSpecs(s['text-shadow']);
  if (shadows.length) {
    for (const sh of shadows) {
      const filt = ctx.idGen('tshadow');
      ctx.defs.push(`<filter id="${filt}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${Math.max(0, sh.blur / 2)}"/></filter>`);
      nodes.push(buildTextRuns(frag, x0 + sh.x, baselineY + sh.y, face, fs, sh.color, false, false, synthItalic, `url(#${filt})`, ctx));
    }
  }

  nodes.push(buildTextRuns(frag, x0, baselineY, face, fs, textFill, synthBold, false, synthItalic, null, ctx));

  // text decoration
  const deco = s['text-decoration-line'];
  if (deco && deco !== 'none') {
    const decoColor = parseColor(s['text-decoration-color']) || color;
    const thickness = Math.max(1, fs / 14);
    const w = frag.w;
    if (/underline/.test(deco)) nodes.push(element('rect', { x: x0, y: baselineY + fs * 0.12, width: w, height: thickness, fill: decoColor }));
    if (/line-through/.test(deco)) nodes.push(element('rect', { x: x0, y: baselineY - fs * 0.3, width: w, height: thickness, fill: decoColor }));
    if (/overline/.test(deco)) nodes.push(element('rect', { x: x0, y: baselineY - fs * 0.78, width: w, height: thickness, fill: decoColor }));
  }
  // -webkit-text-stroke
  const strokeRaw = s['-webkit-text-stroke-width'];
  if (strokeRaw) {
    const sw = parseFloat(strokeRaw);
    if (sw > 0) {
      const strokeColor = parseColor(s['-webkit-text-stroke-color']) || color;
      nodes.push(buildTextRuns(frag, x0, baselineY, face, fs, 'none', false, true, synthItalic, null, ctx, { color: strokeColor, width: sw }));
    }
  }
  return nodes;
}

function buildTextRuns(frag, x, baselineY, face, fs, fill, synthBold, strokeOnly, synthItalic, filter, ctx, stroke) {
  const children = [];
  let cx = 0;
  const ls = frag.ls || 0;
  if (ls && frag.str.length > 1) {
    for (const ch of frag.str) {
      const path = ctx.fm.pathFor(ch, face, fs);
      if (path) {
        const attrs = { d: path, transform: `translate(${+(x + cx).toFixed(2)} ${+baselineY.toFixed(2)})` };
        if (fill !== 'none') attrs.fill = fill;
        else attrs.fill = 'none';
        if (stroke) { attrs.stroke = stroke.color; attrs['stroke-width'] = stroke.width; }
        else if (synthBold) { attrs.stroke = fill; attrs['stroke-width'] = Math.max(0.4, fs * 0.028); }
        children.push(element('path', attrs));
      }
      cx += ctx.fm.measure(ch, face, fs) + ls;
    }
  } else {
    const path = ctx.fm.pathFor(frag.str, face, fs);
    if (path) {
      const attrs = { d: path, transform: `translate(${+x.toFixed(2)} ${+baselineY.toFixed(2)})` };
      attrs.fill = fill;
      if (stroke) { attrs.fill = 'none'; attrs.stroke = stroke.color; attrs['stroke-width'] = stroke.width; }
      else if (synthBold) { attrs.stroke = fill; attrs['stroke-width'] = Math.max(0.4, fs * 0.028); }
      children.push(element('path', attrs));
    }
  }
  const gAttrs = {};
  if (synthItalic) gAttrs.transform = 'skewX(-10)';
  if (filter) gAttrs.filter = filter;
  if (timerAttr(ctx)) gAttrs['data-anim'] = '';
  return element('g', gAttrs, children);
}

function warnOnce(ctx, key, warning) {
  const seen = ctx.__paintWarnings || (ctx.__paintWarnings = new Set());
  if (seen.has(key)) return;
  seen.add(key);
  ctx.warnings?.(warning);
}

function timerAttr() { return false; }
