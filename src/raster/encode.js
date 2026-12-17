import { readFileSync } from 'node:fs';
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

export function encodePNG(rgba, width, height) {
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
  const idat = deflateSync(raw, { level: 6 });
  return Buffer.concat([PNG_SIG, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

export function encodeAPNG(frames, width, height, delays) {
  const bufs = frames.map(f => f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength));
  const out = UPNG.encode(bufs, width, height, 0, delays);
  return Buffer.from(out);
}

export function encodeJPEG(rgba, width, height, quality = 90, background = [255, 255, 255]) {
  const rgb = flattenAlpha(rgba, background);
  const out = jpeg.encode({ data: rgb, width, height }, Math.max(1, Math.min(100, quality)));
  return Buffer.from(out.data);
}

export function encodeGIF(frames, width, height, opts = {}) {
  const colors = Math.max(2, Math.min(256, opts.colors || 256));
  const delaysMs = opts.delays || frames.map(() => 50);
  const transparent = !!opts.transparent;
  const gif = GIFEncoder();
  for (let i = 0; i < frames.length; i++) {
    const src = frames[i];
    let data = src;
    if (!transparent) data = flattenAlpha(src, [255, 255, 255]);
    const palette = quantize(data, colors, { format: transparent ? 'rgba4444' : 'rgb565' });
    const index = applyPalette(data, palette, transparent ? 'rgba4444' : 'rgb565');
    // gifenc espera milisegundos y convierte a centésimas al escribir el GCE.
    const delay = Math.max(20, Math.round(delaysMs[i]));
    gif.writeFrame(index, width, height, { palette, delay, transparent: transparent && i === 0, repeat: 0, dispose: 1 });
  }
  gif.finish();
  return Buffer.from(gif.bytes());
}

export function encodeGIFAnim(frames, width, height, delaysMs, opts = {}) {
  const colors = Math.max(2, Math.min(256, opts.colors || 256));
  const gif = GIFEncoder();
  // palette global from sampled frames
  const sample = sampleFrames(frames, 6);
  const merged = new Uint8ClampedArray(sample.length * width * height * 4);
  let off = 0;
  for (const f of sample) { merged.set(f, off); off += f.length; }
  const palette = quantize(merged, colors, { format: 'rgb565' });
  for (let i = 0; i < frames.length; i++) {
    const index = applyPalette(frames[i], palette, 'rgb565');
    const delay = Math.max(20, Math.round(delaysMs[i] || 50));
    gif.writeFrame(index, width, height, { palette, delay, repeat: 0, dispose: 1 });
  }
  gif.finish();
  return Buffer.from(gif.bytes());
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

export async function encodeWEBP(rgba, width, height, quality = 90) {
  let mod;
  try { mod = await initWebP(); } catch (e) {
    throw new Error(`WebP no disponible en este entorno: ${e.message}. Use png/jpeg/gif.`);
  }
  const image = { data: new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength), width, height, colorSpace: 'srgb' };
  const encode = mod.encode || mod.default;
  const out = await encode(image, { quality });
  return Buffer.from(out);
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
