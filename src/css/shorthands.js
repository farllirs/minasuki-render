import { splitTopLevel, tokens, parseColor } from './values.js';

const SIDES = ['top', 'right', 'bottom', 'left'];

function four(value) {
  const t = tokens(value);
  if (t.length === 1) return [t[0], t[0], t[0], t[0]];
  if (t.length === 2) return [t[0], t[1], t[0], t[1]];
  if (t.length === 3) return [t[0], t[1], t[2], t[1]];
  return [t[0] || '0', t[1] || '0', t[2] || '0', t[3] || '0'];
}

function isColorToken(t) {
  return /^#|^(rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\(|^(transparent|currentcolor|black|white|red|blue|green|yellow|orange|purple|gray|grey|silver|maroon|navy|teal|olive|lime|aqua|fuchsia|pink|brown|gold|cyan|magenta|violet|indigo|beige|ivory|khaki|coral|salmon|crimson|orchid|plum|tan|tomato|wheat|azure|lavender|mint|navajowhite|peru|sienna|skyblue|steelblue|turquoise|chocolate|firebrick|forestgreen|darkred|darkblue|darkgreen|darkgray|darkgrey|lightgray|lightgrey|lightblue|lightgreen|lightyellow|rebeccapurple)$/i.test(t);
}

const shorthandCache = new Map();
const SHORTHAND_CACHE_LIMIT = 4000;

export function expandShorthand(prop, value) {
  const p = prop.toLowerCase();
  const v = String(value).trim();
  const ckey = `${p}\u0000${v}`;
  if (shorthandCache.has(ckey)) {
    const hit = shorthandCache.get(ckey);
    shorthandCache.delete(ckey);
    shorthandCache.set(ckey, hit);
    return hit;
  }
  const res = expandShorthandUncached(p, v);
  if (shorthandCache.size >= SHORTHAND_CACHE_LIMIT) shorthandCache.delete(shorthandCache.keys().next().value);
  shorthandCache.set(ckey, res);
  return res;
}

