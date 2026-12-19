import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { compress } from 'wawoff2';
import { createRenderer, render, renderAnimation, renderDetailed, renderFrames } from '../../src/index.js';
import { FontManager } from '../../src/fonts.js';
import { encodeGIFAnim } from '../../src/raster/encode.js';

const require = createRequire(import.meta.url);
const quiet = { warnings: () => {} };
const html = '<div style="width:20px;height:10px;background:#247">ok</div>';
const animated = '<style>@keyframes pulse{from{opacity:0}to{opacity:1}}</style><div style="width:12px;height:12px;background:red;animation:pulse 1s linear infinite alternate"></div>';

test('renderDetailed reports output raster dimensions and loaded font metadata', async () => {
  const result = await renderDetailed('<div style="font-family:Bangers">Hi</div>', {
    width: 40, height: 20, outputWidth: 80, outputHeight: 40, format: 'png', profile: true, ...quiet,
  });
  assert.equal(result.width, 80);
  assert.equal(result.height, 40);
  assert.equal(result.format, 'png');
  assert.ok(Buffer.isBuffer(result.data));
  assert.ok(result.fonts.some(face => face.family === 'Bangers'));
  assert.deepEqual(result.errors, []);
  assert.ok(Array.isArray(result.warnings));
  assert.ok(result.timings && typeof result.timings.parse === 'number');
});

test('quality profiles, dimension presets, and output ratio are applied or rejected', async () => {
  const high = await renderDetailed(html, { width: 20, height: 10, quality: 'high', ...quiet });
  assert.equal(high.width, 40);
  assert.equal(high.height, 20);
  for (const [quality, scale] of [['draft', 1], ['standard', 1], ['print', 3]]) {
    const result = await renderDetailed(html, { width: 20, height: 10, quality, ...quiet });
    assert.equal(result.width, 20 * scale, `${quality} width`);
    assert.equal(result.height, 10 * scale, `${quality} height`);
  }
  const avatar = await renderDetailed(html, { preset: 'avatar', format: 'svg', ...quiet });
  assert.equal(avatar.width, 512);
  assert.equal(avatar.height, 512);
  await assert.rejects(render(html, { width: 20, height: 10, outputWidth: 80, outputHeight: 30, ...quiet }), /proporción/);
  await assert.rejects(render(html, { width: 20, height: 10, quality: 'ultra', ...quiet }), /Perfil de calidad/);
});

test('maxPixels and maxFrames reject expensive requests before encoding', async () => {
  await assert.rejects(render(html, { width: 20, height: 10, scale: 2, maxPixels: 100, ...quiet }), /límite/);
  await assert.rejects(renderFrames(animated, { width: 20, height: 20, animate: { fps: 10, duration: 1 }, maxFrames: 5, ...quiet }), /límite/);
  await assert.rejects(render(html, { width: 20, height: 10, animate: { fps: 0 }, ...quiet }), /fps/);
});

test('renderAnimation exports APNG and animated SVG; renderer defaults retain format', async () => {
  const apng = await renderAnimation(animated, { width: 24, height: 24, fps: 4, duration: 0.5, format: 'apng', ...quiet });
  assert.ok(Buffer.isBuffer(apng));
  assert.ok(apng.includes(Buffer.from('acTL')));
  const svg = await renderAnimation(animated, { width: 24, height: 24, duration: 0.5, format: 'svg', ...quiet });
  assert.equal(typeof svg, 'string');
  assert.match(svg, /@keyframes/);
  const renderer = createRenderer({ width: 24, height: 24, format: 'apng', animate: { fps: 4, duration: 0.5 }, ...quiet });
  const fromDefaults = await renderer.renderAnimation(animated);
  assert.ok(fromDefaults.includes(Buffer.from('acTL')));
  const cjs = require('../../cjs/index.cjs');
  const cjsRenderer = cjs.createRenderer({ width: 24, height: 24, format: 'apng', animate: { fps: 4, duration: 0.5 }, ...quiet });
  const cjsOutput = await cjsRenderer.renderAnimation(animated);
  assert.ok(cjsOutput.includes(Buffer.from('acTL')));
});

