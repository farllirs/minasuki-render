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
import { performance } from 'node:perf_hooks';

export const DEFAULT_WIDTH = 800;
const DIMENSION_PRESETS = {
  'social-card': [1200, 630], presentation: [1920, 1080], avatar: [512, 512],
  banner: [1500, 500], document: [1240, 1754],
};

export async function renderDocument(input, opts = {}, hooks = {}) {
  validateRenderOptions(opts);
  const profile = !!(opts.profile || process.env.MINASUKI_PROFILE);
  const timings = profile ? {} : null;
  let lastMark = profile ? performance.now() : 0;
  const mark = name => {
    if (!profile) return;
    const now = performance.now();
    timings[name] = Math.round((now - lastMark) * 10) / 10;
    lastMark = now;
  };
  const warnings = [];
  const warn = w => {
    if (typeof w === 'string') w = { code: 'warning', message: w };
    warnings.push(w);
    try { opts.warnings?.(w); } catch { /* user callback */ }
  };
  const html0 = typeof input === 'string' ? input : (input?.html ?? '');
  const html = applyVars(html0, opts.vars);
  const doc = parseHTML(html);
  validateSvgMarkup(html, doc, warn);
  mark('parse');
  const dimensions = DIMENSION_PRESETS[opts.preset];
  const widthInput = opts.width ?? dimensions?.[0] ?? DEFAULT_WIDTH;
  const heightInput = opts.height ?? dimensions?.[1] ?? 'auto';
  const width = Math.max(1, Math.round(widthInput));
  const heightOpt = heightInput === 'auto' ? 'auto' : Math.max(1, Math.round(heightInput));

  const signal = opts.signal;
  const deadline = opts.deadline ?? (opts.timeoutMs ? Date.now() + opts.timeoutMs : null);
  const checkpoint = () => {
    if (signal?.aborted || (deadline && Date.now() >= deadline)) {
      const err = new Error('Render cancelado');
      err.name = 'AbortError';
      err.code = 'ABORT_ERR';
      err.deadline = true;
      throw err;
    }
  };
  const net = createNet({
    baseDir: opts.baseDir || process.cwd(),
    allowNetwork: !!opts.allowNetwork,
    allowInternal: !!opts.allowInternal,
    gateway: opts.gateway,
    warnings: warn,
    timeoutMs: opts.networkTimeoutMs,
    signal,
  });
  checkpoint();

  // 1. JS sandbox (before cascade)
  if (opts.js !== false) {
    try {
      const { runScripts } = await import('./js/sandbox.js');
      await runScripts(doc, { ...opts, net, warnings: warn });
    } catch (e) {
      warn({ code: 'js', message: `JS no ejecutado: ${e.message}` });
    }
  }

  checkpoint();
  mark('js');
  // 2. stylesheets (UA + author)
  const mediaCtx = { width, height: heightOpt === 'auto' ? 600 : heightOpt, colorScheme: opts.media?.colorScheme || 'light' };
  const uaSheets = await getUaSheets(mediaCtx);
  const authorSheets = await collectSheets(doc, { mediaCtx, fetchFn: net.fetch, warnings: warn, orderOffset: 1000000 });
  const sheets = mergeSheets(uaSheets, authorSheets);
  mark('css');

  checkpoint();
  // 3. fonts
  const fm = new FontManager({ warnings: warn, fonts: [] });
  await fm.init();
  for (const ff of sheets.fontFaces) {
    await fm.registerFontFace(ff, net.fetch);
  }
  for (const spec of opts.fonts || []) {
    try { await fm.register({ ...spec, fetchFn: net.fetch }); } catch (e) {
      if (spec.required) throw e;
      warn({ code: 'font', family: spec.name || spec.family, source: spec.path || spec.url, message: e.message });
    }
  }
  mark('fonts');

  checkpoint();
  // 4. cascade
  computeStyles(doc, sheets, { width, height: heightOpt === 'auto' ? 600 : heightOpt, warnings: warn, rootFontSize: 16, vars: opts.vars });
  mark('cascade');

  // 4b. static render at a given animation time
  if (opts.animate && typeof opts.animate === 'object' && opts.animate.time != null) {
    const { collectAnimations, initOverrideState, applyTime } = await import('./anim/timeline.js');
    const anims = collectAnimations(doc, sheets.keyframes);
    if (anims.length) {
      const { overrides } = applyTime(initOverrideState(anims), Number(opts.animate.time) || 0);
      for (const [el, map] of overrides) {
        el.__animOverrides = { ...(el.__animOverrides || {}), ...map };
        for (const [p, v] of Object.entries(map)) el.__s[p] = v;
      }
    }
  }

  checkpoint();
  // 5. preload images referenced by DOM and computed styles
  const imageCache = new Map();
  await preloadImages(doc, net, warn, imageCache);
  checkpoint();
  mark('preload');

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
  let scale = Number(opts.devicePixelRatio ?? opts.scale ?? 1);
  const requestedScales = [];
  if (opts.outputWidth != null) requestedScales.push(Number(opts.outputWidth) / layout.width);
  if (opts.outputHeight != null) requestedScales.push(Number(opts.outputHeight) / layout.height);
  if (requestedScales.length) {
    if (requestedScales.some(value => Math.abs(value - requestedScales[0]) > 0.001)) {
      throw new TypeError('outputWidth y outputHeight deben conservar la proporción del viewport');
    }
    if ((opts.scale != null || opts.devicePixelRatio != null) && Math.abs(scale - requestedScales[0]) > 0.001) {
      throw new TypeError('scale/devicePixelRatio no coincide con las dimensiones de salida solicitadas');
    }
    scale = requestedScales[0];
  }
  const outputWidth = Math.round(layout.width * scale);
  const outputHeight = Math.round(layout.height * scale);
  if (scale === 1 && (layout.width >= 2000 || layout.height >= 1500)) {
    warn({ code: 'resolution-scale', message: 'El viewport es grande y scale=1; considera devicePixelRatio o un perfil de mayor calidad' });
  }
  const pixelLimit = opts.maxPixels;
  const rasterPixels = outputWidth * outputHeight;
  if (pixelLimit != null && rasterPixels > Number(pixelLimit)) throw new RangeError(`La salida requiere ${rasterPixels} píxeles; el límite es ${pixelLimit}`);
  checkpoint();
  mark('layout');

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
  const canvasBackground = getCanvasBackground(doc, opts.background);
  if (canvasBackground) {
    scene.nodes.unshift({ tag: 'rect', attrs: { x: 0, y: 0, width: layout.width, height: layout.height, fill: canvasBackground } });
  }
  const svg = sceneToSvg(scene);
  checkpoint();
  mark('paint+svg');

  if (opts.strict) {
    const blockingWarnings = warnings.filter(item => item.code !== 'font-loaded');
    if (blockingWarnings.length) {
      const error = new Error(`Render estricto cancelado: ${blockingWarnings.length} advertencia(s)`);
      error.name = 'RenderWarningError';
      error.code = 'STRICT_RENDER_WARNINGS';
      error.warnings = blockingWarnings;
      throw error;
    }
  }
  const resources = [...imageCache.entries()].map(([url, image]) => ({ url, type: 'image', width: image.width, height: image.height }));
  return { svg, width: layout.width, height: layout.height, scale, outputWidth, outputHeight, scene, canvasBackground, doc, root, fonts: fm, warnings, net, idMap, sheets, resolveImage, opts, timings, resources, deadline };
}

