import { parseLength, parseNumber } from '../css/values.js';

const TEXT_TRANSFORM = {
  uppercase: s => s.toUpperCase(),
  lowercase: s => s.toLowerCase(),
  capitalize: s => s.replace(/\b(\p{L})/gu, (m, c) => c.toUpperCase()),
  none: s => s,
};

function fontSizeOf(s) { return parseFloat(s['font-size']) || 16; }

function letterSpacingOf(s, ctx) {
  const l = parseLength(s['letter-spacing'], { ...ctx, fontSize: fontSizeOf(s) });
  return l && !l.auto ? l.px : 0;
}

function wordSpacingOf(s, ctx) {
  const l = parseLength(s['word-spacing'], { ...ctx, fontSize: fontSizeOf(s) });
  return l && !l.auto ? l.px : 0;
}

export function lineHeightPx(s, fm, ctx) {
  const fs = fontSizeOf(s);
  const raw = s['line-height'];
  if (!raw || raw === 'normal') {
    const face = fm.resolve(s['font-family'], s['font-weight'], s['font-style']);
    return fm.lineHeight(face, fs);
  }
  const n = parseFloat(raw);
  if (/^-?[\d.]+$/.test(String(raw).trim())) return n * fs;
  if (String(raw).trim().endsWith('%')) return (n / 100) * fs;
  const l = parseLength(raw, { ...ctx, fontSize: fs });
  return l && !l.auto ? l.px : fm.lineHeight(fm.resolve(s['font-family'], s['font-weight'], s['font-style']), fs);
}

export function ascentDescent(s, fm, ctx) {
  const fs = fontSizeOf(s);
  const face = fm.resolve(s['font-family'], s['font-weight'], s['font-style']);
  const asc = fm.ascent(face, fs);
  const desc = fm.descent(face, fs);
  const lh = lineHeightPx(s, fm, ctx);
  const half = (lh - (asc + desc)) / 2;
  return { ascent: asc + half, descent: desc + half, lineHeight: lh, face, fontSize: fs };
}

function styleAt(box) { return box.s || {}; }

function shapeWidth(fm, str, s, ctx) {
  const fs = fontSizeOf(s);
  const ls = letterSpacingOf(s, ctx);
  const runs = fm.shape(str, s['font-family'], s['font-weight'], s['font-style'], fs, ls);
  let w = 0;
  for (const r of runs) w += r.width;
  return { w, runs, fs, ls };
}

/** Flatten inline boxes into a token stream. */
function flatten(box, out, ancestors, ctx) {
  if (box.kind === 'text') {
    out.push({ type: 'text', text: box.text, s: box.s, el: box.el, ancestors });
    return;
  }
  if (box.kind === 'br') { out.push({ type: 'br' }); return; }
  if (box.kind === 'inline' || (box.kind === 'inline-block') || box.kind === 'replaced') {
    const isAtom = box.kind === 'inline-block' || box.kind === 'replaced' || box.kind === 'flex' && box.inlineAtom || box.kind === 'grid' && box.inlineAtom || box.kind === 'table' && box.inlineAtom;
    if (isAtom) {
      out.push({ type: 'atom', box, ancestors });
      return;
    }
    // inline span
    const pad = ctx.paddingOf ? ctx.paddingOf(box) : { left: 0, right: 0 };
    out.push({ type: 'open', box, pad, ancestors });
    const nextAnc = [...ancestors, box];
    for (const c of box.children || []) flatten(c, out, nextAnc, ctx);
    out.push({ type: 'close', box, pad });
    return;
  }
  // Inline-ctx nested inside inline (e.g. flex item) — flatten its children
  for (const c of box.children || []) flatten(c, out, ancestors, ctx);
}

function makeWord(str, s, el, ancestors, fm, ctx) {
  const transformed = (TEXT_TRANSFORM[s['text-transform']] || TEXT_TRANSFORM.none)(str);
  const { w, runs, fs, ls } = shapeWidth(fm, transformed, s, ctx);
  return { str: transformed, style: s, el, ancestors, w, runs, fs, ls };
}

