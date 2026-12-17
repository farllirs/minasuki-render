import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeGIFAnim } from '../../src/raster/encode.js';
import { renderFrames } from '../../src/index.js';
import { boxById, findBox, layoutOf, page } from './_util.js';

test('inline-block ocupa varias líneas y sus márgenes participan en el wrap', async () => {
  const boxes = Array.from({ length: 10 }, () => '<i class="chip"></i>').join('');
  const { root } = await layoutOf(page(`<div id="row">${boxes}</div>`, '#row{width:100px}.chip{display:inline-block;width:25px;height:10px;margin:2px}'), { width: 100 });
  const row = boxById(root, 'row');
  assert.ok(row.lines.length >= 3, `líneas=${row.lines.length}`);
  assert.ok(row.h >= 30, `alto=${row.h}`);
});

test('content vacío genera pseudo-elemento decorativo de bloque', async () => {
  const { root } = await layoutOf(page('<div id="target"></div>', '#target::before{content:"";display:block;width:20px;height:12px;background:red}'));
  const before = findBox(root, box => box.pseudo === 'before');
  assert.ok(before);
  assert.equal(before.kind, 'block');
  assert.equal(before.w, 20);
  assert.equal(before.h, 12);
});

test('vars inyecta propiedades CSS personalizadas en :root', async () => {
  const { root } = await layoutOf(page('<div id="target" style="background:var(--accent)"></div>'), {
    vars: { '--accent': '#123456' },
  });
  assert.equal(boxById(root, 'target').s['background-color'], '#123456');
});

test('el fondo de body cubre el lienzo cuando html no define fondo', async () => {
  const result = await layoutOf(page('<div style="height:1px"></div>', 'body{background:#00f}'), { width: 30, height: 20 });
  assert.equal(result.canvasBackground, '#00f');
  assert.match(result.svg, /<rect x="0" y="0" width="30" height="20" fill="#00f"\/>/);
});

test('los márgenes verticales colapsados del primer y último hijo cuentan en height:auto', async () => {
  const result = await layoutOf(page('<div id="parent"><div id="child"></div></div>', '#parent{margin:0}#child{height:40px;margin:30px}'), { width: 200 });
  assert.equal(result.height, 100);
  assert.equal(boxById(result.root, 'child').h, 40);
});

test('GIF conserva el retardo en milisegundos antes de convertirlo a centésimas', () => {
  const frame = new Uint8Array([255, 0, 0, 255]);
  const gif = encodeGIFAnim([frame], 1, 1, [83]);
  const marker = Buffer.from([0x21, 0xf9, 0x04]);
  const offset = gif.indexOf(marker);
  assert.notEqual(offset, -1, 'Graphic Control Extension encontrado');
  assert.equal(gif.readUInt16LE(offset + 4), 8);
});

test('una página vacía en height:auto mide al menos un píxel', async () => {
  const result = await layoutOf(page('<div style="position:absolute;width:5px;height:5px"></div>'), { width: 100 });
  assert.equal(result.height, 1);
});

test('animaciones de left y background shorthand actualizan cada frame', async () => {
  const html = page(
    '<div id="target"></div>',
    '@keyframes move{from{left:0px}to{left:80px}}@keyframes color{from{background:red}to{background:blue}}' +
    '#target{position:absolute;top:0;left:0;width:10px;height:10px;animation:move 1s linear,color 1s linear}'
  );
  const result = await renderFrames(html, { width: 100, height: 20, animate: { fps: 8, duration: 1 }, warnings: () => {} });
  const bounds = frame => {
    let min = Infinity, max = -1;
    for (let y = 0; y < frame.height; y++) for (let x = 0; x < frame.width; x++) {
      if (frame.data[(y * frame.width + x) * 4 + 3] > 0) { min = Math.min(min, x); max = Math.max(max, x); }
    }
    return [min, max];
  };
  assert.equal(result.frames.length, 8);
  assert.deepEqual(bounds(result.frames[0]), [0, 9]);
  assert.deepEqual(bounds(result.frames[7]), [70, 79]);
  const midFramePixel = (30 * 4);
  assert.ok(result.frames[3].data[midFramePixel + 2] > 0, 'el shorthand background pinta el frame interpolado');
});
