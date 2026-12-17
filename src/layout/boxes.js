import { attr, isElement, isText, childNodes, textOf } from '../dom.js';

const INLINE_DISPLAYS = new Set(['inline', 'inline-block', 'inline-flex', 'inline-grid', 'inline-table']);
const BLOCK_DISPLAYS = new Set(['block', 'flow-root', 'list-item', 'flex', 'grid', 'table', 'table-row-group', 'table-header-group', 'table-footer-group']);

export function displayOf(el) {
  return (el.__s && el.__s['display']) || 'inline';
}

export function isBlockDisplay(d) {
  return BLOCK_DISPLAYS.has(d) || d === 'table-row' || d === 'table-cell';
}

export function isInlineDisplay(d) {
  return INLINE_DISPLAYS.has(d) || d === 'inline' || d === 'inline-block';
}

export function buildBoxTree(doc, ctx) {
  const html = findEl(doc, 'html') || findEl(doc, 'body') || (doc.children || []).find(n => n.type === 'tag');
  if (!html) return null;
  const root = makeBox(html, null, ctx);
  if (!root) return null;
  root.root = true;
  root.width = ctx.width;
  return root;
}

function findEl(node, name) {
  if (node.type === 'tag' && node.name === name) return node;
  for (const c of node.children || []) { const r = findEl(c, name); if (r) return r; }
  return null;
}

function baseBox(el, kind, style, ctx) {
  return {
    kind, el, s: style, children: [], parent: null,
    x: 0, y: 0, w: 0, h: 0,
    mt: 0, mb: 0,
    pseudo: null, blockLevel: false,
  };
}

function makeBox(el, parent, ctx) {
  const s = el.__s || {};
  let display = s['display'] || 'inline';
  if (display === 'none') return null;
  const blockLevel = isBlockDisplay(display);
  if (display === 'contents') {
    const b = baseBox(el, 'contents', s, ctx);
    b.children = buildFlowChildren(el, b, ctx, true);
    return b;
  }
  if (el.name === 'br') {
    const b = baseBox(el, 'br', s, ctx);
    return b;
  }
  if (el.name === 'img' || el.name === 'svg' || /^(input|button|textarea|select)$/.test(el.name) || /^(video|canvas|iframe|object|embed)$/.test(el.name)) {
    const b = baseBox(el, 'replaced', s, ctx); b.blockLevel = blockLevel;
    b.replacedTag = el.name;
    b.display = display;
    if (display === 'inline-block' || display === 'inline') b.inline = true;
    return b;
  }
  if (el.name === 'table' || display === 'table') {
    const b = baseBox(el, 'table', s, ctx); b.blockLevel = blockLevel;
    const res = buildBlockChildren(el, b, ctx);
    if (res && res.collapseInline) { b.kind = 'inline-ctx'; b.children = res.collapseInline.children; }
    else b.children = res;
    b.display = display;
    if (display === 'inline-table') b.inlineAtom = true;
    return b;
  }
  if (display === 'flex' || display === 'inline-flex') {
    const b = baseBox(el, 'flex', s, ctx); b.blockLevel = blockLevel;
    b.inlineAtom = display === 'inline-flex';
    b.children = buildFlexChildren(el, b, ctx);
    return b;
  }
  if (display === 'grid' || display === 'inline-grid') {
    const b = baseBox(el, 'grid', s, ctx); b.blockLevel = blockLevel;
    b.inlineAtom = display === 'inline-grid';
    b.children = buildFlexChildren(el, b, ctx);
    return b;
  }
  if (display === 'inline' || display === 'inline-block') {
    const b = baseBox(el, display === 'inline-block' ? 'inline-block' : 'inline', s, ctx); b.blockLevel = blockLevel;
    b.children = buildInlineChildren(el, b, ctx);
    return b;
  }
  // block-ish
  const b = baseBox(el, 'block', s, ctx); b.blockLevel = blockLevel;
  const res = buildBlockChildren(el, b, ctx);
  if (res && res.collapseInline) { b.kind = 'inline-ctx'; b.children = res.collapseInline.children; for (const c of b.children) c.parent = b; }
  else b.children = res;
  b.display = display;
  b.isListItem = display === 'list-item' || el.name === 'li';
  return b;
}

function buildBlockChildren(el, parent, ctx) {
  const nodes = [];
  if (el.__before) nodes.push(pseudoBox(el, el.__before, 'before', parent, ctx));
  const preserveWs = (parent.s?.['white-space'] || 'normal') !== 'normal';
  for (const c of childNodes(el)) {
    if (isText(c)) {
      if (c.data === '') continue;
      if (!preserveWs && !c.data.trim()) continue;
      nodes.push(textBox(c, parent, ctx));
      continue;
    }
    if (!isElement(c)) continue;
    if (isTag(c, 'script') || isTag(c, 'style') || isTag(c, 'link') || isTag(c, 'meta') || isTag(c, 'title') || isTag(c, 'head')) continue;
    const b = makeBox(c, parent, ctx);
    if (b) nodes.push(b);
  }
  if (el.__after) nodes.push(pseudoBox(el, el.__after, 'after', parent, ctx));

  const out = [];
  let run = [];
  const flush = () => {
    if (!run.length) return;
    const hasVisible = run.some(n => n.kind !== 'br');
    if (hasVisible) {
      const anon = baseBox(null, 'inline-ctx', anonStyle(parent.s), ctx);
      anon.children = run;
      for (const n of run) n.parent = anon;
      anon.parent = parent;
      anon.anonymous = true;
      out.push(anon);
    }
    run = [];
  };
  for (const n of nodes) {
    if (n.blockLevel || n.kind === 'contents') {
      flush();
      if (n.kind === 'contents') out.push(...n.children);
      else out.push(n);
    } else {
      run.push(n);
    }
  }
  flush();
  if (!out.length) {
    const anon = baseBox(null, 'inline-ctx', anonStyle(parent.s), ctx);
    anon.empty = true;
    out.push(anon);
  }
  // If the only child is a single inline-ctx created from inline content, the
  // parent itself becomes an inline formatting context (simpler and faster).
  const inlineOnly = out.length === 1 && out[0].kind === 'inline-ctx' && !out[0].blockLevel;
  if (inlineOnly) {
    const ctxBox = out[0];
    ctxBox.parent = parent;
    return { collapseInline: ctxBox };
  }
  return out;
}