function expandShorthandUncached(p, v) {
  switch (p) {
    case 'margin':
    case 'padding':
    case 'inset': {
      const [a, b, c, d] = four(v);
      if (p === 'inset') return [['top', a], ['right', b], ['bottom', c], ['left', d]];
      return [[`${p}-top`, a], [`${p}-right`, b], [`${p}-bottom`, c], [`${p}-left`, d]];
    }
    case 'border': {
      const parsed = parseBorder(v);
      return SIDES.flatMap(side => [
        [`border-${side}-width`, parsed.width],
        [`border-${side}-style`, parsed.style],
        [`border-${side}-color`, parsed.color],
      ]);
    }
    case 'border-top': case 'border-right': case 'border-bottom': case 'border-left': {
      const side = p.slice(7);
      const parsed = parseBorder(v);
      return [[`border-${side}-width`, parsed.width], [`border-${side}-style`, parsed.style], [`border-${side}-color`, parsed.color]];
    }
    case 'border-width': { const [a, b, c, d] = four(v); return SIDES.map((s, i) => [`border-${s}-width`, [a, b, c, d][i]]); }
    case 'border-style': { const [a, b, c, d] = four(v); return SIDES.map((s, i) => [`border-${s}-style`, [a, b, c, d][i]]); }
    case 'border-color': { const [a, b, c, d] = four(v); return SIDES.map((s, i) => [`border-${s}-color`, [a, b, c, d][i]]); }
    case 'border-radius': {
      const parts = splitTopLevel(v, '/');
      const h = tokens(parts[0] || '0');
      const w = tokens(parts[1] || parts[0] || '0');
      const pick = (arr, i) => arr.length === 1 ? arr[0] : arr.length === 2 ? arr[i % 2] : arr.length === 3 ? ([arr[0], arr[1], arr[2], arr[1]])[i] : arr[i];
      return [
        ['border-top-left-radius', `${pick(h, 0)} ${pick(w, 0)}`],
        ['border-top-right-radius', `${pick(h, 1)} ${pick(w, 1)}`],
        ['border-bottom-right-radius', `${pick(h, 2)} ${pick(w, 2)}`],
        ['border-bottom-left-radius', `${pick(h, 3)} ${pick(w, 3)}`],
      ];
    }
    case 'gap': { const t = tokens(v); return [['row-gap', t[0] || '0'], ['column-gap', t[1] || t[0] || '0']]; }
    case 'flex': {
      const t = tokens(v);
      if (t[0] === 'none') return [['flex-grow', '0'], ['flex-shrink', '0'], ['flex-basis', 'auto']];
      if (t[0] === 'auto') return [['flex-grow', '1'], ['flex-shrink', '1'], ['flex-basis', 'auto']];
      if (t.length === 1) return [['flex-grow', t[0]], ['flex-shrink', '1'], ['flex-basis', '0%']];
      if (t.length === 2 && /^\d/.test(t[1])) return [['flex-grow', t[0]], ['flex-shrink', t[1]], ['flex-basis', '0%']];
      return [['flex-grow', t[0] ?? '1'], ['flex-shrink', t[1] ?? '1'], ['flex-basis', t[2] ?? '0%']];
    }
    case 'flex-flow': { const t = tokens(v); const dir = t.find(x => /row|column/.test(x)) || 'row'; const wrap = t.find(x => /wrap/.test(x)) || 'nowrap'; return [['flex-direction', dir], ['flex-wrap', wrap]]; }
    case 'overflow': { const t = tokens(v); return [['overflow-x', t[0] || 'visible'], ['overflow-y', t[1] || t[0] || 'visible']]; }
    case 'place-items': { const t = tokens(v); return [['align-items', t[0] || 'normal'], ['justify-items', t[1] || t[0] || 'normal']]; }
    case 'place-content': { const t = tokens(v); return [['align-content', t[0] || 'normal'], ['justify-content', t[1] || t[0] || 'normal']]; }
    case 'list-style': {
      const t = tokens(v);
      const type = t.find(x => /^(disc|circle|square|decimal|none|lower|upper|roman|alpha|square)/.test(x) || /^[a-z-]+$/.test(x) && !/inside|outside/.test(x));
      const pos = t.find(x => x === 'inside' || x === 'outside');
      return [['list-style-type', type || 'disc'], ['list-style-position', pos || 'outside']];
    }
    case 'text-decoration': {
      const t = tokens(v);
      const line = t.filter(x => /underline|overline|line-through|none/.test(x)).join(' ') || 'none';
      const style = t.find(x => /solid|double|dotted|dashed|wavy/.test(x)) || 'solid';
      const color = t.find(isColorToken) || 'currentcolor';
      return [['text-decoration-line', line], ['text-decoration-style', style], ['text-decoration-color', color]];
    }
    case 'outline': {
      const t = tokens(v);
      const style = t.find(x => /solid|dashed|dotted|double|none/.test(x)) || 'none';
      const width = t.find(x => /^[\d.]|thin|medium|thick/.test(x)) || 'medium';
      const color = t.find(isColorToken) || 'currentcolor';
      return [['outline-style', style], ['outline-width', width], ['outline-color', color]];
    }
    case 'font': {
      const t = tokens(v);
      const idx = t.findIndex(x => /^[\d.]+(px|pt|em|rem|%|vw|vh|in|cm|mm|pc)$|^(xx-small|x-small|small|medium|large|x-large|xx-large|smaller|larger)$/.test(x));
      if (idx < 0) return [];
      let size = t[idx];
      let lineHeight = 'normal';
      const sl = size.match(/^([^/]+)\/(.+)$/);
      if (sl) { size = sl[1]; lineHeight = sl[2]; }
      else if (t[idx + 1] && t[idx + 1].startsWith('/')) lineHeight = t[idx + 1].slice(1);
      const family = t.slice(idx + 1 + (t[idx + 1] && t[idx + 1].startsWith('/') ? 1 : 0)).join(' ');
      const weight = t.slice(0, idx).find(x => /^(normal|bold|bolder|lighter|100|200|300|400|500|600|700|800|900)$/.test(x)) || 'normal';
      const style = t.slice(0, idx).find(x => /^(italic|oblique)$/.test(x)) || 'normal';
      return [['font-style', style], ['font-weight', weight], ['font-size', size], ['line-height', lineHeight], ['font-family', family || 'sans-serif']];
    }
    case 'background': {
      const layers = splitTopLevel(v, ',');
      let color = 'transparent';
      const images = [], positions = [], sizes = [], repeats = [], clips = [], origins = [];
      for (const layer of layers) {
        const t = tokens(layer);
        const img = t.find(x => /^(url|linear-gradient|radial-gradient|repeating-linear-gradient|repeating-radial-gradient|conic-gradient|none)\(/.test(x) || x === 'none') || 'none';
        const c = t.find(isColorToken) || null;
        if (c && color === 'transparent') color = c;
        const pos = t.find(x => /^(center|left|right|top|bottom)$/.test(x)) || '0% 0%';
        const rep = t.find(x => /repeat|no-repeat|space|round/.test(x)) || 'repeat';
        const box = t.find(x => /^border-box$/.test(x)) || 'padding-box';
        const box2 = t.filter(x => /box/.test(x));
        const slash = layer.match(/\/([^/\s]+(?:\s+[^/\s,]+)?)/);
        images.push(img);
        positions.push(pos);
        sizes.push(slash ? slash[1].replace(/[^a-z0-9.%\s]/gi, '').trim() : 'auto');
        repeats.push(rep);
        clips.push(box2[1] || 'border-box');
        origins.push(box2[0] || box);
      }
      return [
        ['background-color', color],
        ['background-image', images.join(', ')],
        ['background-position', positions.join(', ')],
        ['background-size', sizes.join(', ')],
        ['background-repeat', repeats.join(', ')],
        ['background-clip', clips.join(', ')],
        ['background-origin', origins.join(', ')],
      ];
    }
    case 'grid-area': {
      const t = tokens(v);
      const rs = t[0] || 'auto', cs = t[1] ?? rs, re = t[2] ?? rs, ce = t[3] ?? cs;
      return [['grid-row-start', rs], ['grid-column-start', cs], ['grid-row-end', re], ['grid-column-end', ce]];
    }
    case 'grid-column': { const t = tokens(v); const start = t[0] === 'span' && /^\d+$/.test(t[1] || '') ? `span ${t[1]}` : t[0]; return [['grid-column-start', start], ['grid-column-end', t[0] === 'span' && t.length === 2 ? 'auto' : t[1] || 'auto']]; }
    case 'grid-row': { const t = tokens(v); const start = t[0] === 'span' && /^\d+$/.test(t[1] || '') ? `span ${t[1]}` : t[0]; return [['grid-row-start', start], ['grid-row-end', t[0] === 'span' && t.length === 2 ? 'auto' : t[1] || 'auto']]; }
    default:
      return null;
  }
}

export function parseBorder(v) {
  const t = tokens(v);
  const color = t.find(isColorToken) || 'currentcolor';
  const style = t.find(x => /^(none|hidden|solid|dashed|dotted|double|groove|ridge|inset|outset)$/.test(x)) || 'none';
  const width = t.find(x => /^[\d.]+(px|pt|em|rem|pc|in|cm|mm)?$/.test(x) || /^(thin|medium|thick)$/.test(x)) || 'medium';
  return { width, style, color };
}
