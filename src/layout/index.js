import { Yoga, applySize, applyMinMax, applyMargins, applyPadding, applyBorder, applyPosition, applyFlex, applyFlexItem, applyBoxSizing, applySelfAlignment, EDGES } from './yoga-map.js';
import { parseLength, parseNumber } from '../css/values.js';
import { collapseMargins, effectiveMargin } from './block.js';
import { layoutInline, lineHeightPx } from './inline.js';
import { measureReplaced } from './replaced.js';
import { layoutGrid } from './grid.js';
import { layoutTable } from './table.js';
import { reparentAbsolute } from './boxes.js';

export function layoutDocument(root, viewport, fm, ctx = {}) {
  if (!root) return { width: viewport.width, height: 0, root: null };
  const width = viewport.width || 800;
  const heightOpt = viewport.height;
  const autoHeight = heightOpt === 'auto' || heightOpt == null;
  const height = autoHeight ? undefined : heightOpt;

  collapseMargins(root, { ...ctx, width, height: height || 600 });

  const localCtx = {
    ...ctx,
    width, height: height || 600, vw: width, vh: height || 600,
    rootFontSize: 16, fm,
    warnings: ctx.warnings || (() => {}),
  };
  localCtx.warn = w => localCtx.warnings(w);

  const trees = [];

  const outer = Yoga.Node.create();
  outer.setWidth(width);
  if (autoHeight) outer.setHeightAuto(); else outer.setHeight(height);
  outer.setFlexDirection(Yoga.FLEX_DIRECTION_COLUMN);
  outer.setAlignItems(Yoga.ALIGN_STRETCH);
  trees.push(outer);

  const rootNode = createYoga(root, localCtx, trees, width, height);
  outer.insertChild(rootNode, 0);
  if (autoHeight) {
    // root box height comes from content; outer wraps it
  }
  outer.calculateLayout(width, autoHeight ? undefined : height, Yoga.DIRECTION_LTR);

  assignPositions(root, 0, 0, localCtx);

  const outW = outer.getComputedWidth();
  const outH = autoHeight ? Math.max(1, Math.ceil(outer.getComputedHeight())) : height;
  root.renderWidth = outW;
  root.renderHeight = outH;
  try { outer.freeRecursive(); } catch { /* freed */ }
  return { width: outW, height: outH, root };
}

