import { existsSync } from 'node:fs';
import { renderDocument } from './pipeline.js';
import { svgToRGBA } from './raster/resvg.js';
import { encodePNG, encodeJPEG, encodeWEBP, encodeGIFAnim, encodeAPNG, flattenAlpha } from './raster/encode.js';
import { search } from './search.js';

const globalFonts = [];

const QUALITY_PRESETS = {
  draft: { scale: 1, quality: 70, pngLevel: 1, webpMethod: 0, gifColors: 128 },
  standard: { scale: 1, quality: 85, pngLevel: 6, webpMethod: 4, gifColors: 256 },
  high: { scale: 2, quality: 92, pngLevel: 7, webpMethod: 5, gifColors: 256 },
  print: { scale: 3, quality: 95, pngLevel: 9, webpMethod: 6, gifColors: 256 },
};

export function registerFont(spec) {
  if (spec?.path && !existsSync(spec.path)) throw new Error(`No existe el archivo de fuente: ${spec.path}`);
  globalFonts.push(spec);
  return spec;
}

function mergeGateway(a, b) {
  if (b === undefined) return a;
  if (b === false) return false;
  if (a === false) return b;
  if (a && typeof a === 'object' && b && typeof b === 'object') return { ...a, ...b };
  return b;
}

function mergeOpts(a, b) {
  return {
    ...a, ...b,
    media: { ...(a.media || {}), ...(b.media || {}) },
    gif: { ...(a.gif || {}), ...(b.gif || {}) },
    svg: { ...(a.svg || {}), ...(b.svg || {}) },
    gateway: mergeGateway(a.gateway, b.gateway),
  };
}

export function createRenderer(defaults = {}) {
  const renderer = {
    async render(input, opts = {}) {
      return render(input, mergeOpts(defaults, opts));
    },
    async renderFrames(input, opts = {}) {
      return renderFrames(input, mergeOpts(defaults, opts));
    },
    async renderDetailed(input, opts = {}) {
      return renderDetailed(input, mergeOpts(defaults, opts));
    },
    async renderAnimation(input, opts = {}) {
      const merged = mergeOpts(defaults, opts);
      if (opts.format == null && defaults.format == null) merged.format = 'gif';
      return renderAnimation(input, merged);
    },
    async registerFont(spec) { return registerFont(spec); },
    async close() { /* no persistent state */ },
  };
  return renderer;
}

export async function render(input, opts = {}) {
  return (await renderInternal(input, opts)).data;
}

export async function renderDetailed(input, opts = {}) {
  const result = await renderInternal(input, opts);
  return {
    data: result.data,
    width: result.format === 'svg' ? result.document.width : result.document.outputWidth,
    height: result.format === 'svg' ? result.document.height : result.document.outputHeight,
    format: result.format,
    warnings: result.document.warnings,
    errors: [],
    fonts: result.document.fonts.faces.map(({ family, weight, style, source }) => ({ family, weight, style, source })),
    frames: result.frameCount,
    timings: result.document.timings,
    resources: result.document.resources,
  };
}

export async function renderAnimation(input, options = {}) {
  if (isFrameSequence(input)) return encodeFrameSequence(input, options);

  const { format = 'gif', fps = 20, duration, loop = 0, timeSource = 'css-and-svg', svg, ...renderOptions } = options;
  if (timeSource !== 'css-and-svg') throw new Error(`timeSource no soportado: ${timeSource}`);
  if (!['gif', 'apng', 'svg'].includes(format)) {
    throw new Error(`Formato de animación no soportado: ${format}`);
  }
  const animate = { fps, loop };
  if (duration != null) animate.duration = duration;
  return render(input, {
    ...renderOptions,
    format,
    animate,
    svg: { ...(svg || {}), animated: format === 'svg' || svg?.animated },
  });
}

function isFrameSequence(input) {
  return Array.isArray(input) || (input && typeof input === 'object' && Array.isArray(input.frames));
}

