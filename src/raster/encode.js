import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import UPNG from 'upng-js';
import jpeg from 'jpeg-js';
import gifenc from 'gifenc';

const { GIFEncoder, quantize, applyPalette } = gifenc;

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const out = Buffer.allocUnsafe(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function encodePNG(rgba, width, height, opts = {}) {
  const src = rgba instanceof Buffer ? rgba : Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  const stride = width * 4;
  const raw = Buffer.allocUnsafe((stride + 1) * height);
  if (src.length !== stride * height) throw new Error('encodePNG: datos RGBA con tamaño incorrecto');
  for (let y = 0; y < height; y++) {
    const off = y * (stride + 1);
    raw[off] = 0; // filtro None: rápido y compatible
    src.copy(raw, off + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const level = opts.compressionLevel == null ? 6 : Math.max(0, Math.min(9, Number(opts.compressionLevel)));
  const idat = deflateSync(raw, { level });
  return Buffer.concat([PNG_SIG, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

export function encodeAPNG(frames, width, height, delays, opts = {}) {
  const sequence = collapseFrames(frames, delays);
  const bufs = sequence.frames.map(f => f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength));
  const out = UPNG.encode(bufs, width, height, opts.colors ?? 0, sequence.delays);
  return Buffer.from(out);
}

export function encodeJPEG(rgba, width, height, quality = 90, background = [255, 255, 255]) {
  const rgb = flattenAlpha(rgba, background);
  const opaque = Buffer.allocUnsafe(width * height * 4);
  for (let src = 0, dst = 0; src < rgb.length; src += 3, dst += 4) {
    opaque[dst] = rgb[src];
    opaque[dst + 1] = rgb[src + 1];
    opaque[dst + 2] = rgb[src + 2];
    opaque[dst + 3] = 255;
  }
  const out = jpeg.encode({ data: opaque, width, height }, Math.max(1, Math.min(100, quality)));
  return Buffer.from(out.data);
}

export function encodeGIF(frames, width, height, opts = {}) {
  const colors = Math.max(2, Math.min(256, opts.colors || 256));
  const delaysMs = opts.delays || frames.map(() => 50);
  const transparent = !!opts.transparent;
  const sequence = collapseFrames(frames, delaysMs);
  const gif = GIFEncoder();
  const encoded = prepareGifFrames(sequence.frames, colors, transparent);
  for (let i = 0; i < sequence.frames.length; i++) {
    const delay = Math.max(20, Math.round(sequence.delays[i]));
    gif.writeFrame(encoded.indexes[i], width, height, {
      palette: encoded.palette, delay, transparent: encoded.transparent,
      transparentIndex: 0, repeat: opts.loop ?? 0, dispose: encoded.transparent ? 2 : 1,
    });
  }
  gif.finish();
  return Buffer.from(gif.bytes());
}

export function encodeGIFAnim(frames, width, height, delaysMs, opts = {}) {
  const colors = Math.max(2, Math.min(256, opts.colors || 256));
  const gif = GIFEncoder();
  const transparent = opts.transparent == null ? frames.some(frameHasTransparentPixel) : !!opts.transparent;
  const sequence = collapseFrames(frames, delaysMs);
  const encoded = prepareGifFrames(sequence.frames, colors, transparent);
  for (let i = 0; i < sequence.frames.length; i++) {
    const delay = Math.max(20, Math.round(sequence.delays[i] || 50));
    gif.writeFrame(encoded.indexes[i], width, height, {
      palette: encoded.palette, delay, transparent: encoded.transparent,
      transparentIndex: 0, repeat: opts.loop ?? 0, dispose: encoded.transparent ? 2 : 1,
    });
  }
  gif.finish();
  return Buffer.from(gif.bytes());
}

function frameHasTransparentPixel(frame) {
  for (let i = 3; i < frame.length; i += 4) if (frame[i] < 128) return true;
  return false;
}

function prepareGifFrames(frames, colors, transparent) {
  const maxOpaqueColors = transparent ? colors - 1 : colors;
  const sample = sampleFrames(frames, 6);
  const merged = new Uint8ClampedArray(sample.length * (sample[0]?.length || 0));
  let offset = 0;
  for (const frame of sample) {
    const rgba = Uint8ClampedArray.from(frame);
    for (let i = 0; i < rgba.length; i += 4) {
      if (transparent && rgba[i + 3] < 128) {
        rgba[i] = 0; rgba[i + 1] = 0; rgba[i + 2] = 0;
      } else if (!transparent && rgba[i + 3] < 255) {
        const alpha = rgba[i + 3] / 255;
        rgba[i] = Math.round(rgba[i] * alpha + 255 * (1 - alpha));
        rgba[i + 1] = Math.round(rgba[i + 1] * alpha + 255 * (1 - alpha));
        rgba[i + 2] = Math.round(rgba[i + 2] * alpha + 255 * (1 - alpha));
      }
      rgba[i + 3] = 255;
    }
    merged.set(rgba, offset);
    offset += rgba.length;
  }
  const opaquePalette = quantize(merged, Math.max(2, maxOpaqueColors), { format: 'rgb565' });
  const palette = transparent ? [[0, 0, 0], ...opaquePalette].slice(0, colors) : opaquePalette;
  const indexes = frames.map(frame => {
    const rgba = Uint8ClampedArray.from(frame);
    for (let i = 0; i < rgba.length; i += 4) {
      const alpha = rgba[i + 3] / 255;
      const clear = transparent && rgba[i + 3] < 128;
      if (clear) { rgba[i] = 0; rgba[i + 1] = 0; rgba[i + 2] = 0; }
      else if (!transparent && rgba[i + 3] < 255) {
        rgba[i] = Math.round(rgba[i] * alpha + 255 * (1 - alpha));
        rgba[i + 1] = Math.round(rgba[i + 1] * alpha + 255 * (1 - alpha));
        rgba[i + 2] = Math.round(rgba[i + 2] * alpha + 255 * (1 - alpha));
      }
      rgba[i + 3] = 255;
    }
    const indices = applyPalette(rgba, transparent ? palette.slice(1) : palette, 'rgb565');
    if (transparent) for (let i = 0; i < indices.length; i++) indices[i] = frame[i * 4 + 3] < 128 ? 0 : indices[i] + 1;
    return indices;
  });
  return { palette, indexes, transparent };
}

let webpReady = null;
const require = createRequire(import.meta.url);

async function initWebP() {
  if (webpReady) return webpReady;
  webpReady = (async () => {
    const mod = await import('@jsquash/webp/encode.js');
    const dir = path.dirname(require.resolve('@jsquash/webp/package.json'));
    let wasm;
    try {
      wasm = await WebAssembly.compile(readFileSync(path.join(dir, 'codec/enc/webp_enc_simd.wasm')));
    } catch {
      wasm = await WebAssembly.compile(readFileSync(path.join(dir, 'codec/enc/webp_enc.wasm')));
    }
    await mod.init(wasm);
    return mod;
  })();
  return webpReady;
}

export async function encodeWEBP(rgba, width, height, quality = 90, opts = {}) {
  let mod;
  try { mod = await initWebP(); } catch (e) {
    throw new Error(`WebP no disponible en este entorno: ${e.message}. Use png/jpeg/gif.`);
  }
  const image = { data: new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength), width, height, colorSpace: 'srgb' };
  const encode = mod.encode || mod.default;
  const encodeOptions = { quality };
  if (opts.lossless != null) encodeOptions.lossless = opts.lossless ? 1 : 0;
  if (opts.method != null) encodeOptions.method = Number(opts.method);
  if (opts.nearLossless != null) encodeOptions.near_lossless = Number(opts.nearLossless);
  if (opts.exact != null) encodeOptions.exact = opts.exact ? 1 : 0;
  const out = await encode(image, encodeOptions);
  return Buffer.from(out);
}

function collapseFrames(frames, delays = []) {
  const compactFrames = [];
  const compactDelays = [];
  let lastHash = null;
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    const hash = createHash('sha1').update(Buffer.from(frame.buffer, frame.byteOffset, frame.byteLength)).digest('hex');
    const delay = Math.max(0, Number(delays[i] ?? 50));
    if (hash === lastHash) compactDelays[compactDelays.length - 1] += delay;
    else {
      compactFrames.push(frame);
      compactDelays.push(delay);
      lastHash = hash;
    }
  }
  return { frames: compactFrames, delays: compactDelays };
}

function sampleFrames(frames, max) {
  if (frames.length <= max) return frames;
  const out = [];
  for (let i = 0; i < max; i++) out.push(frames[Math.floor(i * frames.length / max)]);
  return out;
}

export function flattenAlpha(rgba, bg) {
  const out = new Uint8Array(rgba.length / 4 * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3] / 255;
    out[j++] = Math.round(rgba[i] * a + bg[0] * (1 - a));
    out[j++] = Math.round(rgba[i + 1] * a + bg[1] * (1 - a));
    out[j++] = Math.round(rgba[i + 2] * a + bg[2] * (1 - a));
  }
  return out;
}