function createYoga(box, ctx, trees, availWidth, availHeight) {
  const node = Yoga.Node.create();
  box.yoga = node;
  trees.push(node);
  // Una imagen con tamaño explícito nunca dispara el measure de Yoga, así que
  // resolvemos sus datos aquí para que el pintado tenga el data URI disponible.
  if (box.kind === 'replaced' && ctx.fm) {
    try {
      box.measuredReplaced = measureReplaced(box, availWidth ?? ctx.width, ctx.fm, ctx);
    } catch { /* la medición normal lo reintentará */ }
  }
  const s = box.s || {};

  applyBoxSizing(node, s);
  const pctBase = availWidth ?? ctx.width;
  applySize(node, 'width', s['width'], ctx, pctBase);
  applySize(node, 'height', s['height'], ctx, pctBase);
  applyMinMax(node, 'width', s['min-width'], 'min', ctx);
  applyMinMax(node, 'width', s['max-width'], 'max', ctx);
  applyMinMax(node, 'height', s['min-height'], 'min', ctx);
  applyMinMax(node, 'height', s['max-height'], 'max', ctx);
  applyMargins(node, s, ctx);
  // collapsed margins override (zero is significant after collapsing)
  if (box.collapsedMt != null) node.setMargin(EDGES.top, box.collapsedMt);
  else if (box.mt != null) node.setMargin(EDGES.top, box.mt);
  if (box.collapsedMb != null) node.setMargin(EDGES.bottom, box.collapsedMb);
  else if (box.mb != null) node.setMargin(EDGES.bottom, box.mb);
  if (box.collapsedMt != null && box === box.parent) { /* noop */ }
  applyPadding(node, s, ctx);
  applyBorder(node, s, ctx);
  applyPosition(node, box, ctx);
  applySelfAlignment(node, s);

  if (box.kind === 'flex') {
    applyFlex(node, box);
  } else {
    node.setFlexDirection(Yoga.FLEX_DIRECTION_COLUMN);
    node.setAlignItems(Yoga.ALIGN_STRETCH);
    node.setJustifyContent(Yoga.JUSTIFY_FLEX_START);
    applyFlexItem(node, box);
  }

  const isLeaf = box.kind === 'inline-ctx' || box.kind === 'inline-block' || box.kind === 'replaced' || box.kind === 'grid' || box.kind === 'table';
  if (isLeaf) {
    attachMeasure(box, node, ctx);
    return node;
  }

  const kids = (box.children || []).filter(c => c.kind !== 'text' && c.kind !== 'br');
  for (let i = 0; i < kids.length; i++) {
    const c = kids[i];
    if (c.kind === 'inline' || c.kind === 'inline-block') {
      // A stray inline child in a block/flex context: wrap it conceptually.
      const childNode = createYogaInlineWrapper(c, ctx, trees, availWidth, availHeight);
      try { node.insertChild(childNode, i); } catch (e) { throw new Error(`insertChild(inline) falló en <${box.el?.name}>: ${e.message}`); }
      continue;
    }
    const childNode = createYoga(c, ctx, trees, availWidth, availHeight);
    try { node.insertChild(childNode, i); } catch (e) { const par = (()=>{try{return childNode.getParent()}catch{return null}})(); throw new Error(`insertChild falló en <${box.el?.name}> child[${i}]=<${c.el?.name}> kind=${c.kind} childHasParent=${!!par} sameBox=${c===box}: ${e.message}`); }
  }
  return node;
}

function createYogaInlineWrapper(box, ctx, trees, availWidth) {
  const wrap = Yoga.Node.create();
  wrap.setFlexDirection(Yoga.FLEX_DIRECTION_COLUMN);
  wrap.setAlignItems(Yoga.ALIGN_STRETCH);
  trees.push(wrap);
  const inner = Yoga.Node.create();
  inner.setMeasureFunc((w, wm) => {
    const avail = wm === Yoga.MEASURE_MODE_EXACTLY ? w : wm === Yoga.MEASURE_MODE_AT_MOST ? w : ctx.width;
    const res = layoutInline(box, Math.max(0, avail), ctx.fm, ctx);
    return { width: wm === Yoga.MEASURE_MODE_EXACTLY ? w : Math.min(res.width, avail), height: res.height };
  });
  trees.push(inner);
  box.yogaInline = inner;
  wrap.insertChild(inner, 0);
  return wrap;
}