function encodeFrameSequence(input, options = {}) {
  const sequence = Array.isArray(input) ? null : input;
  const frames = Array.isArray(input) ? input : sequence.frames;
  const format = options.format ?? 'gif';
  if (!['gif', 'apng'].includes(format)) {
    throw new Error(`Las secuencias RGBA no admiten el formato de animación: ${format}`);
  }
  if (frames.length === 0) throw new TypeError('La secuencia de animación debe contener al menos un frame');

  const first = frames[0];
  const width = positiveInteger(options.width ?? sequence?.width ?? first?.width, 'width');
  const height = positiveInteger(options.height ?? sequence?.height ?? first?.height, 'height');
  const maxFrames = options.maxFrames ?? 300;
  if (!Number.isInteger(maxFrames) || maxFrames < 1) throw new RangeError('maxFrames debe ser un entero positivo');
  if (frames.length > maxFrames) throw new RangeError(`La secuencia contiene ${frames.length} frames; el límite es ${maxFrames}`);
  const pixels = width * height;
  if (!Number.isSafeInteger(pixels)) throw new RangeError('Las dimensiones del frame exceden el límite seguro');
  if (options.maxPixels != null) {
    const maxPixels = Number(options.maxPixels);
    if (!Number.isSafeInteger(maxPixels) || maxPixels < 1) throw new RangeError('maxPixels debe ser un entero positivo');
    if (pixels > maxPixels) throw new RangeError(`El frame requiere ${pixels} píxeles; el límite es ${maxPixels}`);
  }

  const rgbaFrames = frames.map((frame, index) => {
    throwIfAborted(options);
    if (!frame || typeof frame !== 'object') throw new TypeError(`Frame ${index} no válido`);
    if (frame.width != null && frame.width !== width || frame.height != null && frame.height !== height) {
      throw new RangeError(`El frame ${index} no coincide con las dimensiones ${width}×${height}`);
    }
    const data = frame.data;
    if (!(data instanceof Uint8Array) && !(data instanceof Uint8ClampedArray) && !(data instanceof ArrayBuffer)) {
      throw new TypeError(`Los datos RGBA del frame ${index} deben ser Uint8Array, Uint8ClampedArray o ArrayBuffer`);
    }
    const rgba = data instanceof ArrayBuffer
      ? new Uint8Array(data)
      : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    if (rgba.byteLength !== pixels * 4) {
      throw new RangeError(`El frame ${index} requiere ${pixels * 4} bytes RGBA; recibió ${rgba.byteLength}`);
    }
    return rgba;
  });
  const fps = Number(options.fps ?? sequence?.fps ?? 20);
  if (!Number.isFinite(fps) || fps <= 0) throw new RangeError('fps debe ser un número positivo');
  const sourceDelays = options.delays ?? sequence?.delays;
  if (sourceDelays != null && (!Array.isArray(sourceDelays) || sourceDelays.length !== frames.length)) {
    throw new RangeError('delays debe tener un valor por cada frame');
  }
  const delays = rgbaFrames.map((_, index) => {
    const frameDelay = frames[index]?.delayMs;
    const delay = sourceDelays?.[index] ?? frameDelay ?? 1000 / fps;
    if (!Number.isFinite(Number(delay)) || Number(delay) < 0) throw new RangeError(`Delay no válido en el frame ${index}`);
    return Number(delay);
  });
  throwIfAborted(options);
  if (format === 'gif') {
    return encodeGIFAnim(rgbaFrames, width, height, delays, { ...(options.gif || {}), loop: options.loop ?? options.gif?.loop ?? 0 });
  }
  return encodeAPNG(rgbaFrames, width, height, delays, options.apng || {});
}

function positiveInteger(value, name) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) throw new RangeError(`${name} debe ser un entero positivo`);
  return number;
}