export function layoutInline(box, maxWidth, fm, ctx) {
  const cache = box.__lineCache || (box.__lineCache = new Map());
  const key = Math.round(maxWidth * 100) / 100;
  if (cache.has(key)) return cache.get(key);

  const tokens = [];
  for (const c of box.children || []) flatten(c, tokens, [], ctx);

  // Build word/space/atom stream, handling white-space and text-transform.
  const stream = [];
  let pendingSpace = null;
  let prevWasSpace = true;
  const isPre = st => {
    const ws = st['white-space'] || 'normal';
    return ws === 'pre' || ws === 'pre-wrap' || ws === 'pre-line' || ws === 'break-spaces';
  };
  const shouldWrap = st => {
    const ws = st['white-space'] || 'normal';
    return ws !== 'pre' && ws !== 'nowrap';
  };

  for (const t of tokens) {
    if (t.type === 'open') {
      if (t.pad.left) stream.push({ type: 'spacer', w: t.pad.left, style: t.box.s, el: t.box.el, ancestors: t.ancestors });
      continue;
    }
    if (t.type === 'close') {
      if (t.pad.right) stream.push({ type: 'spacer', w: t.pad.right, style: t.box.s, el: t.box.el, ancestors: t.ancestors });
      continue;
    }
    if (t.type === 'br') { stream.push({ type: 'br' }); prevWasSpace = true; continue; }
    if (t.type === 'atom') { stream.push({ type: 'atom', box: t.box, ancestors: t.ancestors }); prevWasSpace = false; continue; }
    if (t.type !== 'text') continue;
    const s = t.s;
    const wsMode = s['white-space'] || 'normal';
    let text = t.text;
    if (wsMode === 'pre' || wsMode === 'pre-wrap' || wsMode === 'break-spaces') {
      const parts = text.split(/(\n|[ \t]+)/);
      for (const part of parts) {
        if (!part) continue;
        if (part === '\n') { stream.push({ type: 'br' }); prevWasSpace = true; continue; }
        if (/^[ \t]+$/.test(part)) {
          const w = shapeWidth(fm, part.replace(/\t/g, '    '), s, ctx).w + wordSpacingOf(s, ctx) * part.length;
          stream.push({ type: 'space', w, str: part, style: s, el: t.el, ancestors: t.ancestors, preserve: true });
          prevWasSpace = true;
          continue;
        }
        const wd = makeWord(part, s, t.el, t.ancestors, fm, ctx);
        if (wd.str) stream.push({ type: 'word', ...wd });
        prevWasSpace = false;
      }
      continue;
    }
    if (wsMode === 'pre-line') {
      text = text.replace(/\r\n?/g, '\n');
    } else {
      text = text.replace(/\s+/g, ' ');
    }
    // Split into words keeping explicit newline for pre-line
    const lines = text.split('\n');
    for (let li = 0; li < lines.length; li++) {
      if (li > 0) stream.push({ type: 'br' });
      const segs = lines[li].split(' ');
      for (let i = 0; i < segs.length; i++) {
        const part = segs[i];
        if (part === '') { prevWasSpace = true; continue; }
        if (prevWasSpace || i > 0) {
          if (prevWasSpace || i > 0) {
            const spaceW = shapeWidth(fm, ' ', s, ctx).w + wordSpacingOf(s, ctx);
            stream.push({ type: 'space', w: spaceW, str: ' ', style: s, el: t.el, ancestors: t.ancestors });
          }
        }
        const wd = makeWord(part, s, t.el, t.ancestors, fm, ctx);
        if (wd.str) stream.push({ type: 'word', ...wd });
        prevWasSpace = false;
      }
    }
  }
  while (stream.length && stream[0].type === 'space' && !stream[0].preserve) stream.shift();

  const indentRaw = box.s['text-indent'];
  const indentL = parseLength(indentRaw, { ...ctx, fontSize: fontSizeOf(box.s) });
  const indent = indentL && !indentL.auto ? indentL.px : 0;

  const lines = [];
  let cur = { frags: [], w: 0, h: 0, ascent: 0, descent: 0 };
  let lineIndent = indent;
  const availBase = maxWidth;

  const commitLine = (isLast = false) => {
    if (!cur.frags.length && !cur.w) { cur = { frags: [], w: 0, h: 0, ascent: 0, descent: 0 }; return; }
    const line = finalizeLine(cur, box, ctx, fm, availBase, lineIndent, isLast);
    lines.push(line);
    cur = { frags: [], w: 0, h: 0, ascent: 0, descent: 0 };
    lineIndent = 0;
  };

  for (let i = 0; i < stream.length; i++) {
    const tok = stream[i];
    if (tok.type === 'br') { commitLine(false); continue; }
    if (tok.type === 'space') {
      if (!cur.frags.length) continue;
      cur.pendingSpace = tok;
      continue;
    }
    if (tok.type === 'spacer') {
      cur.frags.push(makeFrag(tok, 0, 0, 0));
      cur.w += tok.w;
      continue;
    }
    if (tok.type === 'atom') {
      // Mide el átomo contra el ancho de línea completo; medirlo contra el
      // espacio restante lo encogía hasta cero e impedía que saltara de línea.
      const measured = ctx.measureAtom(tok.box, availBase);
      const spaceW = cur.pendingSpace ? cur.pendingSpace.w : 0;
      const margins = inlineMargins(tok.box.s, ctx, availBase);
      const outerW = margins.left + measured.width + margins.right;
      const outerH = margins.top + measured.height + margins.bottom;
      cur.pendingSpace = null;
      if (cur.frags.length && cur.w + spaceW + outerW > availBase + 0.01 && shouldWrap(tok.box.s)) {
        commitLine(false);
      } else if (spaceW) {
        cur.frags.push(makeFrag({ type: 'space', w: spaceW, str: ' ', style: tok.box.s, el: tok.box.el, ancestors: tok.ancestors }, cur.w, 0, 0));
        cur.w += spaceW;
      }
      const atom = { type: 'atom', box: tok.box, measured, style: tok.box.s, el: tok.box.el, ancestors: tok.ancestors };
      const frag = makeFrag(atom, cur.w + margins.left, margins.top, measured.height);
      frag.atom = true;
      frag.marginTop = margins.top;
      frag.marginBottom = margins.bottom;
      if (tok.box.s['vertical-align']) frag.vAlign = tok.box.s['vertical-align'];
      cur.frags.push(frag);
      cur.w += outerW;
      addMetrics(cur, tok.box.s, fm, ctx, outerH);
      continue;
    }
    // word
    const spaceW = cur.pendingSpace ? cur.pendingSpace.w : 0;
    let word = tok;
    let need = word.w + spaceW;
    const wrapAllowed = shouldWrap(word.style);
    if (cur.frags.length && cur.w + need > availBase - lineIndent + 0.01 && wrapAllowed) {
      commitLine(false);
      need = word.w;
      cur.pendingSpace = null;
    } else if (cur.pendingSpace) {
      const sp = makeFrag({ type: 'space', w: spaceW, str: cur.pendingSpace.str || ' ', style: cur.pendingSpace.style, el: cur.pendingSpace.el, ancestors: cur.pendingSpace.ancestors }, cur.w, 0, 0);
      cur.frags.push(sp);
      cur.w += spaceW;
      cur.pendingSpace = null;
    }
    // overflow-wrap: break-word — split a huge word when the line is empty
    if (wrapAllowed && word.w > availBase - lineIndent && cur.frags.length === 0 && (word.style['overflow-wrap'] === 'break-word' || word.style['word-wrap'] === 'break-word' || word.style['word-break'] === 'break-all')) {
      const pieces = splitWord(fm, word, availBase - lineIndent, ctx);
      for (const piece of pieces) {
        if (!cur.frags.length && piece.w > availBase - lineIndent) {
          // still too wide; place it alone
        } else if (cur.w + piece.w > availBase - lineIndent + 0.01) {
          commitLine(false);
        }
        cur.frags.push(makeFrag({ type: 'word', ...piece }, cur.w, 0, 0));
        cur.w += piece.w;
        addMetrics(cur, piece.style, fm, ctx, 0);
      }
      continue;
    }
    cur.frags.push(makeFrag({ type: 'word', ...word }, cur.w, 0, 0));
    cur.w += word.w;
    addMetrics(cur, word.style, fm, ctx, 0);
  }
  commitLine(true);

  // text-overflow: ellipsis with nowrap and overflow hidden
  if (box.s['text-overflow'] === 'ellipsis' && lines.length) {
    const hidden = /hidden|clip|scroll|auto/.test(`${box.s['overflow-x']} ${box.s['overflow-y']}`);
    if (hidden) {
      for (const line of lines) {
        if (line.w > maxWidth + 0.5) {
          // rebuild truncated fragments
          truncateLine(line, maxWidth, fm, ctx);
        }
      }
    }
  }

  let height = 0, widest = 0;
  for (const line of lines) {
    line.y = height;
    height += line.h;
    widest = Math.max(widest, line.w + line.indent);
  }
  const result = { height, width: widest, lines };
  cache.set(key, result);
  return result;
}


