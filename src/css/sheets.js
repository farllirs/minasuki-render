import * as csstree from 'css-tree';
import { textOf, elementChildren, walk, attr } from '../dom.js';
import { splitSelectorList, stripPseudoElements, specificity, specificityValue } from './selectors.js';
import { evalMedia } from './media.js';
import { splitTopLevel } from './values.js';
import { expandShorthand } from './shorthands.js';

let orderCounter = 0;
export function resetOrder() { orderCounter = 0; }

function declarationsFromBlock(block, warn) {
  const out = [];
  if (!block || !block.children) return out;
  block.children.forEach(node => {
    if (node.type !== 'Declaration') {
      if (node.type === 'Atrule' && node.name === 'supports') return;
      return;
    }
    let value;
    try { value = csstree.generate(node.value); } catch { return; }
    if (!node.property) return;
    out.push({ prop: node.property.toLowerCase(), value: value.trim(), important: !!node.important });
  });
  return out;
}

function keyframeDecls(block) {
  const out = [];
  if (!block || !block.children) return out;
  block.children.forEach(node => {
    if (node.type !== 'Declaration') return;
    let value;
    try { value = csstree.generate(node.value); } catch { return; }
    const prop = node.property.toLowerCase();
    const expanded = expandShorthand(prop, value.trim());
    if (expanded) out.push(...expanded);
    else out.push([prop, value.trim()]);
  });
  return out;
}

function keyframeOffsets(prelude) {
  const sel = csstree.generate(prelude);
  const offsets = [];
  for (const part of sel.split(',')) {
    const p = part.trim().toLowerCase();
    if (p === 'from') offsets.push(0);
    else if (p === 'to') offsets.push(100);
    else if (p.endsWith('%')) offsets.push(parseFloat(p));
  }
  return offsets;
}

