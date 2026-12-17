import * as csstree from 'css-tree';
import { expandShorthand } from './shorthands.js';
import { parseColor, resolveLength, parseLength } from './values.js';
import { walk, isElement, attr } from '../dom.js';

const INHERITED = new Set([
  'color', 'font-family', 'font-size', 'font-style', 'font-weight', 'font-variant', 'font-stretch',
  'line-height', 'letter-spacing', 'word-spacing', 'text-align', 'text-align-last', 'text-indent',
  'text-transform', 'text-shadow', 'text-rendering', 'white-space', 'word-break', 'overflow-wrap',
  'word-wrap', 'visibility', 'list-style-type', 'list-style-position', 'list-style-image', 'direction',
  'cursor', '-webkit-text-stroke', '-webkit-text-stroke-width', '-webkit-text-stroke-color',
  'font-kerning', 'font-feature-settings', 'tab-size', 'hyphens', 'quotes', 'writing-mode',
]);

const COLOR_PROPS = new Set(['color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'outline-color', 'text-decoration-color', 'caret-color', 'column-rule-color']);

export const DEFAULT_STYLE = {
  'display': 'inline',
  'position': 'static',
  'color': 'rgba(0,0,0,1)',
  'font-family': 'sans-serif',
  'font-size': '16px',
  'font-style': 'normal',
  'font-weight': '400',
  'line-height': 'normal',
  'letter-spacing': '0',
  'word-spacing': '0',
  'text-align': 'start',
  'text-indent': '0',
  'text-transform': 'none',
  'white-space': 'normal',
  'background-color': 'transparent',
  'background-image': 'none',
  'background-repeat': 'repeat',
  'background-position': '0% 0%',
  'background-size': 'auto',
  'background-clip': 'border-box',
  'background-origin': 'padding-box',
  'border-top-width': '0', 'border-right-width': '0', 'border-bottom-width': '0', 'border-left-width': '0',
  'border-top-style': 'none', 'border-right-style': 'none', 'border-bottom-style': 'none', 'border-left-style': 'none',
  'border-top-color': 'currentcolor', 'border-right-color': 'currentcolor', 'border-bottom-color': 'currentcolor', 'border-left-color': 'currentcolor',
  'border-top-left-radius': '0', 'border-top-right-radius': '0', 'border-bottom-right-radius': '0', 'border-bottom-left-radius': '0',
  'margin-top': '0', 'margin-right': '0', 'margin-bottom': '0', 'margin-left': '0',
  'padding-top': '0', 'padding-right': '0', 'padding-bottom': '0', 'padding-left': '0',
  'box-sizing': 'content-box',
  'opacity': '1',
  'overflow-x': 'visible', 'overflow-y': 'visible',
  'visibility': 'visible',
  'z-index': 'auto',
  'flex-direction': 'row', 'flex-wrap': 'nowrap', 'flex-grow': '0', 'flex-shrink': '1', 'flex-basis': 'auto',
  'justify-content': 'normal', 'align-items': 'normal', 'align-self': 'auto', 'align-content': 'normal',
  'row-gap': 'normal', 'column-gap': 'normal',
  'top': 'auto', 'right': 'auto', 'bottom': 'auto', 'left': 'auto',
  'width': 'auto', 'height': 'auto', 'min-width': 'auto', 'min-height': 'auto', 'max-width': 'none', 'max-height': 'none',
  'transform': 'none', 'transform-origin': '50% 50%', 'box-shadow': 'none', 'filter': 'none',
  'mix-blend-mode': 'normal', 'clip-path': 'none', 'outline-style': 'none', 'outline-width': 'medium', 'outline-offset': '0',
  'list-style-type': 'disc', 'list-style-position': 'outside', 'text-decoration-line': 'none',
  'vertical-align': 'baseline', 'float': 'none', 'clear': 'none', 'content': 'normal',
  'object-fit': 'fill', 'object-position': '50% 50%', 'aspect-ratio': 'auto',
};

const inlineStyleCache = new Map();

function parseDeclsFromStyleAttr(text) {
  if (!text) return [];
  const cached = inlineStyleCache.get(text);
  if (cached) {
    inlineStyleCache.delete(text);
    inlineStyleCache.set(text, cached);
    return cached;
  }
  const out = [];
  // Parser rápido de declaraciones: respeta comillas y paréntesis (data:, var(), calc()).
  const src = String(text);
  let start = 0, depth = 0, quote = null;
  const push = seg => {
    const s = seg.trim();
    if (!s) return;
    const colon = s.indexOf(':');
    if (colon <= 0) return;
    const prop = s.slice(0, colon).trim().toLowerCase();
    if (!/^--[\w-]+$/.test(prop) && !/^-?[a-z][\w-]*$/.test(prop)) return;
    let value = s.slice(colon + 1).trim();
    let important = false;
    if (/!\s*important\s*$/i.test(value)) {
      important = true;
      value = value.replace(/!\s*important\s*$/i, '').trim();
    }
    if (value) out.push({ prop, value, important });
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '(') { depth++; continue; }
    if (ch === ')') { if (depth > 0) depth--; continue; }
    if (ch === ';' && depth === 0) { push(src.slice(start, i)); start = i + 1; }
  }
  push(src.slice(start));
  if (inlineStyleCache.size >= 4000) inlineStyleCache.delete(inlineStyleCache.keys().next().value);
  inlineStyleCache.set(text, out);
  return out;
}

/** Resolve var() references using a custom-property map. */
export function resolveVars(value, customs, depth = 0) {
  if (depth > 20 || !value || !value.includes('var(')) return value;
  let out = '';
  let i = 0;
  while (i < value.length) {
    const idx = value.indexOf('var(', i);
    if (idx < 0) { out += value.slice(i); break; }
    out += value.slice(i, idx);
    // find matching paren
    let depthP = 0, j = idx + 3;
    for (; j < value.length; j++) {
      if (value[j] === '(') depthP++;
      else if (value[j] === ')') { depthP--; if (depthP === 0) break; }
    }
    if (depthP !== 0) { out += value.slice(idx); break; }
    const inner = value.slice(idx + 4, j);
    const comma = topLevelComma(inner);
    const name = (comma < 0 ? inner : inner.slice(0, comma)).trim();
    const fallback = comma < 0 ? null : inner.slice(comma + 1).trim();
    let replacement = customs[name];
    if (replacement == null) replacement = fallback;
    if (replacement != null) out += resolveVars(replacement, customs, depth + 1);
    i = j + 1;
  }
  return out;
}

function topLevelComma(s) {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')') depth--;
    else if (s[i] === ',' && depth === 0) return i;
  }
  return -1;
}