function inlineMargins(style = {}, ctx, width) {
  const size = parseFloat(style['font-size']) || 16;
  const result = {};
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const value = parseLength(style[`margin-${side}`], { ...ctx, fontSize: size });
    result[side] = value && !value.auto ? value.px + (value.pct / 100) * width : 0;
  }
  return result;
}

function addMetrics(cur, style, fm, ctx, extra) {
  const { ascent, descent } = ascentDescent(style, fm, ctx);
  if (extra) {
    cur.ascent = Math.max(cur.ascent, extra);
    cur.descent = Math.max(cur.descent, 0);
  } else {
    cur.ascent = Math.max(cur.ascent, ascent);
    cur.descent = Math.max(cur.descent, descent);
  }
  cur.h = Math.max(cur.h, cur.ascent + cur.descent);
}

function makeFrag(tok, x, y, h) {
  return {
    type: tok.type, x, w: tok.w, str: tok.str, style: tok.style, el: tok.el,
    ancestors: tok.ancestors || [], runs: tok.runs, fs: tok.fs, ls: tok.ls,
    measured: tok.measured,
    y, h, vAlign: tok.style?.['vertical-align'],
  };
}

function finalizeLine(cur, box, ctx, fm, avail, indent, isLast) {
  let h = cur.h || lineHeightPx(box.s, fm, ctx);
  let ascent = cur.ascent || h * 0.8;
  let descent = cur.descent || h - ascent;
  const baseline = ascent;
  const contentW = cur.w;
  const isJustify = (box.s['text-align'] === 'justify') && !isLast;
  let align = box.s['text-align'] || 'start';
  if (align === 'start') align = 'left';
  if (align === 'end') align = 'right';

  // vertical-align adjustments for atoms
  for (const f of cur.frags) {
    if (!f.atom) continue;
    const va = f.vAlign || 'baseline';
    const ah = f.measured?.height || 0;
    if (va === 'baseline') f.y = baseline - ah + (f.marginTop || 0);
    else if (va === 'top' || va === 'text-top') f.y = f.marginTop || 0;
    else if (va === 'bottom' || va === 'text-bottom') f.y = h - ah - (f.marginBottom || 0);
    else if (va === 'middle') f.y = baseline - ah / 2 - (fm.ascent(f.measured?.face, f.measured?.fs || 16) * 0.5);
    else if (va === 'sub') f.y = baseline - ah + (fm.descent(null, f.measured?.fs || 16) * 0.5);
    else if (va === 'super') f.y = baseline - ah - (f.measured?.fs || 16) * 0.35;
    f.baseline = baseline;
  }
  for (const f of cur.frags) if (!f.atom) f.baseline = baseline;

  let startX = 0;
  const extra = Math.max(0, avail - indent - contentW);
  if (align === 'center') startX = extra / 2;
  else if (align === 'right') startX = extra;
  else if (align === 'left') startX = 0;

  if (isJustify && cur.frags.length > 1) {
    const spaces = cur.frags.filter(f => f.type === 'spacer' || (f.str === ' '));
    const gaps = spaces.length;
    if (gaps) {
      const add = extra / gaps;
      let shift = 0;
      for (const f of cur.frags) { f.x += shift; if (f.type === 'spacer' || f.str === ' ') shift += add; }
    }
  }

  const line = { y: 0, h, baseline, frags: cur.frags, w: contentW, indent, startX };
  for (const f of cur.frags) f.x += startX + indent;
  return line;
}

