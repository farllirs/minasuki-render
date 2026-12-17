import { parseLength, splitTopLevel, tokens } from '../css/values.js';

function parseTrackList(value, ctx, avail, gap) {
  if (!value || value === 'none') return [];
  const out = [];
  const parts = tokens(value);
  for (const part of parts) {
    if (/^repeat\(/.test(part)) {
      const inner = part.slice(7, -1);
      const comma = topComma(inner);
      if (comma < 0) continue;
      const countRaw = inner.slice(0, comma).trim();
      const list = inner.slice(comma + 1).trim();
      const sub = parseTrackList(list, ctx, avail, gap);
      let count = parseInt(countRaw, 10);
      if (countRaw === 'auto-fill' || countRaw === 'auto-fit') {
        const trackMin = t => t.kind === 'px'
          ? t.value
          : t.kind === 'minmax'
            ? (t.min.kind === 'px' ? t.min.value : (t.min.kind === 'fr' ? 0 : 0))
            : t.kind === 'min' || t.kind === 'max' ? 0 : 0;
        const fixed = sub.reduce((a, t) => a + trackMin(t), 0);
        const gaps = Math.max(1, sub.length);
        count = fixed > 0 ? Math.max(1, Math.floor((avail + gap) / (fixed + gap * gaps))) : 1;
      }
      if (!Number.isFinite(count)) count = 1;
      for (let i = 0; i < count; i++) out.push(...sub.map(t => ({ ...t })));
      continue;
    }
    out.push(parseTrack(part, ctx, avail));
  }
  return out;
}

function parseTrack(str, ctx, avail) {
  const s = String(str).trim();
  if (/^minmax\(/.test(s)) {
    const inner = s.slice(7, -1);
    const comma = topComma(inner);
    const a = parseTrack(inner.slice(0, comma), ctx, avail);
    const b = parseTrack(inner.slice(comma + 1), ctx, avail);
    return { kind: 'minmax', min: a, max: b };
  }
  if (s === 'auto') return { kind: 'auto' };
  if (s === 'min-content') return { kind: 'min' };
  if (s === 'max-content') return { kind: 'max' };
  if (s.endsWith('fr')) return { kind: 'fr', value: parseFloat(s) || 1 };
  const l = parseLength(s, ctx);
  if (!l || l.auto) return { kind: 'auto' };
  if (l.px === 0 && l.pct !== 0) return { kind: 'px', value: (l.pct / 100) * avail, pct: l.pct };
  return { kind: 'px', value: l.px };
}

function topComma(s) {
  let d = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') d++;
    else if (s[i] === ')') d--;
    else if (s[i] === ',' && d === 0) return i;
  }
  return -1;
}

function parseAreas(value) {
  if (!value) return null;
  const rows = [];
  const re = /"([^"]*)"|'([^']*)'/g;
  let m;
  while ((m = re.exec(value))) {
    const cells = (m[1] ?? m[2]).trim().split(/\s+/);
    rows.push(cells);
  }
  if (!rows.length) return null;
  const map = new Map();
  rows.forEach((row, r) => row.forEach((name, c) => {
    if (name === '.') return;
    if (!map.has(name)) map.set(name, { r1: r + 1, c1: c + 1, r2: r + 1, c2: c + 1 });
    else { const a = map.get(name); a.r2 = r + 1; a.c2 = c + 1; }
  }));
  return { rows: rows.length, cols: Math.max(...rows.map(r => r.length)), map };
}

function parseLine(val, isEnd, areaMap, axis = 'col') {
  if (!val || val === 'auto') return null;
  const s = String(val).trim();
  const span = /^span\s+(\d+)$/i.exec(s);
  if (span) return { span: parseInt(span[1], 10) };
  const n = parseInt(s, 10);
  if (Number.isFinite(n)) return { line: n };
  const areas = areaMap?.map;
  if (areas && areas.has(s)) {
    const a = areas.get(s);
    return isEnd ? { line: (axis === 'row' ? a.r2 : a.c2) + 1 } : { line: axis === 'row' ? a.r1 : a.c1 };
  }
  return null;
}

