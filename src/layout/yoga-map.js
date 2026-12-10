import Yoga from 'yoga-layout';
import { parseLength, parseNumber } from '../css/values.js';

export { Yoga };

// Only module allowed to reference Yoga constants directly (see PLAN §10.3).

const E = {
  left: Yoga.EDGE_LEFT, top: Yoga.EDGE_TOP, right: Yoga.EDGE_RIGHT, bottom: Yoga.EDGE_BOTTOM,
};

const ALIGN = {
  normal: Yoga.ALIGN_STRETCH, stretch: Yoga.ALIGN_STRETCH, 'flex-start': Yoga.ALIGN_FLEX_START,
  start: Yoga.ALIGN_FLEX_START, center: Yoga.ALIGN_CENTER, 'flex-end': Yoga.ALIGN_FLEX_END,
  end: Yoga.ALIGN_FLEX_END, baseline: Yoga.ALIGN_BASELINE, 'space-between': Yoga.ALIGN_SPACE_BETWEEN,
  'space-around': Yoga.ALIGN_SPACE_AROUND, 'space-evenly': Yoga.ALIGN_SPACE_EVENLY, auto: Yoga.ALIGN_AUTO,
};

const JUSTIFY = {
  normal: Yoga.JUSTIFY_FLEX_START, 'flex-start': Yoga.JUSTIFY_FLEX_START, start: Yoga.JUSTIFY_FLEX_START,
  center: Yoga.JUSTIFY_CENTER, 'flex-end': Yoga.JUSTIFY_FLEX_END, end: Yoga.JUSTIFY_FLEX_END,
  'space-between': Yoga.JUSTIFY_SPACE_BETWEEN, 'space-around': Yoga.JUSTIFY_SPACE_AROUND,
  'space-evenly': Yoga.JUSTIFY_SPACE_EVENLY, stretch: Yoga.JUSTIFY_FLEX_START,
};

const WRAP = { nowrap: Yoga.WRAP_NO_WRAP, wrap: Yoga.WRAP_WRAP, 'wrap-reverse': Yoga.WRAP_WRAP_REVERSE };

const DIRECTION = {
  row: Yoga.FLEX_DIRECTION_ROW, 'row-reverse': Yoga.FLEX_DIRECTION_ROW_REVERSE,
  column: Yoga.FLEX_DIRECTION_COLUMN, 'column-reverse': Yoga.FLEX_DIRECTION_COLUMN_REVERSE,
};

export function numFromStyle(style, prop, ctx, percentBase) {
  const raw = style[prop];
  if (raw == null) return undefined;
  const l = parseLength(raw, ctx);
  if (!l) return undefined;
  if (l.auto) return 'auto';
  if (l.fitContent || l.minContent || l.maxContent) return 'auto';
  if (l.pct !== 0 && l.px === 0) return { pct: l.pct };
  if (l.pct !== 0) return l.px + (l.pct / 100) * (percentBase ?? ctx.width ?? 0);
  return l.px;
}

export function applySize(node, axis, raw, ctx, percentBase) {
  if (raw == null) return;
  const l = parseLength(raw, ctx);
  if (!l) return;
  const setPx = axis === 'width' ? (v => node.setWidth(v)) : (v => node.setHeight(v));
  const setPct = axis === 'width' ? (v => node.setWidthPercent(v)) : (v => node.setHeightPercent(v));
  const setAuto = axis === 'width' ? (() => node.setWidthAuto()) : (() => node.setHeightAuto());
  if (l.auto || l.fitContent || l.minContent || l.maxContent) { setAuto(); return; }
  if (l.pct !== 0 && l.px === 0) { setPct(l.pct); return; }
  if (l.pct !== 0) { setPx(l.px + (l.pct / 100) * (percentBase ?? ctx.width ?? 0)); return; }
  setPx(l.px);
}

export function applyMinMax(node, axis, raw, kind, ctx) {
  if (raw == null) return;
  const l = parseLength(raw, ctx);
  if (!l || l.auto) return;
  const setPx = axis === 'width'
    ? (kind === 'min' ? v => node.setMinWidth(v) : v => node.setMaxWidth(v))
    : (kind === 'min' ? v => node.setMinHeight(v) : v => node.setMaxHeight(v));
  const setPct = axis === 'width'
    ? (kind === 'min' ? v => node.setMinWidthPercent(v) : v => node.setMaxWidthPercent(v))
    : (kind === 'min' ? v => node.setMinHeightPercent(v) : v => node.setMaxHeightPercent(v));
  if (l.px === 0 && l.pct !== 0) { setPct(l.pct); return; }
  setPx(l.px);
}

export function applyEdge(node, setter, edge, raw, ctx) {
  if (raw == null) return;
  const l = parseLength(raw, ctx);
  if (!l) return;
  if (l.auto) { node[setter + 'Auto']?.(edge); return; }
  if (l.px === 0 && l.pct !== 0) { node[setter + 'Percent']?.(edge, l.pct); return; }
  node[setter]?.(edge, l.px);
}