export async function collectSheets(doc, opts = {}) {
  const orderBase = opts.orderOffset ?? 0;
  const rules = [];
  const keyframes = {};
  const fontFaces = [];
  const imports = [];
  const warnings = opts.warnings || (() => {});
  const sheets = [];
  const sources = [];

  walk(doc, node => {
    if (node.type === 'style' && node.attribs && (!node.attribs.type || /css/i.test(node.attribs.type))) {
      sources.push({ css: textOf(node), base: opts.baseDir || '.' });
    }
    if (node.type === 'tag' && node.name === 'link' && /stylesheet/i.test(attr(node, 'rel') || '') && attr(node, 'href')) {
      sources.push({ href: attr(node, 'href'), media: attr(node, 'media') });
    }
  });

  // Inline <style> sheets are collected in document order by the walker; <link> order
  // is not preserved relative to <style>, which is acceptable for render purposes.
  for (const src of sources) {
    if (src.css != null) {
      sheets.push({ css: src.css, media: null, base: src.base });
    } else if (src.href) {
      try {
        const res = await opts.fetchFn(src.href);
        if (!res || res.status >= 400) { warnings({ code: 'link-failed', message: `No se pudo cargar la hoja ${src.href}` }); continue; }
        sheets.push({ css: res.text, media: src.media || null, base: res.url || src.href });
      } catch (e) {
        warnings({ code: 'link-failed', message: `No se pudo cargar la hoja ${src.href}: ${e.message}` });
      }
    }
  }

  // Recursively process @import at the beginning of each sheet.
  async function processCss(css, mediaCtx, base) {
    let ast;
    try {
      ast = csstree.parse(css, { onParseError: () => {} });
    } catch (e) {
      warnings({ code: 'css-parse', message: `CSS inválido: ${e.message}` });
      return;
    }
    const pendingImports = [];
    for (const node of ast.children) {
      if (node.type === 'Atrule' && node.name.toLowerCase() === 'import') {
        const prelude = csstree.generate(node.prelude).trim();
        const urlMatch = /^(?:url\(\s*['"]?([^'")]+)['"]?\s*\)|['"]([^'"]+)['"])/.exec(prelude);
        if (!urlMatch) continue;
        const url = urlMatch[1] || urlMatch[2];
        const rest = prelude.slice(urlMatch[0].length).trim();
        pendingImports.push({ url, media: rest });
      }
    }
    for (const imp of pendingImports) {
      if (!opts.fetchFn) { warnings({ code: 'import', message: `@import sin red: ${imp.url}` }); continue; }
      try {
        const res = await opts.fetchFn(imp.url);
        if (res && res.status < 400) {
          await processCss(res.text, { ...mediaCtx, query: combineMedia(mediaCtx.query, imp.media) }, res.url || base);
        }
      } catch (e) {
        warnings({ code: 'import', message: `@import falló ${imp.url}: ${e.message}` });
      }
    }
    processNodeList(ast.children, mediaCtx?.query || null);
    return ast;
  }

  function combineMedia(a, b) {
    if (!a) return b || null;
    if (!b) return a;
    return `${a} and ${b}`;
  }

  function processNodeList(nodes, mediaQuery) {
    for (const node of nodes) {
      if (!node) continue;
      if (node.type === 'Atrule') {
        const name = node.name.toLowerCase();
        if (name === 'media') {
          let q;
          try { q = csstree.generate(node.prelude); } catch { q = ''; }
          const mq = combineMedia(mediaQuery, q);
          if (!evalMedia(mq, opts.mediaCtx || {})) continue;
          if (node.block) processNodeList(node.block.children, mq);
        } else if (name === 'supports') {
          if (node.block) processNodeList(node.block.children, mediaQuery);
        } else if (name === 'font-face') {
          const decls = declarationsFromBlock(node.block, warnings);
          const ff = parseFontFace(decls);
          if (ff) fontFaces.push(ff);
        } else if (name.endsWith('keyframes')) {
          const kfName = csstree.generate(node.prelude).trim().replace(/^['"]|['"]$/g, '');
          const frames = [];
          if (node.block) {
            for (const fr of node.block.children) {
              if (fr.type !== 'Rule') continue;
              const offsets = keyframeOffsets(fr.prelude);
              const decls = keyframeDecls(fr.block);
              for (const off of offsets) frames.push({ offset: off, decls });
            }
          }
          keyframes[kfName] = frames;
        } else if (name === 'import' || name === 'charset' || name === 'namespace') {
          // handled elsewhere
        } else {
          if (/^(-webkit-)?(?:layer|container|scope)$/.test(name) && node.block) processNodeList(node.block.children, mediaQuery);
        }
        continue;
      }
      if (node.type === 'Rule') {
        if (!node.prelude || !node.block) continue;
        let selText;
        try { selText = csstree.generate(node.prelude); } catch { continue; }
        const decls = declarationsFromBlock(node.block, warnings);
        if (!decls.length) continue;
        const mq = mediaQuery;
        for (const sel of splitSelectorList(selText)) {
          const { base, pseudos } = stripPseudoElements(sel);
          for (const pseudo of pseudos.length ? pseudos : [null]) {
            if (sel.includes(':hover') || sel.includes(':focus') || sel.includes(':active') || sel.includes(':visited') || sel.includes(':target')) continue;
            rules.push({
              selector: base,
              pseudo,
              decls,
              specificity: specificity(base),
              order: orderBase + orderCounter++,
              media: mq,
            });
          }
        }
      }
    }
  }

  for (const sheet of sheets) {
    if (sheet.media && !evalMedia(sheet.media, opts.mediaCtx || {})) continue;
    await processCss(sheet.css, { query: sheet.media || null }, sheet.base);
  }

  rules.sort((a, b) => levelWeight(a) - levelWeight(b));
  return { rules, keyframes, fontFaces, imports };
}

export function mergeSheets(...parts) {
  const out = { rules: [], keyframes: {}, fontFaces: [] };
  for (const p of parts) {
    if (!p) continue;
    if (p.rules) out.rules.push(...p.rules);
    if (p.keyframes) Object.assign(out.keyframes, p.keyframes);
    if (p.fontFaces) out.fontFaces.push(...p.fontFaces);
  }
  return out;
}

function levelWeight(rule) {
  // author rules are all at the same level here; used for stable sorting
  return 0;
}

function parseFontFace(decls) {
  const get = p => decls.find(d => d.prop === p)?.value;
  const family = (get('font-family') || '').replace(/^['"]|['"]$/g, '');
  let src = get('src');
  if (!family || !src) return null;
  const srcs = [];
  for (const part of splitTopLevel(src, ',')) {
    const m = /url\(\s*['"]?([^'")]+)['"]?\s*\)(?:\s*format\(\s*['"]?([^'")]+)['"]?\s*\))?/.exec(part);
    if (m) srcs.push({ url: m[1], format: m[2] || null });
    else if (/local\(/.test(part)) srcs.push({ local: part.replace(/^local\(\s*['"]?|['"]?\s*\)$/g, '') });
  }
  const weight = get('font-weight') || '400';
  const style = get('font-style') || 'normal';
  const unicodeRange = get('unicode-range');
  return { family, srcs, weight, style, unicodeRange };
}