async function renderInternal(input, opts = {}) {
  const o = prepareQualityOptions({ format: 'png', ...opts });
  const fonts = [...globalFonts, ...(o.fonts || [])];
  const document = await renderDocument(input, { ...o, fonts });
  const operationOpts = { ...o, deadline: o.deadline ?? document.deadline };
  let data;
  let frameCount = null;

  if (o.format === 'svg') {
    if ((o.animate && o.animate !== false && o.svg?.animated) || (o.svg?.animated && !o.animate)) {
      const { buildAnimatedSvg } = await import('./anim/svg-anim.js');
      data = await buildAnimatedSvg(document, o);
    } else data = document.svg;
  } else if (o.format === 'raw') {
    const raster = await svgToRGBA(document.svg, document.width, document.height, document.scale);
    data = { data: raster.data, width: raster.width, height: raster.height };
  } else if (o.format === 'gif' || o.format === 'apng') {
    const anim = await renderFramesWith(document, input, { ...operationOpts, fonts }, document);
    throwIfAborted(operationOpts);
    frameCount = anim.frames.length;
    data = o.format === 'gif'
      ? encodeGIFAnim(anim.frames, anim.width, anim.height, anim.delays, { ...(o.gif || {}), loop: o.animate?.loop ?? o.gif?.loop ?? 0 })
      : encodeAPNG(anim.frames, anim.width, anim.height, anim.delays, o.apng || {});
  } else {
    const scale = document.scale;
    const raster = await svgToRGBA(document.svg, document.width, document.height, scale);
    switch (o.format) {
      case 'png': data = encodePNG(raster.data, raster.width, raster.height, o.png || {}); break;
      case 'jpeg': case 'jpg': data = encodeJPEG(raster.data, raster.width, raster.height, o.quality ?? 90); break;
      case 'webp': data = await encodeWEBP(raster.data, raster.width, raster.height, o.quality ?? 90, o.webp || {}); break;
      default: throw new Error(`Formato no soportado: ${o.format}`);
    }
  }
  throwIfAborted(operationOpts);
  return { data, document, format: o.format === 'jpg' ? 'jpeg' : o.format, frameCount };
}

function prepareQualityOptions(options) {
  const o = { ...options };
  const preset = typeof o.quality === 'string' ? QUALITY_PRESETS[o.quality.toLowerCase()] : null;
  if (typeof o.quality === 'string' && !preset) throw new TypeError(`Perfil de calidad no válido: ${o.quality}`);
  if (!preset) return o;
  if (o.scale == null && o.devicePixelRatio == null && o.outputWidth == null && o.outputHeight == null) o.scale = preset.scale;
  o.quality = preset.quality;
  o.png = { compressionLevel: preset.pngLevel, ...(o.png || {}) };
  o.webp = { method: preset.webpMethod, ...(o.webp || {}) };
  o.gif = { colors: preset.gifColors, ...(o.gif || {}) };
  return o;
}

function throwIfAborted(opts = {}) {
  if (!opts.signal?.aborted && !(opts.deadline && Date.now() >= opts.deadline)) return;
  const error = new Error('Render cancelado');
  error.name = 'AbortError';
  error.code = 'ABORT_ERR';
  error.deadline = true;
  throw error;
}

export async function renderFrames(input, opts = {}) {
  const prepared = prepareQualityOptions(opts);
  const result = await renderDocument(input, { ...prepared, format: 'raw', animate: prepared.animate ?? true }, { frames: true });
  const anim = await renderFramesWith(result, input, { ...prepared, scale: result.scale }, result);
  return {
    ...anim,
    frames: anim.frames.map((data, i) => ({
      data,
      width: anim.width,
      height: anim.height,
      timeMs: anim.fps ? Math.round((i * 1000) / anim.fps) : 0,
    })),
  };
}

async function renderFramesWith(result, input, opts, baseResult) {
  const { renderAnimatedFrames } = await import('./anim/frames.js');
  return renderAnimatedFrames(result, input, opts);
}

export async function serve(opts = {}) {
  const { serve } = await import('./server.js');
  return serve(opts);
}

export { search };
export { renderDocument } from './pipeline.js';
export { FontManager } from './fonts.js';
export { createRenderPool, defaultPoolSize } from './worker-pool.js';
export default { render, renderFrames, renderDetailed, renderAnimation, createRenderer, registerFont, serve, search };
