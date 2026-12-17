import { renderDocument } from './pipeline.js';
import { svgToRGBA } from './raster/resvg.js';
import { encodePNG, encodeJPEG, encodeWEBP, encodeGIFAnim, encodeAPNG, flattenAlpha } from './raster/encode.js';
import { search } from './search.js';

const globalFonts = [];

export function registerFont(spec) {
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
    async registerFont(spec) { return registerFont(spec); },
    async close() { /* no persistent state */ },
  };
  return renderer;
}

export async function render(input, opts = {}) {
  const o = { format: 'png', ...opts };
  const fonts = [...globalFonts, ...(o.fonts || [])];
  const result = await renderDocument(input, { ...o, fonts });

  if (o.format === 'svg') {
    if ((o.animate && o.animate !== false && o.svg?.animated) || (o.svg?.animated && !o.animate)) {
      const { buildAnimatedSvg } = await import('./anim/svg-anim.js');
      return buildAnimatedSvg(result, o);
    }
    return result.svg;
  }
  if (o.format === 'raw') return { data: (await svgToRGBA(result.svg, result.width, result.height, o.scale ?? 1)).data, width: Math.round(result.width * (o.scale ?? 1)), height: Math.round(result.height * (o.scale ?? 1)) };

  if (o.format === 'gif' || o.format === 'apng') {
    const anim = await renderFramesWith(result, input, { ...o, fonts }, result);
    return o.format === 'gif'
      ? encodeGIFAnim(anim.frames, anim.width, anim.height, anim.delays, o.gif || {})
      : encodeAPNG(anim.frames, anim.width, anim.height, anim.delays);
  }

  const scale = o.scale ?? 1;
  const { data, width, height } = await svgToRGBA(result.svg, result.width, result.height, scale);
  switch (o.format) {
    case 'png': return encodePNG(data, width, height);
    case 'jpeg': case 'jpg': return encodeJPEG(data, width, height, o.quality ?? 90);
    case 'webp': return encodeWEBP(data, width, height, o.quality ?? 90);
    default: throw new Error(`Formato no soportado: ${o.format}`);
  }
}

export async function renderFrames(input, opts = {}) {
  const result = await renderDocument(input, { ...opts, format: 'raw', animate: opts.animate ?? true }, { frames: true });
  const anim = await renderFramesWith(result, input, opts, result);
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
export default { render, renderFrames, createRenderer, registerFont, serve, search };