function splitWord(fm, word, avail, ctx) {
  const chars = [...word.str];
  const pieces = [];
  let cur = '';
  let curW = 0;
  for (const ch of chars) {
    const w = shapeWidth(fm, cur + ch, word.style, ctx).w;
    if (curW + 0 && cur && w > avail + 0.01) {
      pieces.push({ ...word, str: cur, w: curW });
      cur = ch;
      curW = 0;
    } else {
      cur += ch;
      curW = w;
    }
  }
  if (cur) pieces.push({ ...word, str: cur, w: curW });
  return pieces;
}

function truncateLine(line, maxWidth, fm, ctx) {
  let total = 0;
  const kept = [];
  for (const f of line.frags) {
    if (f.atom) { kept.push(f); total += f.w; continue; }
    if (total + f.w > maxWidth) break;
    kept.push(f);
    total += f.w;
  }
  const style = kept.length ? kept[kept.length - 1].style : {};
  const ellW = shapeWidth(fm, '…', style, ctx).w;
  // drop trailing frags until ellipsis fits
  while (kept.length && total + ellW > maxWidth) {
    const f = kept[kept.length - 1];
    if (f.atom) break;
    total -= f.w;
    kept.pop();
  }
  const ell = makeFrag({ type: 'word', str: '…', w: ellW, style, el: null, ancestors: [] }, total, 0, 0);
  ell.runs = shapeWidth(fm, '…', style, ctx).runs;
  kept.push(ell);
  line.frags = kept;
  line.w = total + ellW;
}