function attachMeasure(box, node, ctx) {
  const kind = box.kind;
  if (kind === 'replaced') {
    node.setMeasureFunc((w, wm, h, hm) => {
      const avail = wm === Yoga.MEASURE_MODE_UNDEFINED ? (ctx.width || 800) : w;
      const m = measureReplaced(box, avail, ctx.fm, ctx);
      box.measuredReplaced = m;
      return { width: m.width, height: m.height };
    });
    return;
  }
  if (kind === 'inline-block') {
    node.setMeasureFunc((w, wm) => {
      const s = box.s || {};
      const n = v => { const l = parseLength(v, ctx); return l && !l.auto ? l.px : 0; };
      const padX = n(s['padding-left']) + n(s['padding-right']) + n(s['border-left-width']) + n(s['border-right-width']);
      const avail = wm === Yoga.MEASURE_MODE_UNDEFINED ? Math.max(0, (ctx.width || 800) - padX) : Math.max(0, w - padX);
      const res = layoutInline(box, avail, ctx.fm, ctx);
      box.__inlineResult = res;
      box.lines = res.lines;
      const outW = wm === Yoga.MEASURE_MODE_EXACTLY ? w : Math.min(res.width, avail);
      return { width: outW, height: res.height };
    });
    return;
  }
  if (kind === 'inline-ctx') {
    node.setMeasureFunc((w, wm) => {
      let avail;
      if (wm === Yoga.MEASURE_MODE_EXACTLY) avail = w;
      else if (wm === Yoga.MEASURE_MODE_AT_MOST) avail = w;
      else avail = ctx.width || 800;
      const res = layoutInline(box, Math.max(0, avail), ctx.fm, ctx);
      box.__inlineResult = res;
      box.lines = res.lines;
      const outW = wm === Yoga.MEASURE_MODE_EXACTLY ? w : Math.min(res.width, avail);
      return { width: outW, height: res.height };
    });
    return;
  }
  if (kind === 'grid') {
    node.setMeasureFunc((w, wm) => {
      const avail = wm === Yoga.MEASURE_MODE_EXACTLY ? w : wm === Yoga.MEASURE_MODE_AT_MOST ? w : (parseFloat(box.s['width']) || ctx.width || 800);
      const res = layoutGrid(box, Math.max(0, avail), ctx);
      return { width: wm === Yoga.MEASURE_MODE_EXACTLY ? w : res.width, height: res.height };
    });
    return;
  }
  if (kind === 'table') {
    node.setMeasureFunc((w, wm) => {
      const avail = wm === Yoga.MEASURE_MODE_EXACTLY ? w : wm === Yoga.MEASURE_MODE_AT_MOST ? w : (ctx.width || 800);
      const res = layoutTable(box, Math.max(0, avail), ctx);
      return { width: wm === Yoga.MEASURE_MODE_EXACTLY ? w : res.width, height: res.height };
    });
  }
}

function assignPositions(box, baseX, baseY, ctx) {
  const node = box.yoga;
  if (node) {
    box.x = node.getComputedLeft();
    box.y = node.getComputedTop();
    box.w = node.getComputedWidth();
    box.h = node.getComputedHeight();
  }
  if (box.kind === 'inline-ctx' && ctx && ctx.fm) {
    const s = box.s || {};
    const n = v => parseFloat(v || '0') || 0;
    const inner = Math.max(0, (box.w || 0) - n(s['padding-left']) - n(s['padding-right']) - n(s['border-left-width']) - n(s['border-right-width']));
    if (!box.lines || box.__linesWidth !== inner) {
      const res = layoutInline(box, inner, ctx.fm, ctx);
      box.lines = res.lines;
      box.__inlineResult = res;
      box.__linesWidth = inner;
    }
  }
  for (const c of box.children || []) {
    if (c.kind === 'text' || c.kind === 'br') continue;
    if (c.kind === 'grid' || c.kind === 'table') {
      // El contenedor toma su caja de Yoga; sus hijos ya tienen posiciones internas.
      if (c.yoga) {
        c.x = c.yoga.getComputedLeft();
        c.y = c.yoga.getComputedTop();
        c.w = c.yoga.getComputedWidth();
        c.h = c.yoga.getComputedHeight();
      }
      continue;
    }
    assignPositions(c, box.x, box.y, ctx);
  }
  // absolute children were attached to this box; their computed positions are
  // relative to the containing block already.
}

/** Lay out a box subtree at a given width (used by grid/table/grid items). */
export function layoutSubtree(box, availWidth) {
  const ctx = box.__ctx || boxLayoutCtx.get(box);
  return subtreeWith(box, availWidth, ctx);
}

const boxLayoutCtx = new WeakMap();

export function prepareContext(root, ctx) {
  const setCtx = b => {
    boxLayoutCtx.set(b, ctx);
    for (const c of b.children || []) if (c.kind !== 'text') setCtx(c);
  };
  setCtx(root);
  ctx.layoutSubtree = (b, w) => subtreeWith(b, w, ctx);
  ctx.maxContentWidth = b => maxContent(b, ctx);
  ctx.measureAtom = (b, avail) => layoutAtomic(b, avail, ctx);
  return ctx;
}

