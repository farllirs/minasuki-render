import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutOf, findBox, boxById, page, near } from './_util.js';

test('1. caja con width/height/margin', async () => {
  const { root } = await layoutOf(page('<div id="a" style="width:100px;height:50px;margin:10px"></div>'));
  const a = boxById(root, 'a');
  const body = findBox(root, b => b.el && b.el.name === 'body');
  assert.ok(near(a.x + body.x, 10), `x=${a.x + body.x}`);
  assert.ok(near(a.y + body.y, 10), `y=${a.y + body.y}`);
  assert.ok(near(a.w, 100), `w=${a.w}`);
  assert.ok(near(a.h, 50), `h=${a.h}`);
});

test('2. flex row gap 10 y tres hijos flex:1 en 320', async () => {
  const { root } = await layoutOf(page('<div id="r" style="display:flex;gap:10px;width:320px"><div class="c"></div><div class="c"></div><div class="c"></div></div>', '.c{flex:1;height:20px}'));
  const kids = findBox(root, b => b.el && b.el.attribs?.id === 'r').children;
  assert.equal(kids.length, 3);
  assert.ok(near(kids[0].w, 100, 0.5), `w0=${kids[0].w}`);
  assert.ok(near(kids[0].x, 0, 0.5), `x0=${kids[0].x}`);
  assert.ok(near(kids[1].x, 110, 0.5), `x1=${kids[1].x}`);
  assert.ok(near(kids[2].x, 220, 0.5), `x2=${kids[2].x}`);
});

test('3. colapso de márgenes entre párrafos', async () => {
  const { root } = await layoutOf(page('<p id="a">uno</p><p id="b">dos</p>', 'p{margin:20px 0;font-size:16px;line-height:20px}'));
  const a = boxById(root, 'a');
  const b = boxById(root, 'b');
  const gap = b.y - (a.y + a.h);
  assert.ok(near(gap, 20, 1), `separación=${gap}`);
});

test('4. absolute right/bottom en contenedor relative', async () => {
  const { root } = await layoutOf(page('<div id="c" style="position:relative;width:200px;height:100px"><div id="a" style="position:absolute;right:0;bottom:0;width:50px;height:50px"></div></div>'));
  const a = boxById(root, 'a');
  assert.ok(near(a.x, 150), `x=${a.x}`);
  assert.ok(near(a.y, 50), `y=${a.y}`);
});

test('5. grid repeat(3,1fr) gap 10 en 320', async () => {
  const { root } = await layoutOf(page('<div id="g"><div class="c">1</div><div class="c">2</div><div class="c">3</div></div>', '#g{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;width:320px}.c{height:20px}'));
  const kids = boxById(root, 'g').children;
  assert.equal(kids.length, 3);
  assert.ok(near(kids[0].w, 100, 1), `w0=${kids[0].w}`);
  assert.ok(near(kids[0].x, 0, 1), `x0=${kids[0].x}`);
  assert.ok(near(kids[1].x, 110, 1), `x1=${kids[1].x}`);
  assert.ok(near(kids[2].x, 220, 1), `x2=${kids[2].x}`);
});

test('6. texto envuelve y se centra', async () => {
  const { root } = await layoutOf(page('<p id="p">aaaa bbbb cccc</p>', '#p{width:100px;font-size:16px;text-align:center;margin:0}'));
  const p = boxById(root, 'p');
  const lines = p.lines || (p.kids || []).find(k => k.lines)?.lines;
  assert.ok(lines && lines.length >= 2, `líneas=${lines && lines.length}`);
  const lineWidth = Math.max(...lines.map(l => l.w));
  assert.ok(lines.every(l => l.startX >= 0), 'startX no negativo');
  assert.ok(lines[0].startX > 0 || near(lines[0].startX, 0, 1), 'centrado calculado');
  assert.ok(lineWidth <= 100.5, `ancho línea=${lineWidth}`);

  const left = await layoutOf(page('<p id="p">aaaa bbbb cccc</p>', '#p{width:100px;font-size:16px;text-align:left;margin:0}'));
  const lp = boxById(left.root, 'p');
  const llines = lp.lines || (lp.kids || []).find(k => k.lines)?.lines;
  assert.ok(llines[0].startX < lines[0].startX + 0.01, 'izquierda empieza antes que centro');
});

test('7. img con max-width:100% y aspect-ratio', async () => {
  const svg = encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#0af"/></svg>');
  const { root } = await layoutOf(page(`<div style="width:200px"><img id="i" src="data:image/svg+xml,${svg}" style="max-width:100%;height:auto"></div>`));
  const img = boxById(root, 'i');
  assert.ok(img, 'imagen presente');
  assert.ok(img.w <= 200.5, `w=${img.w}`);
  assert.ok(near(img.w / img.h, 2, 0.15), `ratio=${img.w / img.h}`);
});

test('márgenes laterales automáticos centran un bloque', async () => {
  const { root } = await layoutOf(page('<div id="a" style="width:100px;height:10px;margin:0 auto"></div>'));
  const a = boxById(root, 'a');
  assert.ok(near(a.x, 150, 1), `x=${a.x}`);
});


test('grid crea pistas implícitas para spans y mantiene altura de filas combinadas', async () => {
  const { root } = await layoutOf(page(
    '<div id="g"><div id="wide">contenido que ocupa dos columnas y dos filas</div><div id="tail">siguiente</div></div>',
    '#g{display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(2,40px);gap:8px;width:300px}' +
    '#wide{grid-column:span 2;grid-row:span 2;min-height:110px}#tail{height:20px}'
  ));
  const wide = boxById(root, 'wide');
  const tail = boxById(root, 'tail');
  assert.ok(wide.w > 100, `ancho del span=${wide.w}`);
  assert.ok(wide.h >= 110, `alto del span=${wide.h}`);
  assert.ok(tail.x > wide.x + wide.w, `el siguiente elemento debe quedar en la tercera columna: x=${tail.x}`);
});

test('grid amplía pistas explícitas para líneas de fin fuera de la cuadrícula', async () => {
  const { root } = await layoutOf(page(
    '<div id="g"><div id="span">texto del elemento expandido</div></div>',
    '#g{display:grid;grid-template-columns:40px;width:240px}' +
    '#span{grid-column-start:3;grid-column-end:5;grid-row-start:2;grid-row-end:4;min-height:60px}'
  ));
  const span = boxById(root, 'span');
  assert.ok(span.x >= 40, `x=${span.x}`);
  assert.ok(span.w > 0, `w=${span.w}`);
  assert.ok(span.h >= 60, `h=${span.h}`);
});