export function applyMargins(node, style, ctx) {
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const raw = style[`margin-${side}`];
    if (raw == null) continue;
    const l = parseLength(raw, ctx);
    if (!l) continue;
    if (l.auto) node.setMarginAuto(E[side]);
    else if (l.px === 0 && l.pct !== 0) node.setMarginPercent(E[side], l.pct);
    else node.setMargin(E[side], l.px);
  }
}

export function applyPadding(node, style, ctx) {
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const l = parseLength(style[`padding-${side}`], ctx);
    if (!l || l.auto) continue;
    if (l.px === 0 && l.pct !== 0) node.setPaddingPercent(E[side], l.pct);
    else node.setPadding(E[side], l.px);
  }
}

export function borderWidth(style, side, ctx) {
  const bw = parseLength(style[`border-${side}-width`], ctx);
  if (!bw || bw.auto) return 0;
  const bs = style[`border-${side}-style`];
  if (!bs || bs === 'none' || bs === 'hidden') return 0;
  const keyword = { thin: 1, medium: 3, thick: 5 };
  const raw = String(style[`border-${side}-width`] || '').trim();
  if (keyword[raw]) return keyword[raw];
  return Math.max(0, bw.px + (bw.pct / 100) * (ctx.width || 0));
}

export function applyBorder(node, style, ctx) {
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const w = borderWidth(style, side, ctx);
    if (w > 0) node.setBorder(E[side], w);
  }
}

export function applyPosition(node, box, ctx) {
  const pos = box.s['position'] || 'static';
  if (pos === 'absolute' || pos === 'fixed') node.setPositionType(Yoga.POSITION_TYPE_ABSOLUTE);
  else if (pos === 'relative' || pos === 'sticky') node.setPositionType(Yoga.POSITION_TYPE_RELATIVE);
  else node.setPositionType(Yoga.POSITION_TYPE_STATIC);
  if (pos === 'relative' || pos === 'sticky') {
    for (const side of ['top', 'right', 'bottom', 'left']) {
      const l = parseLength(box.s[side], ctx);
      if (!l || l.auto) continue;
      node.setPosition(E[side], l.px + (l.pct / 100) * (side === 'left' || side === 'right' ? ctx.width : ctx.height));
    }
  } else if (pos === 'absolute' || pos === 'fixed') {
    for (const side of ['top', 'right', 'bottom', 'left']) {
      const raw = box.s[side];
      const l = parseLength(raw, ctx);
      if (!l || l.auto) { node.setPositionAuto(E[side]); continue; }
      if (l.px === 0 && l.pct !== 0) node.setPositionPercent(E[side], l.pct);
      else node.setPosition(E[side], l.px);
    }
  }
}

export function applyFlex(node, box) {
  const s = box.s;
  node.setFlexDirection(DIRECTION[s['flex-direction']] ?? Yoga.FLEX_DIRECTION_ROW);
  node.setFlexWrap(WRAP[s['flex-wrap']] ?? Yoga.WRAP_NO_WRAP);
  const justify = JUSTIFY[s['justify-content']];
  if (justify != null) node.setJustifyContent(justify);
  const align = ALIGN[s['align-items']];
  if (align != null) node.setAlignItems(align);
  const alignContent = ALIGN[s['align-content']];
  if (alignContent != null) node.setAlignContent(alignContent);
  applyFlexItem(node, box);
  // gap
  const rg = parseLength(s['row-gap'], { fontSize: 16 });
  const cg = parseLength(s['column-gap'], { fontSize: 16 });
  if ((rg && !rg.auto) || (cg && !cg.auto)) {
    if (rg && !rg.auto && rg.px) node.setGap(Yoga.GUTTER_ROW, rg.px);
    if (cg && !cg.auto && cg.px) node.setGap(Yoga.GUTTER_COLUMN, cg.px);
  }
  if (s['order'] != null) {
    const o = parseInt(s['order'], 10);
    if (Number.isFinite(o)) node.setOrder?.(o);
  }
}

export function applyFlexItem(node, box) {
  const s = box.s || {};
  node.setFlexShrink(parseNumber(s['flex-shrink'], 1));
  node.setFlexGrow(parseNumber(s['flex-grow'], 0));
  if (s['flex-basis'] && s['flex-basis'] !== 'auto') {
    const l = parseLength(s['flex-basis']);
    if (l && !l.auto) {
      if (l.px === 0 && l.pct !== 0) node.setFlexBasisPercent(l.pct);
      else node.setFlexBasis(l.px);
    }
  } else node.setFlexBasisAuto();
  if (s['order'] != null) {
    const o = parseInt(s['order'], 10);
    if (Number.isFinite(o)) node.setOrder?.(o);
  }
}

export function applyBoxSizing(node, style) {
  node.setBoxSizing(style['box-sizing'] === 'border-box' ? Yoga.BOX_SIZING_BORDER_BOX : Yoga.BOX_SIZING_CONTENT_BOX);
}

export function applySelfAlignment(node, style) {
  const self = ALIGN[style['align-self']];
  if (self != null) node.setAlignSelf(self);
}

export const EDGES = E;
export const ALIGN_MAP = ALIGN;
export const JUSTIFY_MAP = JUSTIFY;
export const WRAP_MAP = WRAP;
export const DIRECTION_MAP = DIRECTION;