export function layoutGrid(box, availWidth, ctx) {
  const cache = box.__gridCache || (box.__gridCache = new Map());
  const key = Math.round(availWidth * 100) / 100;
  if (cache.has(key)) return cache.get(key);
  const s = box.s;
  const padL = num(s['padding-left']), padR = num(s['padding-right']);
  const padT = num(s['padding-top']), padB = num(s['padding-bottom']);
  const borL = num(s['border-left-width']), borR = num(s['border-right-width']);
  const borT = num(s['border-top-width']), borB = num(s['border-bottom-width']);
  const contentW = Math.max(0, availWidth - padL - padR - borL - borR);
  const gapRaw = parseLength(s['column-gap'], ctx);
  const gap = gapRaw && !gapRaw.auto ? gapRaw.px : 0;
  const rowGapRaw = parseLength(s['row-gap'], ctx);
  const rowGap = rowGapRaw && !rowGapRaw.auto ? rowGapRaw.px : 0;

  const areas = parseAreas(s['grid-template-areas']);
  let cols = parseTrackList(s['grid-template-columns'], ctx, contentW, gap);
  let rows = parseTrackList(s['grid-template-rows'], ctx, 0, rowGap);

  const items = (box.children || []).filter(c => c.kind !== 'text');
  const placed = [];
  let maxC = Math.max(areas?.cols || 0, cols.length), maxR = Math.max(areas?.rows || 0, rows.length);

  for (const it of items) {
    const st = it.s || {};
    if (st['position'] === 'absolute' || st['position'] === 'fixed') continue;
    const area = st['grid-area'];
    let c1 = parseLine(st['grid-column-start'], false, areas, 'col');
    let c2 = parseLine(st['grid-column-end'], true, areas, 'col');
    let r1 = parseLine(st['grid-row-start'], false, areas, 'row');
    let r2 = parseLine(st['grid-row-end'], true, areas, 'row');
    if (area && area !== 'auto' && areas?.map.has(area)) {
      const a = areas.map.get(area);
      r1 = { line: a.r1 }; r2 = { line: a.r2 + 1 };
      c1 = { line: a.c1 }; c2 = { line: a.c2 + 1 };
    }
    const colSpan = spanFromLines(c1, c2);
    const rowSpan = spanFromLines(r1, r2);
    const col = c1?.line ? c1.line - 1 : c2?.line && c1?.span ? c2.line - 1 - colSpan : null;
    const row = r1?.line ? r1.line - 1 : r2?.line && r1?.span ? r2.line - 1 - rowSpan : null;
    placed.push({ box: it, c1, c2, r1, r2, col, row, colSpan, rowSpan });
    if (col != null) maxC = Math.max(maxC, col + colSpan);
    if (c2?.line) maxC = Math.max(maxC, c2.line - 1);
    if (row != null) maxR = Math.max(maxR, row + rowSpan);
    if (r2?.line) maxR = Math.max(maxR, r2.line - 1);
    maxC = Math.max(maxC, c1?.span || c2?.span || 0);
    maxR = Math.max(maxR, r1?.span || r2?.span || 0);
  }

  if (!cols.length) cols = [{ kind: 'fr', value: 1 }];
  while (cols.length < maxC) cols.push({ kind: 'auto' });
  while (rows.length < maxR) rows.push({ kind: 'auto' });

  const occupied = new Set();
  const keyOf = (r, c) => `${r},${c}`;
  const mark = it => {
    for (let r = it.row; r < it.row + it.rowSpan; r++) {
      for (let c = it.col; c < it.col + it.colSpan; c++) occupied.add(keyOf(r, c));
    }
  };
  for (const it of placed) {
    if (it.col != null && it.row != null) mark(it);
  }

  // Auto placement honours a fixed row or column and creates implicit tracks
  // when a span cannot fit in the explicit grid.
  let cursorR = 0, cursorC = 0;
  for (const it of placed) {
    if (it.col != null && it.row != null) continue;
    if (it.col != null) {
      while (cols.length < it.col + it.colSpan) cols.push({ kind: 'auto' });
      maxC = cols.length;
      for (let r = 0; r < 5000; r++) {
        let free = true;
        for (let c = it.col; c < it.col + it.colSpan; c++) if (occupied.has(keyOf(r, c))) { free = false; break; }
        if (free) { it.row = r; break; }
      }
    } else if (it.row != null) {
      let found = false;
      for (let c = 0; c < 5000 && !found; c++) {
        while (cols.length < c + it.colSpan) cols.push({ kind: 'auto' });
        let free = true;
        for (let cc = c; cc < c + it.colSpan; cc++) if (occupied.has(keyOf(it.row, cc))) { free = false; break; }
        if (free) { it.col = c; found = true; }
      }
      maxC = cols.length;
    } else {
      while (cols.length < it.colSpan) cols.push({ kind: 'auto' });
      maxC = cols.length;
      let found = false;
      for (let r = cursorR; r < 5000 && !found; r++) {
        const firstC = r === cursorR ? cursorC : 0;
        for (let c = firstC; c < cols.length; c++) {
          let free = true;
          for (let rr = r; rr < r + it.rowSpan && free; rr++) {
            for (let cc = c; cc < c + it.colSpan; cc++) {
              if (occupied.has(keyOf(rr, cc))) { free = false; break; }
            }
          }
          if (free) {
            it.row = r; it.col = c; found = true;
            cursorR = r; cursorC = c + it.colSpan;
            if (cursorC >= cols.length) { cursorR++; cursorC = 0; }
            break;
          }
        }
      }
    }
    if (it.row == null || it.col == null) { it.row = 0; it.col = 0; }
    mark(it);
    maxR = Math.max(maxR, it.row + it.rowSpan);
  }
  while (rows.length < maxR) rows.push({ kind: 'auto' });

  // measure max-content per item (column sizing)
  const measureMC = it => {
    const mc = ctx.maxContentWidth?.(it.box) ?? 0;
    it.mc = mc;
  };
  for (const it of placed) measureMC(it);

  const widths = new Array(cols.length).fill(0);
  const gapsTotal = gap * Math.max(0, cols.length - 1);
  let frTotal = 0;
  for (const t of cols) {
    if (t.kind === 'fr') frTotal += t.value;
    else if (t.kind === 'minmax' && t.max.kind === 'fr') frTotal += t.max.value;
  }
  // base sizes: px tracks and auto/min/max content widths; fr tracks start at their min
  let baseUsed = 0;
  for (let i = 0; i < cols.length; i++) {
    const t = cols[i];
    if (t.kind === 'px') { widths[i] = t.value; baseUsed += t.value; }
    else if (t.kind === 'minmax' && t.min.kind === 'px') {
      widths[i] = t.min.value;
      if (t.max.kind !== 'fr') baseUsed += t.min.value;
    } else if (t.kind === 'auto' || t.kind === 'min' || t.kind === 'max') {
      let w = 0;
      for (const it of placed) if (it.col === i && it.colSpan === 1) w = Math.max(w, it.mc || 0);
      widths[i] = w; baseUsed += w;
    } else if (t.kind === 'minmax' && (t.min.kind === 'auto' || t.min.kind === 'min')) {
      let w = 0;
      for (const it of placed) if (it.col === i && it.colSpan === 1) w = Math.max(w, it.mc || 0);
      widths[i] = t.max.kind === 'fr' ? 0 : Math.min(w, Math.max(0, contentW));
      if (t.max.kind !== 'fr') baseUsed += widths[i];
    }
  }
  // Let spanning content contribute to auto tracks without overriding fixed or fr tracks.
  for (const it of placed) {
    if (it.colSpan <= 1 || it.col == null) continue;
    const current = sumSpan(widths, it.col, it.colSpan, gap);
    const deficit = (it.mc || 0) - current;
    if (deficit <= 0) continue;
    const flexible = [];
    for (let i = it.col; i < it.col + it.colSpan; i++) {
      const t = cols[i];
      if (t && t.kind !== 'px' && t.kind !== 'fr' && !(t.kind === 'minmax' && t.max.kind === 'fr')) flexible.push(i);
    }
    if (!flexible.length) continue;
    const each = deficit / flexible.length;
    for (const i of flexible) widths[i] += each;
    baseUsed += deficit;
  }
  // distribute free space between fr tracks
  if (frTotal > 0) {
    const free = Math.max(0, contentW - gapsTotal - baseUsed);
    for (let i = 0; i < cols.length; i++) {
      const t = cols[i];
      if (t.kind === 'fr') widths[i] = free * t.value / frTotal;
      else if (t.kind === 'minmax' && t.max.kind === 'fr') widths[i] = Math.max(widths[i] || 0, free * t.max.value / frTotal);
      else if (t.kind === 'minmax' && t.max.kind === 'px') widths[i] = Math.max(widths[i] || 0, t.max.value);
    }
  }

  const colX = [];
  let x = 0;
  for (let i = 0; i < widths.length; i++) { colX.push(x); x += widths[i] + gap; }

  // lay items out at their cell width, determine row heights
  const rowHeights = new Array(rows.length).fill(0);
  for (const it of placed) {
    const spanW = sumSpan(widths, it.col, it.colSpan, gap);
    const m = ctx.layoutSubtree?.(it.box, spanW) || { width: spanW, height: 0 };
    it.w = spanW;
    it.h = m.height;
    if (it.rowSpan === 1) rowHeights[it.row] = Math.max(rowHeights[it.row] || 0, m.height);
    it.measured = m;
  }
  for (const it of placed) {
    if (it.rowSpan <= 1) continue;
    const end = Math.min(rowHeights.length, it.row + it.rowSpan);
    let current = rowGap * Math.max(0, end - it.row - 1);
    for (let r = it.row; r < end; r++) current += rowHeights[r] || 0;
    const deficit = (it.h || 0) - current;
    if (deficit > 0 && end > it.row) {
      const each = deficit / (end - it.row);
      for (let r = it.row; r < end; r++) rowHeights[r] += each;
    }
  }
  for (let r = 0; r < rowHeights.length; r++) {
    if (rows[r]?.kind === 'px') rowHeights[r] = Math.max(rowHeights[r], rows[r].value);
  }

  const rowY = [];
  let y = 0;
  for (let r = 0; r < rowHeights.length; r++) { rowY.push(y); y += (rowHeights[r] || 0) + rowGap; }
  const contentH = Math.max(0, y - (rowHeights.length ? rowGap : 0));

  // align items inside cells
  const justify = s['justify-items'] || 'stretch';
  const alignItems = s['align-items'] || 'stretch';
  for (const it of placed) {
    const cellW = sumSpan(widths, it.col, it.colSpan, gap);
    const cellH = sumSpan(rowHeights, it.row, it.rowSpan, rowGap);
    const st = it.box.s || {};
    const selfJ = st['justify-self'] && st['justify-self'] !== 'auto' ? st['justify-self'] : justify;
    const selfA = st['align-self'] && st['align-self'] !== 'auto' ? st['align-self'] : alignItems;
    let w = it.measured?.width ?? cellW;
    let h = it.measured?.height ?? cellH;
    if (selfJ === 'stretch') w = cellW;
    if (selfA === 'stretch') h = cellH;
    const ox = selfJ === 'center' ? (cellW - w) / 2 : (selfJ === 'end' || selfJ === 'flex-end' || selfJ === 'right') ? cellW - w : 0;
    const oy = selfA === 'center' ? (cellH - h) / 2 : (selfA === 'end' || selfA === 'flex-end' || selfA === 'bottom') ? cellH - h : 0;
    it.x = colX[it.col] + padL + borL + ox;
    it.y = rowY[it.row] + padT + borT + oy;
    it.box.gridX = it.x; it.box.gridY = it.y;
    it.box.x = it.x; it.box.y = it.y;
    it.box.w = w; it.box.h = h;
    if ((w <= 0 || h <= 0) && hasTextContent(it.box)) {
      ctx.warn?.({ code: 'grid-layout', message: 'Un elemento Grid con texto quedó sin ancho o alto visible; revise las pistas y los spans.' });
    }
  }

  const result = { width: availWidth, height: contentH + padT + padB + borT + borB, contentH };
  cache.set(key, result);
  return result;
}

function spanFromLines(start, end) {
  if (start?.span) return Math.max(1, start.span);
  if (end?.span) return Math.max(1, end.span);
  if (start?.line && end?.line && end.line > start.line) return end.line - start.line;
  return 1;
}

function hasTextContent(box) {
  if (box?.kind === 'text') return Boolean(box.text?.trim());
  return (box?.children || []).some(hasTextContent);
}

function sumSpan(widths, start, span, gap) {
  let w = 0;
  for (let i = start; i < start + span; i++) w += (widths[i] || 0) + (i > start ? gap : 0);
  return w;
}

function num(v) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
}