export function isCustomProp(prop) { return prop.startsWith('--'); }

function applyDecls(style, decls, ctx) {
  // decls already sorted low -> high priority
  for (const d of decls) {
    if (isCustomProp(d.prop)) continue;
    let prop = d.prop;
    let value = d.value;
    if (prop === 'background') {
      const exp = expandShorthand('background', value);
      if (exp) { for (const [p, v] of exp) style[p] = v; }
      continue;
    }
    const exp = expandShorthand(prop, value);
    if (exp) {
      for (const [p, v] of exp) setLonghand(style, p, v, ctx);
      continue;
    }
    setLonghand(style, prop, value, ctx);
  }
}

function setLonghand(style, prop, value, ctx) {
  if (value == null) return;
  const v = String(value).trim();
  if (v === '') return;
  if (v === 'unset') {
    style[prop] = INHERITED.has(prop) && style[`__inh:${prop}`] != null ? style[`__inh:${prop}`] : (DEFAULT_STYLE[prop] ?? 'initial');
    return;
  }
  if (v === 'initial') { style[prop] = DEFAULT_STYLE[prop] ?? 'initial'; return; }
  if (v === 'inherit') { style[prop] = style[`__inh:${prop}`] ?? style[prop]; return; }
  if (prop === 'font-size') {
    const keywords = { 'xx-small': 9, 'x-small': 10, 'small': 13.3333, 'medium': 16, 'large': 18, 'x-large': 24, 'xx-large': 32 };
    const lv = v.toLowerCase();
    if (keywords[lv] != null) { style[prop] = `${keywords[lv]}px`; return; }
    if (lv === 'smaller') { style[prop] = `${parseFloat(style[`__inh:${prop}`] || ctx.rootFontSize) * 0.8333}px`; return; }
    if (lv === 'larger') { style[prop] = `${parseFloat(style[`__inh:${prop}`] || ctx.rootFontSize) * 1.2}px`; return; }
    const l = parseLength(v, { ...ctx, fontSize: parseFloat(style[`__inh:${prop}`] || style[prop] || ctx.rootFontSize) });
    if (l && !l.auto) style[prop] = `${l.px + (l.pct / 100) * (parseFloat(style[`__inh:${prop}`] || ctx.rootFontSize))}px`;
    return;
  }
  if (COLOR_PROPS.has(prop) || v === 'currentcolor') {
    const c = parseColor(v, style['color']);
    style[prop] = c || v;
    return;
  }
  if (prop === 'font-weight') {
    const m = { normal: '400', bold: '700', bolder: '700', lighter: '300' };
    style[prop] = m[v.toLowerCase()] || v;
    return;
  }
  style[prop] = v;
}

