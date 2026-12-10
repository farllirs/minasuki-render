import test from 'node:test';
import assert from 'node:assert/strict';
import { render } from '../../src/index.js';

const HTML = '<html><body style="margin:0;background:#3366cc"><h1 style="color:#fff;margin:0">Hola</h1></body></html>';
const OPTS = { width: 120, height: 60, warnings: () => {} };

test('PNG tiene firma y dimensiones', async () => {
  const out = await render(HTML, { ...OPTS, format: 'png' });
  assert.ok(Buffer.isBuffer(out));
  assert.equal(out.subarray(0, 4).toString('hex'), '89504e47');
  assert.equal(out.readUInt32BE(16), 120);
  assert.equal(out.readUInt32BE(20), 60);
});

test('JPEG empieza con SOI y termina con EOI', async () => {
  const out = await render(HTML, { ...OPTS, format: 'jpeg' });
  assert.equal(out.subarray(0, 2).toString('hex'), 'ffd8');
  assert.equal(out.subarray(out.length - 2).toString('hex'), 'ffd9');
});

test('GIF animado lleva cabecera GIF89a', async () => {
  const html = '<html><body style="margin:0"><div style="width:40px;height:40px;background:#f00;animation:m 1s linear infinite alternate"></div><style>@keyframes m{from{opacity:0}to{opacity:1}}</style></body></html>';
  const out = await render(html, { width: 60, height: 60, format: 'gif', animate: { fps: 5, duration: 0.4 }, warnings: () => {} });
  assert.equal(out.subarray(0, 6).toString('latin1'), 'GIF89a');
});

test('APNG se detecta como PNG animado', async () => {
  const html = '<html><body style="margin:0"><div style="width:40px;height:40px;background:#0f0;animation:m 1s linear infinite alternate"></div><style>@keyframes m{from{opacity:0}to{opacity:1}}</style></body></html>';
  const out = await render(html, { width: 60, height: 60, format: 'apng', animate: { fps: 5, duration: 0.4 }, warnings: () => {} });
  assert.equal(out.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.ok(out.includes(Buffer.from('acTL')), 'contiene chunk acTL');
});

test('SVG devuelve string con <svg>', async () => {
  const out = await render(HTML, { ...OPTS, format: 'svg' });
  assert.equal(typeof out, 'string');
  assert.ok(out.trimStart().startsWith('<svg'));
});

test('raw devuelve RGBA del tamaño pedido', async () => {
  const out = await render(HTML, { ...OPTS, format: 'raw', scale: 2 });
  assert.equal(out.width, 240);
  assert.equal(out.height, 120);
  assert.equal(out.data.length, 240 * 120 * 4);
});

test('WebP produce RIFF/WEBP', async () => {
  const out = await render(HTML, { ...OPTS, format: 'webp', quality: 80 });
  assert.equal(out.subarray(0, 4).toString('latin1'), 'RIFF');
  assert.equal(out.subarray(8, 12).toString('latin1'), 'WEBP');
});