function detachYoga(box) {
  box.yoga = null;
  box.yogaInline = null;
  for (const c of box.children || []) if (c.kind !== 'text') detachYoga(c);
}

function outerToInnerWidth(style, outer, ctx) {
  if (style['box-sizing'] === 'border-box') return Math.max(0, outer);
  const n = v => { const l = parseLength(v, ctx); return l && !l.auto ? l.px : 0; };
  return Math.max(0, outer - n(style['padding-left']) - n(style['padding-right']) - n(style['border-left-width']) - n(style['border-right-width']));
}

function subtreeWith(box, availWidth, ctx) {
  const trees = [];
  const s = box.s || {};
  const wl = parseLength(s['width'], { ...ctx, fontSize: parseFloat(s['font-size']) || 16 });
  const node = createYoga(box, ctx, trees, availWidth, undefined);
  if (!wl || wl.auto) node.setWidth(outerToInnerWidth(s, availWidth, ctx));
  node.calculateLayout(availWidth, undefined, Yoga.DIRECTION_LTR);
  const h = node.getComputedHeight();
  const w = node.getComputedWidth();
  assignPositionsLocal(box, 0, 0);
  try { node.freeRecursive(); } catch { /* */ }
  detachYoga(box);
  return { width: w, height: h, local: true };
}

function assignPositionsLocal(box, baseX, baseY) {
  const node = box.yoga;
  let left = 0, top = 0;
  if (node) { left = node.getComputedLeft(); top = node.getComputedTop(); }
  box.x = left;
  box.y = top;
  if (node) { box.w = node.getComputedWidth(); box.h = node.getComputedHeight(); }
  for (const c of box.children || []) {
    if (c.kind === 'text' || c.kind === 'br') continue;
    if (c.kind === 'grid' || c.kind === 'table') {
      if (c.yoga) {
        c.x = c.yoga.getComputedLeft();
        c.y = c.yoga.getComputedTop();
        c.w = c.yoga.getComputedWidth();
        c.h = c.yoga.getComputedHeight();
      }
      continue;
    }
    assignPositionsLocal(c, box.x, box.y);
  }
}

function maxContent(box, ctx) {
  const trees = [];
  if (box.kind === 'inline-ctx') {
    const res = layoutInline(box, 100000, ctx.fm, ctx);
    return res.width;
  }
  const node = createYoga(box, ctx, trees, 100000, undefined);
  node.calculateLayout(undefined, undefined, Yoga.DIRECTION_LTR);
  const w = node.getComputedWidth();
  try { node.freeRecursive(); } catch { /* */ }
  return w;
}

function layoutAtomic(box, avail, ctx) {
  if (box.kind === 'replaced') {
    const m = measureReplaced(box, avail, ctx.fm, ctx);
    box.x = 0; box.y = 0; box.w = m.width; box.h = m.height;
    const face = ctx.fm.resolve(box.s['font-family'], box.s['font-weight'], box.s['font-style']);
    return { width: m.width, height: m.height, face, fs: parseFloat(box.s['font-size']) || 16, box };
  }
  const trees = [];
  const node = createYoga(box, ctx, trees, 100000, undefined);
  node.calculateLayout(undefined, undefined, Yoga.DIRECTION_LTR);
  let w = node.getComputedWidth();
  if (w > avail) w = avail;
  node.setWidth(w);
  node.calculateLayout(w, undefined, Yoga.DIRECTION_LTR);
  const h = node.getComputedHeight();
  assignPositionsLocal(box, 0, 0);
  box.x = 0; box.y = 0; box.w = w; box.h = h;
  try { node.freeRecursive(); } catch { /* */ }
  detachYoga(box);
  const face = ctx.fm.resolve(box.s['font-family'], box.s['font-weight'], box.s['font-style']);
  return { width: w, height: h, face, fs: parseFloat(box.s['font-size']) || 16, box };
}