function sortDecls(list) {
  return list.sort((a, b) => (a.rank - b.rank) || (a.spec - b.spec) || (a.order - b.order));
}

export function computeStyles(doc, sheets, ctx = {}) {
  const warnings = ctx.warnings || (() => {});
  const rootStyle = { ...DEFAULT_STYLE };
  rootStyle['font-size'] = '16px';
  for (const [name, value] of Object.entries(ctx.vars || {})) {
    if (/^--[\w-]+$/.test(name) && value != null) rootStyle[name] = String(value);
  }
  const rootFontSize = 16;
  const vw = ctx.width ?? 800, vh = ctx.height ?? 600;

  const sheetRules = sheets.rules || [];
  const ruleIndex = buildRuleIndex(sheetRules);

  function matchingRulesFor(el) {
    const out = [];
    if (ruleIndex.always.length) out.push(...ruleIndex.always);
    const id = attr(el, 'id');
    if (id) { const b = ruleIndex.byId.get(id); if (b) out.push(...b); }
    const cls = attr(el, 'class');
    if (cls) {
      for (const c of cls.split(/\s+/)) {
        if (!c) continue;
        const b = ruleIndex.byClass.get(c);
        if (b) out.push(...b);
      }
    }
    const tag = el.name && el.name.toLowerCase();
    if (tag) { const b = ruleIndex.byTag.get(tag); if (b) out.push(...b); }
    return out;
  }

  const selMatchCache = new Map();
  function ruleMatches(el, sel) {
    let fn = selMatchCache.get(sel);
    if (fn === undefined) {
      // use css-select directly
      try {
        const { compileSelector } = selectorsModule;
        fn = compileSelector(sel);
      } catch { fn = null; }
      selMatchCache.set(sel, fn);
    }
    if (!fn) return false;
    try { return !!fn(el); } catch { return false; }
  }

  const selectorsModule = selectorsCache;

  function computeElement(el, parentStyle) {
    const style = {};
    // inherit
    for (const p of INHERITED) style[p] = parentStyle[p] ?? DEFAULT_STYLE[p];
    for (const p of Object.keys(parentStyle)) if (p.startsWith('--')) style[p] = parentStyle[p];
    for (const p of INHERITED) style[`__inh:${p}`] = style[p];

    const decls = [];
    for (const r of matchingRulesFor(el)) {
      if (!ruleMatches(el, r.selector)) continue;
      if (r.pseudo) {
        if (!el.__pseudoDecls) el.__pseudoDecls = {};
        const arr = el.__pseudoDecls[r.pseudo] || (el.__pseudoDecls[r.pseudo] = []);
        for (const d of r.decls) arr.push({ ...d, rank: d.important ? 2 : 0, spec: specificityValueOf(r.specificity), order: r.order });
        continue;
      }
      for (const d of r.decls) decls.push({ ...d, rank: d.important ? 2 : 0, spec: specificityValueOf(r.specificity), order: r.order });
    }
    const inline = parseDeclsFromStyleAttr(attr(el, 'style'));
    for (const d of inline) decls.push({ ...d, rank: d.important ? 3 : 1, spec: 1000000, order: 1000000 });

    sortDecls(decls);

    // custom properties first (cascade on element), inherited already present
    for (const d of decls) {
      if (!isCustomProp(d.prop)) continue;
      style[d.prop] = resolveVars(d.value, style);
    }
    // resolve vars in all declaration values
    const resolved = decls.filter(d => !isCustomProp(d.prop)).map(d => ({ ...d, value: resolveVars(d.value, style) }));
    applyDecls(style, resolved, { fontSize: parseFloat(style['font-size']) || rootFontSize, rootFontSize, vw, vh, width: ctx.width, percentBase: ctx.width });

    if (style['color']) {
      const c = parseColor(style['color'], 'rgba(0,0,0,1)');
      if (c) style['color'] = c;
    }
    // currentcolor longhands
    for (const p of COLOR_PROPS) {
      if (style[p] === 'currentcolor' || style[p] == null) {
        if (style[p] === 'currentcolor') style[p] = style['color'];
      }
    }

    el.__s = style;
    el.__childrenStyled = true;

    // pseudo elements
    if (el.__pseudoDecls) {
      for (const pseudo of ['before', 'after']) {
        const pdecls = el.__pseudoDecls[pseudo];
        if (!pdecls) continue;
        const ps = {};
        for (const p of INHERITED) ps[p] = style[p] ?? DEFAULT_STYLE[p];
        for (const p of Object.keys(style)) if (p.startsWith('--')) ps[p] = style[p];
        for (const p of INHERITED) ps[`__inh:${p}`] = ps[p];
        const contentDecl = sortDecls([...pdecls]).reverse().find(d => d.prop === 'content');
        if (!contentDecl) continue;
        const content = resolveVars(contentDecl.value, ps);
        if (content == null || /^(none|normal)$/i.test(content.trim())) continue;
        ps['display'] = 'inline';
        const arr = sortDecls(pdecls.filter(d => d.prop !== 'content'));
        applyDecls(ps, arr.map(d => ({ ...d, value: resolveVars(d.value, ps) })), { fontSize: parseFloat(ps['font-size']) || rootFontSize, rootFontSize, vw, vh });
        el[`__${pseudo}`] = { style: ps, content: contentText(content, el) };
      }
    }

    for (const child of el.children || []) {
      if (child.type === 'tag') computeElement(child, style);
    }
  }

  const html = findHtml(doc);
  const body = findBody(doc);
  if (html) {
    // compute html with root style
    computeElement(html, rootStyle);
    // body inherits from html
  } else if (body) {
    computeElement(body, rootStyle);
  }
  return { html, body };
}

