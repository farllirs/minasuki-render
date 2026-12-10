/** Evaluate a CSS media query list against a render context. */
export function evalMedia(query, ctx = {}) {
  if (!query) return true;
  return String(query).split(',').some(part => evalSingle(part.trim(), ctx));
}

function evalSingle(q, ctx) {
  if (!q) return true;
  const negate = /^not\s+/i.test(q);
  let s = q.replace(/^not\s+/i, '').replace(/^only\s+/i, '').trim();
  const tokens = s.match(/\([^)]*\)|[^\s()]+/g) || [];
  let result = true;
  let joiner = 'and';
  for (const tok of tokens) {
    const low = tok.toLowerCase();
    if (low === 'and') { joiner = 'and'; continue; }
    if (low === 'or') { joiner = 'or'; continue; }
    if (low === 'screen' || low === 'all') { result = combine(result, true, joiner); continue; }
    if (low === 'print' || low === 'speech') { result = combine(result, false, joiner); continue; }
    if (tok.startsWith('(')) {
      const val = evalFeature(tok.slice(1, -1).trim(), ctx);
      result = combine(result, val, joiner);
      continue;
    }
    // unknown media type
    result = combine(result, false, joiner);
  }
  return negate ? !result : result;
}

function combine(a, b, op) { return op === 'or' ? a || b : a && b; }

function evalFeature(f, ctx) {
  const m = /^([a-z-]+)\s*:\s*(.+)$/i.exec(f);
  if (!m) {
    if (/^(min-|max-)?width$/i.test(f.trim())) return true;
    return false;
  }
  const prop = m[1].toLowerCase();
  const val = m[2].trim().toLowerCase();
  const num = parseFloat(val);
  const vw = ctx.width ?? 800, vh = ctx.height ?? 600;
  const pxVal = /vw$/.test(val) ? num * vw / 100 : /vh$/.test(val) ? num * vh / 100 : /em$/.test(val) ? num * (ctx.fontSize ?? 16) : /rem$/.test(val) ? num * (ctx.rootFontSize ?? 16) : num;
  switch (prop) {
    case 'width': return Math.abs(vw - pxVal) < 0.5;
    case 'min-width': return vw >= pxVal;
    case 'max-width': return vw <= pxVal;
    case 'height': return Math.abs(vh - pxVal) < 0.5;
    case 'min-height': return vh >= pxVal;
    case 'max-height': return vh <= pxVal;
    case 'orientation': return val === (vw >= vh ? 'landscape' : 'portrait');
    case 'prefers-color-scheme': return val === (ctx.colorScheme || 'light');
    case 'aspect-ratio': { const [a, b] = val.split('/').map(Number); return b ? Math.abs(vw / vh - a / b) < 0.01 : false; }
    case 'resolution': case 'min-resolution': case 'max-resolution': return true;
    case 'hover': case 'pointer': case 'any-hover': case 'any-pointer': return true;
    case 'prefers-reduced-motion': return val === 'no-preference';
    default: return false;
  }
}
