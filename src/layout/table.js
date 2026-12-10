import { parseLength } from '../css/values.js';
import { attr } from '../dom.js';

function collectRows(box) {
  const rows = [];
  const visit = b => {
    if (b.kind === 'table' && b !== box) return;
    if (b.el?.name === 'tr') { rows.push(b); return; }
    for (const c of b.children || []) if (c.kind !== 'text') visit(c);
  };
  for (const c of box.children || []) if (c.kind !== 'text') visit(c);
  return rows;
}

function cellsOf(row) {
  return (row.children || []).filter(c => c.kind !== 'text' && (c.el?.name === 'td' || c.el?.name === 'th'));
}

function px(style, prop, ctx) {
  const l = parseLength(style[prop], { ...ctx, fontSize: parseFloat(style['font-size']) || 16 });
  return l && !l.auto ? l.px : 0;
}

export function layoutTable(box, availWidth, ctx) {
  const cache = box.__tableCache || (box.__tableCache = new Map());
  const key = Math.round(availWidth * 100) / 100;
  if (cache.has(key)) return cache.get(key);
  const s = box.s;
  const rows = collectRows(box);
  if (!rows.length) { const r = { width: availWidth, height: 0 }; cache.set(key, r); return r; }

  const spacingRaw = parseLength(s['border-spacing'], ctx);
  const spacing = spacingRaw && !spacingRaw.auto ? spacingRaw.px : 2;
  const collapse = (s['border-collapse'] || 'separate') === 'collapse';
  const gap = collapse ? 0 : spacing;
  const padL = px(s, 'padding-left', ctx), padR = px(s, 'padding-right', ctx);
  const padT = px(s, 'padding-top', ctx), padB = px(s, 'padding-bottom', ctx);

  const nCols = Math.max(...rows.map(r => cellsOf(r).reduce((a, c) => a + (parseInt(attr(c.el, 'colspan') || c.s?.['grid-column'] || '1', 10) || 1), 0)), 1);

  const grid = [];
  const occ = new Set();
  const cells = [];
  rows.forEach((row, r) => {
    let c = 0;
    for (const cell of cellsOf(row)) {
      while (occ.has(`${r},${c}`)) c++;
      const cs = Math.max(1, parseInt(attr(cell.el, 'colspan'), 10) || 1);
      const rs = Math.max(1, parseInt(attr(cell.el, 'rowspan'), 10) || 1);
      for (let rr = r; rr < r + rs; rr++) for (let cc = c; cc < c + cs; cc++) occ.add(`${rr},${cc}`);
      const cw = cell.s?.['width'];
      cells.push({ box: cell, row: r, col: c, cs, rs, rowBox: row });
      c += cs;
    }
  });

  const widths = new Array(nCols).fill(0);
  for (const cell of cells) {
    cell.mc = ctx.maxContentWidth?.(cell.box) ?? 0;
    cell.min = Math.max(0, cell.mc);
    if (cell.cs === 1) widths[cell.col] = Math.max(widths[cell.col], cell.min);
    const wAttr = parseFloat(attr(cell.box.el, 'width') || '0');
    if (wAttr && cell.cs === 1) widths[cell.col] = Math.max(widths[cell.col], wAttr);
  }
  // cells spanning multiple columns
  for (const cell of cells) {
    if (cell.cs <= 1) continue;
    const have = sum(widths, cell.col, cell.cs) + gap * (cell.cs - 1);
    if (cell.mc > have) {
      const add = (cell.mc - have) / cell.cs;
      for (let i = 0; i < cell.cs; i++) widths[cell.col + i] += add;
    }
  }
  const avail = Math.max(0, availWidth - padL - padR - gap * (nCols + 1));
  let total = widths.reduce((a, b) => a + b, 0);
  if (total > avail && total > 0) {
    const factor = avail / total;
    for (let i = 0; i < widths.length; i++) widths[i] *= factor;
    total = avail;
  } else if (total < avail) {
    const add = (avail - total) / nCols;
    for (let i = 0; i < widths.length; i++) widths[i] += add;
  }

  const colX = [];
  let x = padL + gap;
  for (let i = 0; i < nCols; i++) { colX.push(x); x += widths[i] + gap; }

  const rowHeights = new Array(rows.length).fill(0);
  for (const cell of cells) {
    const w = sum(widths, cell.col, cell.cs) + gap * (cell.cs - 1);
    const m = ctx.layoutSubtree?.(cell.box, w) || { height: 0 };
    cell.w = w;
    cell.h = m.height;
    cell.measured = m;
    if (cell.rs === 1) rowHeights[cell.row] = Math.max(rowHeights[cell.row], m.height);
  }
  for (const cell of cells) {
    if (cell.rs <= 1) continue;
    const have = sum(rowHeights, cell.row, cell.rs) + gap * (cell.rs - 1);
    if (cell.h > have) {
      const add = (cell.h - have) / cell.rs;
      for (let i = 0; i < cell.rs; i++) rowHeights[cell.row + i] += add;
    }
  }
  const rowY = [];
  let y = padT + gap;
  for (let r = 0; r < rows.length; r++) { rowY.push(y); y += rowHeights[r] + gap; }
  const contentH = Math.max(0, y - gap + padB);

  for (const cell of cells) {
    const x0 = colX[cell.col];
    const y0 = rowY[cell.row];
    cell.box.x = x0; cell.box.y = y0;
    cell.box.w = cell.w;
    cell.box.h = cell.h;
  }

  const result = { width: availWidth, height: contentH };
  cache.set(key, result);
  return result;
}

function sum(arr, start, n) { let s = 0; for (let i = start; i < start + n; i++) s += arr[i] || 0; return s; }
