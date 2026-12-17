import { parseLength, parseNumber } from '../css/values.js';

function isBFC(box) {
  const s = box.s || {};
  if (box.kind === 'flex' || box.kind === 'grid' || box.kind === 'table') return true;
  if (s['position'] === 'absolute' || s['position'] === 'fixed') return true;
  if (s['float'] && s['float'] !== 'none') return true;
  if (/hidden|clip|scroll|auto/.test(`${s['overflow-x'] || ''} ${s['overflow-y'] || ''}`)) return true;
  if (box.root) return true;
  return false;
}

function px(v, ctx) {
  const l = parseLength(v, ctx);
  if (!l || l.auto) return null;
  return l.px + (l.pct / 100) * 0;
}

function collapsePair(a, b) {
  if (a >= 0 && b >= 0) return Math.max(a, b);
  if (a < 0 && b < 0) return Math.min(a, b);
  return a + b;
}

/** Compute collapsed vertical margins for block containers (in place on boxes). */
export function collapseMargins(root, ctx) {
  const fontSize = s => parseFloat(s['font-size']) || 16;
  const margin = (s, side) => {
    const l = parseLength(s[`margin-${side}`], { ...ctx, fontSize: fontSize(s) });
    if (!l || l.auto) return 0;
    return l.px + (l.pct / 100) * (ctx.width || 0);
  };

  function walk(box) {
    if (!box.children) return;
    for (const c of box.children) if (c.kind !== 'text') walk(c);
    if (box.kind !== 'block' || isBFC(box)) return;
    const flow = box.children.filter(c => c.blockLevel || c.kind === 'block' || c.kind === 'flex' || c.kind === 'grid' || c.kind === 'table');
    if (!flow.length) return;
    for (const c of flow) {
      if (c.absolute) continue;
      c.mt = margin(c.s, 'top');
      c.mb = margin(c.s, 'bottom');
    }

    const s = box.s || {};
    const borderTop = ['top'].some(side => (s[`border-${side}-style`] || 'none') !== 'none' && parseFloat(s[`border-${side}-width`] || '0') > 0);
    const borderBottom = ['bottom'].some(side => (s[`border-${side}-style`] || 'none') !== 'none' && parseFloat(s[`border-${side}-width`] || '0') > 0);
    const padTop = parseFloat(s['padding-top'] || '0') || 0;
    const padBottom = parseFloat(s['padding-bottom'] || '0') || 0;
    const hasHeight = s['height'] && s['height'] !== 'auto';

    const inFlow = flow.filter(c => !c.absolute);
    if (inFlow.length) {
      // parent-first-child top collapse
      if (!borderTop && padTop === 0 && !hasHeight) {
        const first = inFlow[0];
        if (first.mt !== 0) {
          const parentMt = margin(s, 'top');
          box.collapsedMt = collapsePair(parentMt, first.mt);
          first.mt = 0;
        }
      }
      if (!borderBottom && padBottom === 0 && !hasHeight) {
        const last = inFlow[inFlow.length - 1];
        if (last.mb !== 0) {
          const parentMb = margin(s, 'bottom');
          box.collapsedMb = collapsePair(parentMb, last.mb);
          last.mb = 0;
        }
      }
      for (let i = 1; i < inFlow.length; i++) {
        const prev = inFlow[i - 1];
        const cur = inFlow[i];
        const gap = collapsePair(prev.mb, cur.mt);
        prev.mb = 0;
        cur.mt = gap;
      }
    }
  }
  walk(root);
  return root;
}

/** Effective margin-top/bottom used by the Yoga mapping (respecting collapse). */
export function effectiveMargin(box, side) {
  if (side === 'top' && box.collapsedMt != null) return box.collapsedMt;
  if (side === 'bottom' && box.collapsedMb != null) return box.collapsedMb;
  if (side === 'top') return box.mt || 0;
  if (side === 'bottom' && box.collapsedMb != null) return box.collapsedMb;
  if (side === 'bottom') return box.mb || 0;
  return 0;
}