test('GIF marks transparency and merges identical adjacent frames with accumulated delay', () => {
  const clear = new Uint8Array([0, 0, 0, 0]);
  const gif = encodeGIFAnim([clear, clear], 1, 1, [40, 60]);
  const marker = Buffer.from([0x21, 0xf9, 0x04]);
  const offsets = [];
  for (let i = 0; (i = gif.indexOf(marker, i)) !== -1; i += marker.length) offsets.push(i);
  assert.equal(offsets.length, 1, 'frames iguales se consolidan');
  assert.ok(gif[offsets[0] + 3] & 1, 'GCE activa transparencia');
  assert.equal(gif[offsets[0] + 6], 0, 'índice transparente reservado');
  assert.equal(gif.readUInt16LE(offsets[0] + 4), 10, 'delay acumulado de 100 ms');
});

test('FontManager descomprime y registra una fuente WOFF2 requerida', async () => {
  const ttf = await readFile(new URL('../../fonts/Bangers-Regular.ttf', import.meta.url));
  const woff2 = await compress(ttf);
  const warnings = [];
  const manager = new FontManager({ warnings: warning => warnings.push(warning) });
  const face = await manager.register({ name: 'BangersWOFF2', data: woff2, required: true });
  assert.equal(face.family, 'BangersWOFF2');
  assert.ok(warnings.some(warning => warning.code === 'font-loaded'));
  const remote = new FontManager({ warnings: warning => warnings.push(warning) });
  await remote.registerFontFace({ family: 'Remote Bangers', weight: 400, style: 'normal', srcs: [{ url: 'https://fonts.example.test/bangers.woff2', format: 'woff2' }] }, async () => ({ status: 200, contentType: 'font/woff2', data: woff2 }));
  assert.ok(remote.faces.some(item => item.family === 'Remote Bangers'));
});


test('SMIL inline SVG genera frames rasterizados distintos', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect x="0" y="8" width="8" height="8" fill="red"><animate attributeName="x" from="0" to="20" dur="1s" repeatCount="indefinite"/></rect></svg>';
  const result = await renderFrames(svg, { width: 32, height: 32, animate: { fps: 4, duration: 1 }, ...quiet });
  const hashes = result.frames.map(frame => createHash('sha1').update(frame.data).digest('hex'));
  assert.equal(hashes.length, 4);
  assert.ok(new Set(hashes).size > 1, 'el atributo SMIL debe mover el rectángulo entre frames');
});

test('CSS animation en SVG inline genera frames rasterizados distintos', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><style>@keyframes move{from{transform:translateX(0px)}to{transform:translateX(18px)}}</style><rect x="0" y="8" width="8" height="8" fill="red" style="animation:move 1s linear infinite"/></svg>';
  const result = await renderFrames(svg, { width: 32, height: 32, animate: { fps: 4, duration: 1 }, ...quiet });
  const hashes = result.frames.map(frame => createHash('sha1').update(frame.data).digest('hex'));
  assert.equal(hashes.length, 4);
  assert.ok(new Set(hashes).size > 1, 'la transformación CSS debe cambiar los frames');
});

test('diagnósticos SVG aparecen en renderDetailed y strict los convierte en error', async () => {
  const invalid = '<svg width="12" height="12"><rect fill="url(#missing)" width="8" height="8"></svg>';
  const detailed = await renderDetailed(invalid, { width: 12, height: 12, format: 'svg', ...quiet });
  assert.ok(detailed.warnings.some(warning => warning.code === 'svg-reference'));
  await assert.rejects(
    render(invalid, { width: 12, height: 12, strict: true, ...quiet }),
    error => error.code === 'STRICT_RENDER_WARNINGS' && error.warnings.some(warning => warning.code === 'svg-reference'),
  );
  await assert.rejects(render(html, { width: 0, height: 10, ...quiet }), /width/);
});