function buildFlowChildren(el, parent, ctx, flatten) {
  const out = [];
  for (const c of childNodes(el)) {
    if (isText(c)) { if (c.data) out.push(textBox(c, parent, ctx)); continue; }
    if (!isElement(c)) continue;
    const b = makeBox(c, parent, ctx);
    if (!b) continue;
    if (b.kind === 'contents') out.push(...b.children);
    else out.push(b);
  }
  return out;
}

const ANON_INHERIT_RE = /^(font|color$|text-|line-height$|letter-spacing$|word-spacing$|white-space$|direction$|visibility$|quotes$|list-style|--|-webkit-text-stroke)/;
const anonStyleCache = new WeakMap();

function anonStyle(parentStyle = {}) {
  if (parentStyle && typeof parentStyle === 'object') {
    const hit = anonStyleCache.get(parentStyle);
    if (hit) return hit;
  }
  const out = { display: 'inline' };
  for (const k in parentStyle) {
    if (ANON_INHERIT_RE.test(k)) out[k] = parentStyle[k];
  }
  if (parentStyle && typeof parentStyle === 'object') anonStyleCache.set(parentStyle, out);
  return out;
}

function buildFlexChildren(el, parent, ctx) {
  const out = [];
  if (el.__before) out.push(pseudoBox(el, el.__before, 'before', parent, ctx));
  for (const c of childNodes(el)) {
    if (isText(c)) {
      if (!c.data.trim()) continue;
      const anon = baseBox(null, 'inline-ctx', anonStyle(parent.s), ctx);
      anon.children = [textBox(c, anon, ctx)];
      anon.anonymous = true;
      out.push(anon);
      continue;
    }
    if (!isElement(c)) continue;
    const b = makeBox(c, parent, ctx);
    if (!b) continue;
    if (b.kind === 'contents') out.push(...b.children);
    else if (b.kind === 'inline' || b.kind === 'text') { const wrap = baseBox(null, 'inline-ctx', anonStyle(parent.s), ctx); wrap.children = [b]; wrap.anonymous = true; out.push(wrap); }
    else out.push(b);
  }
  if (el.__after) out.push(pseudoBox(el, el.__after, 'after', parent, ctx));
  // `order` reordering (Yoga build lacks setOrder in 3.2.1)
  out.sort((a, b) => {
    const oa = parseInt(a.s?.['order'] ?? '0', 10) || 0;
    const ob = parseInt(b.s?.['order'] ?? '0', 10) || 0;
    return oa - ob;
  });
  return out;
}

function buildInlineChildren(el, parent, ctx) {
  const out = [];
  if (el.__before) out.push(pseudoBox(el, el.__before, 'before', parent, ctx));
  for (const c of childNodes(el)) {
    if (isText(c)) { if (c.data !== '') out.push(textBox(c, parent, ctx)); continue; }
    if (!isElement(c)) continue;
    if (isTag(c, 'script') || isTag(c, 'style')) continue;
    const b = makeBox(c, parent, ctx);
    if (b) out.push(b);
  }
  if (el.__after) out.push(pseudoBox(el, el.__after, 'after', parent, ctx));
  return out;
}

function textBox(node, parent, ctx) {
  const b = baseBox(null, 'text', parent?.s || {}, ctx);
  b.text = node.data;
  b.el = node;
  b.parent = parent;
  return b;
}

function pseudoBox(el, pseudo, which, parent, ctx) {
  const style = pseudo.style || {};
  const display = style.display || 'inline';
  const blockLevel = isBlockDisplay(display);
  const b = baseBox(null, blockLevel ? 'block' : 'inline', style, ctx);
  b.blockLevel = blockLevel;
  b.display = display;
  b.pseudo = which;
  b.el = el;
  b.parent = parent;
  if (pseudo.content !== '') {
    const t = baseBox(null, 'text', style, ctx);
    t.text = pseudo.content;
    t.parent = b;
    b.children.push(t);
  }
  return b;
}

function isTag(node, name) { return node.type === 'tag' && node.name === name; }

/** Reparent absolutely positioned boxes to their nearest positioned ancestor. */
export function reparentAbsolute(root, viewport) {
  const list = [];
  (function walk(b, positioned) {
    const pos = b.s && b.s['position'];
    const isPos = pos && pos !== 'static';
    const nextPos = isPos ? b : positioned;
    for (const c of b.children || []) {
      if (c.kind === 'text') continue;
      if (c.s && (c.s['position'] === 'absolute' || c.s['position'] === 'fixed')) list.push([c, nextPos]);
      walk(c, nextPos);
    }
  })(root, null);
  for (const [b, target] of list) {
    const dest = target || root;
    if (!dest || b.parent === dest) continue;
    const old = b.parent;
    if (old) old.children = old.children.filter(x => x !== b);
    b.parent = dest;
    dest.children.push(b);
    b.absolute = true;
  }
}
