import { parseHTML, walk, attr, getBody, getDocumentElement } from './dom.js';
import { collectSheets, mergeSheets } from './css/sheets.js';
import { computeStyles } from './css/cascade.js';
import { UA_CSS } from './css/ua.css.js';
import { createNet } from './net.js';
import { FontManager } from './fonts.js';
import { buildBoxTree, reparentAbsolute } from './layout/boxes.js';
import { layoutDocument, prepareContext } from './layout/index.js';
import { createPaintContext, buildScene, sceneToSvg } from './paint/scene.js';
import { svgToRGBA } from './raster/resvg.js';
import { imageSize } from 'image-size';

export const DEFAULT_WIDTH = 800;

export async function renderDocument(input, opts = {}, hooks = {}) {
  const warnings = [];
  const warn = w => {
    if (typeof w === 'string') w = { code: 'warning', message: w };
    warnings.push(w);
    try { opts.warnings?.(w); } catch { /* user callback */ }
  };
  const html0 = typeof input === 'string' ? input : (input?.html ?? '');
  const html = applyVars(html0, opts.vars);
  const doc = parseHTML(html);
  const width = Math.max(1, Math.round(opts.width || DEFAULT_WIDTH));
  const heightOpt = opts.height === 'auto' || opts.height == null ? 'auto' : Math.max(1, Math.round(opts.height));

  const net = createNet({
    baseDir: opts.baseDir || process.cwd(),
    allowNetwork: !!opts.allowNetwork,
    allowInternal: !!opts.internalAllowInternal,
    warnings: warn,
    timeoutMs: opts.networkTimeoutMs,
  });

  // 1. JS sandbox (before cascade)
  if (opts.js !== false) {
    try {
      const { runScripts } = await import('./js/sandbox.js');
      await runScripts(doc, { ...opts, net, warnings: warn });
    } catch (e) {
      warn({ code: 'js', message: `JS no ejecutado: ${e.message}` });
    }
  }

  // 2. stylesheets (UA + author)
  const mediaCtx = { width, height: heightOpt === 'auto' ? 600 : heightOpt, colorScheme: opts.media?.colorScheme || 'light' };
  const uaDoc = parseHTML(`<html><head><style>${UA_CSS}</style></head><body></body></html>`);
  const uaSheets = await collectSheets(uaDoc, { mediaCtx, warnings: warn, orderOffset: 0 });
  const authorSheets = await collectSheets(doc, { mediaCtx, fetchFn: net.fetch, warnings: warn, orderOffset: 1000000 });
  const sheets = mergeSheets(uaSheets, authorSheets);

  // 3. fonts
  const fm = new FontManager({ warnings: warn, fonts: [] });
  await fm.init();
  for (const ff of sheets.fontFaces) {
    await fm.registerFontFace(ff, net.fetch);
  }
  for (const spec of opts.fonts || []) {
    try { await fm.register({ ...spec, fetchFn: net.fetch }); } catch (e) { warn({ code: 'font', message: e.message }); }
  }

  // 4. cascade
  computeStyles(doc, sheets, { width, height: heightOpt === 'auto' ? 600 : heightOpt, warnings: warn, rootFontSize: 16 });

  // 4b. static render at a given animation time
  if (opts.animate && typeof opts.animate === 'object' && opts.animate.time != null) {
    const { collectAnimations, initOverrideState, applyTime } = await import('./anim/timeline.js');
    const anims = collectAnimations(doc, sheets.keyframes);
    if (anims.length) {
      const { overrides } = applyTime(initOverrideState(anims), Number(opts.animate.time) || 0);
      for (const [el, map] of overrides) for (const [p, v] of Object.entries(map)) el.__s[p] = v;
    }
  }

  // 5. preload images referenced by DOM and computed styles
  const imageCache = new Map();
  await preloadImages(doc, net, warn, imageCache);

  const resolveImage = (url) => {
    if (!url) return null;
    const clean = String(url).trim().replace(/^['"]|['"]$/g, '');
    if (imageCache.has(clean)) return imageCache.get(clean);
    return null;
  };

  // 6. box tree + layout
  const root = buildBoxTree(doc, { width });
  if (!root) throw new Error('HTML sin elemento raíz');
  reparentAbsolute(root, width);
  const ctx = prepareContext(root, {
    width, height: heightOpt === 'auto' ? 600 : heightOpt,
    fm, warnings: warn, resolveImage, doc, opts,
    useTwemoji: !!opts.emoji,
  });
  const layout = layoutDocument(root, { width, height: heightOpt }, fm, ctx);

  // 7. paint + serialize
  const paintCtx = createPaintContext({
    fm, warnings: warn, resolveImage, width: layout.width, height: layout.height, opts,
  });
  const idMap = new WeakMap();
  paintCtx.nextNodeId = (box) => {
    if (box.el && idMap.has(box.el)) return idMap.get(box.el);
    const id = `n${paintCtx.nodeCounter++}`;
    if (box.el) idMap.set(box.el, id);
    return id;
  };
  const scene = buildScene(root, layout.width, layout.height, paintCtx);
  if (opts.background) {
    scene.nodes.unshift({ tag: 'rect', attrs: { x: 0, y: 0, width: layout.width, height: layout.height, fill: opts.background } });
  }
  const svg = sceneToSvg(scene);

  return { svg, width: layout.width, height: layout.height, scene, doc, root, fonts: fm, warnings, net, idMap, sheets, resolveImage, opts };
}

function applyVars(html, vars) {
  if (!vars) return html;
  return html.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (m, k) => {
    const v = vars[k];
    return v == null ? m : String(v);
  });
}

async function preloadImages(doc, net, warn, cache) {
  const urls = new Set();
  walk(doc, node => {
    if (node.type !== 'tag') return;
    if (node.name === 'img') {
      const src = attr(node, 'src');
      if (src) urls.add(src);
      const srcset = attr(node, 'srcset');
      if (srcset) {
        const first = srcset.split(',')[0]?.trim().split(/\s+/)[0];
        if (first) urls.add(first);
      }
    }
  });
  // background images from computed styles
  walk(doc, node => {
    if (node.type !== 'tag' || !node.__s) return;
    const bg = node.__s['background-image'];
    if (bg && bg !== 'none') {
      const re = /url\(\s*['"]?([^'")]+)['"]?\s*\)/g;
      let m;
      while ((m = re.exec(bg))) urls.add(m[1]);
    }
    if (node.name === 'image') {
      const href = attr(node, 'href') || attr(node, 'xlink:href');
      if (href) urls.add(href);
    }
  });
  await Promise.all([...urls].map(async url => {
    try {
      const res = await net.fetch(url);
      if (!res || res.status >= 400) return;
      let dims = null;
      try { const d = imageSize(res.data); if (d) dims = { width: d.width, height: d.height, type: d.type }; } catch { /* not an image */ }
      if (!dims) return;
      const mime = res.contentType || `image/${dims.type || 'png'}`;
      const dataUri = `data:${mime.split(';')[0]};base64,${res.data.toString('base64')}`;
      cache.set(url, { ...dims, dataUri, data: res.data });
    } catch (e) {
      warn({ code: 'image', message: `Imagen no cargada (${url}): ${e.message}` });
    }
  }));
}