const uaSheetCache = new Map();
const UA_SHEET_CACHE_LIMIT = 20;

function getUaSheets(mediaCtx) {
  const key = `${mediaCtx.width}|${mediaCtx.height}|${mediaCtx.colorScheme}`;
  let pending = uaSheetCache.get(key);
  if (!pending) {
    pending = (async () => {
      const uaDoc = parseHTML(`<html><head><style>${UA_CSS}</style></head><body></body></html>`);
      return collectSheets(uaDoc, { mediaCtx, warnings: () => {}, orderOffset: 0 });
    })();
    uaSheetCache.set(key, pending);
    if (uaSheetCache.size > UA_SHEET_CACHE_LIMIT) uaSheetCache.delete(uaSheetCache.keys().next().value);
  }
  return pending;
}

function getCanvasBackground(doc, override) {
  if (override) return override;
  const htmlStyle = getDocumentElement(doc)?.__s || {};
  const bodyStyle = getBody(doc)?.__s || {};
  const htmlHasBackground = (htmlStyle['background-image'] && htmlStyle['background-image'] !== 'none')
    || (htmlStyle['background-color'] && htmlStyle['background-color'] !== 'transparent' && htmlStyle['background-color'] !== 'rgba(0,0,0,0)');
  if (htmlHasBackground) return null;
  const color = bodyStyle['background-color'];
  return color && color !== 'transparent' && color !== 'rgba(0,0,0,0)' ? color : null;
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

function validateRenderOptions(opts) {
  for (const key of ['width', 'height']) {
    const value = opts[key];
    if (value == null || (key === 'height' && value === 'auto')) continue;
    if (!Number.isFinite(Number(value)) || Number(value) <= 0) {
      throw new TypeError(`${key} debe ser un número finito mayor que cero`);
    }
  }
  if (opts.scale != null && (!Number.isFinite(Number(opts.scale)) || Number(opts.scale) <= 0)) {
    throw new TypeError('scale debe ser un número finito mayor que cero');
  }
  if (opts.devicePixelRatio != null && (!Number.isFinite(Number(opts.devicePixelRatio)) || Number(opts.devicePixelRatio) <= 0)) {
    throw new TypeError('devicePixelRatio debe ser un número finito mayor que cero');
  }
  if (opts.scale != null && opts.devicePixelRatio != null && Number(opts.scale) !== Number(opts.devicePixelRatio)) {
    throw new TypeError('scale y devicePixelRatio no pueden tener valores distintos');
  }
  for (const key of ['outputWidth', 'outputHeight']) {
    if (opts[key] != null && (!Number.isSafeInteger(Number(opts[key])) || Number(opts[key]) <= 0)) {
      throw new TypeError(`${key} debe ser un entero positivo`);
    }
  }
  if (opts.preset != null && !DIMENSION_PRESETS[opts.preset]) {
    throw new TypeError(`Preset de dimensiones no válido: ${opts.preset}`);
  }
  if (opts.timeoutMs != null && (!Number.isFinite(Number(opts.timeoutMs)) || Number(opts.timeoutMs) <= 0)) {
    throw new TypeError('timeoutMs debe ser un número finito mayor que cero');
  }
  for (const key of ['maxPixels', 'maxFrames']) {
    const value = opts[key];
    if (value != null && (!Number.isSafeInteger(Number(value)) || Number(value) <= 0)) {
      throw new TypeError(`${key} debe ser un entero positivo`);
    }
  }
  const compression = opts.png?.compressionLevel;
  if (compression != null && (!Number.isInteger(Number(compression)) || Number(compression) < 0 || Number(compression) > 9)) {
    throw new TypeError('png.compressionLevel debe ser un entero de 0 a 9');
  }
  const webp = opts.webp || {};
  if (webp.method != null && (!Number.isInteger(Number(webp.method)) || Number(webp.method) < 0 || Number(webp.method) > 6)) {
    throw new TypeError('webp.method debe ser un entero de 0 a 6');
  }
  if (webp.nearLossless != null && (!Number.isFinite(Number(webp.nearLossless)) || Number(webp.nearLossless) < 0 || Number(webp.nearLossless) > 100)) {
    throw new TypeError('webp.nearLossless debe estar entre 0 y 100');
  }
  const apngColors = opts.apng?.colors;
  if (apngColors != null && (!Number.isInteger(Number(apngColors)) || (Number(apngColors) !== 0 && (Number(apngColors) < 2 || Number(apngColors) > 256)))) {
    throw new TypeError('apng.colors debe ser 0 o un entero de 2 a 256');
  }
  if (opts.animate && typeof opts.animate === 'object') {
    const { fps, duration, loop, time } = opts.animate;
    if (fps != null && (!Number.isFinite(Number(fps)) || Number(fps) <= 0 || Number(fps) > 60)) {
      throw new TypeError('animate.fps debe estar entre 0 y 60');
    }
    if (duration != null && (!Number.isFinite(Number(duration)) || Number(duration) <= 0 || Number(duration) > 60)) {
      throw new TypeError('animate.duration debe estar entre 0 y 60');
    }
    if (loop != null && (!Number.isInteger(Number(loop)) || Number(loop) < -1)) {
      throw new TypeError('animate.loop debe ser -1 o un entero no negativo');
    }
    if (time != null && !Number.isFinite(Number(time))) {
      throw new TypeError('animate.time debe ser un número finito');
    }
  }
}


function validateSvgMarkup(source, doc, warn) {
  const svgOpenings = [...String(source).matchAll(/<svg\b([^>]*)>/gi)];
  const unclosed = svgOpenings.filter(match => !/\/\s*$/.test(match[1]) && !String(source).slice(match.index + match[0].length).match(/<\/svg\s*>/i));
  if (unclosed.length) warn({ code: 'invalid-svg', message: 'SVG incompleto: falta una etiqueta </svg> de cierre' });

  const ids = new Set();
  walk(doc, node => {
    if (node.type === 'tag' && node.attribs?.id) ids.add(node.attribs.id);
  });
  walk(doc, node => {
    if (node.type !== 'tag') return;
    for (const [name, value] of Object.entries(node.attribs || {})) {
      for (const match of String(value).matchAll(/url\(\s*['\"]?#([^)'\"]+)['\"]?\s*\)/gi)) {
        if (!ids.has(match[1])) warn({ code: 'svg-reference', message: `<${node.name}> ${name} refiere a #${match[1]}, que no existe` });
      }
    }
  });
}