function specificityValueOf(sp) { return sp[0] * 10000 + sp[1] * 100 + sp[2]; }

function rightmostCompound(sel) {
  const s = String(sel);
  let start = 0, depth = 0, quote = null, lastWasComb = true;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) { if (ch === '\\') i++; else if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; lastWasComb = false; continue; }
    if (ch === '(' || ch === '[') { depth++; lastWasComb = false; continue; }
    if (ch === ')' || ch === ']') { if (depth > 0) depth--; continue; }
    if (depth === 0 && (/\s/.test(ch) || ch === '>' || ch === '+' || ch === '~')) {
      if (!lastWasComb) { start = i + 1; lastWasComb = true; }
      continue;
    }
    lastWasComb = false;
  }
  return s.slice(start).trim();
}

function buildRuleIndex(rules) {
  const index = { always: [], byId: new Map(), byClass: new Map(), byTag: new Map() };
  const push = (map, key, rule) => {
    let arr = map.get(key);
    if (!arr) { arr = []; map.set(key, arr); }
    arr.push(rule);
  };
  for (const r of rules) {
    let seg = rightmostCompound(r.selector || '');
    seg = seg.replace(/::?[a-zA-Z-]+(\([^)]*\))?/g, '').replace(/\[[^\]]*\]/g, '');
    const idM = /#([\w-]+)/.exec(seg);
    if (idM) { push(index.byId, idM[1], r); continue; }
    const clsM = /\.([\w-]+)/.exec(seg);
    if (clsM) { push(index.byClass, clsM[1], r); continue; }
    const tagM = /^([a-zA-Z][\w-]*)/.exec(seg.trim());
    if (tagM) { push(index.byTag, tagM[1].toLowerCase(), r); continue; }
    index.always.push(r);
  }
  return index;
}

import * as selectorsCache from './selectors.js';

function findHtml(doc) {
  const kids = doc.children || [];
  return kids.find(n => n.type === 'tag' && n.name === 'html') || kids.find(n => n.type === 'tag');
}
function findBody(doc) {
  const html = findHtml(doc);
  if (!html) return null;
  const walkFind = (n) => {
    if (n.type === 'tag' && n.name === 'body') return n;
    for (const c of n.children || []) { const r = walkFind(c); if (r) return r; }
    return null;
  };
  return walkFind(html);
}

function contentText(raw, el) {
  let s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) s = s.slice(1, -1);
  s = s.replace(/attr\(\s*([\w-]+)\s*\)/g, (m, n) => attr(el, n) || '');
  s = s.replace(/counter\(\s*([\w-]+)\s*(?:,\s*[\w-]+)?\)/g, '1');
  return s.replace(/\\A\s?/g, '\n').replace(/\\(["'])/g, '$1');
}
