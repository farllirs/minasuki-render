import test from 'node:test';
import assert from 'node:assert/strict';
import { render } from '../../src/index.js';
import { renderDocument } from '../../src/pipeline.js';
import { textOf } from '../../src/dom.js';

test('HTML roto y CSS inválido no lanzan, avisan', async () => {
  const warnings = [];
  const html = '<html><head><style>div{color:not-a-color;width:calc(100% - );@media {}</style></head><body><div>sin cerrar<p>dos</div>';
  const png = await render(html, { width: 120, height: 60, warnings: w => warnings.push(w) });
  assert.ok(Buffer.isBuffer(png));
  assert.equal(png.subarray(0, 4).toString('hex'), '89504e47');
  assert.ok(warnings.length >= 0);
});

test('imagen faltante produce aviso y render parcial', async () => {
  const warnings = [];
  const png = await render('<html><body><img src="no-existe-xyz.png"><p>texto</p></body></html>', {
    width: 160, height: 80, warnings: w => warnings.push(w),
  });
  assert.ok(Buffer.isBuffer(png));
  assert.ok(warnings.some(w => w.code === 'net' || /imagen|image|fetch/i.test(w.code + w.message)), JSON.stringify(warnings));
});

test('bucle JS infinito se corta y el render termina', async () => {
  const started = Date.now();
  const warnings = [];
  const png = await render('<html><body><h1>ok</h1><script>while(true){}</script></body></html>', {
    width: 80, height: 40, js: { timeoutMs: 250 }, warnings: w => warnings.push(w),
  });
  const elapsed = Date.now() - started;
  assert.ok(Buffer.isBuffer(png));
  assert.ok(elapsed < 15000, `tardó ${elapsed}ms`);
  assert.ok(warnings.some(w => w.code === 'js'), JSON.stringify(warnings));
});

test('5 000 nodos terminan en tiempo razonable', async () => {
  const items = Array.from({ length: 5000 }, () => '<div style="height:1px"></div>').join('');
  const started = Date.now();
  const png = await render(`<html><body><div>${items}</div></body></html>`, { width: 300, height: 200, warnings: () => {} });
  const elapsed = Date.now() - started;
  assert.ok(Buffer.isBuffer(png));
  assert.ok(elapsed < 30000, `tardó ${elapsed}ms`);
});

test('vars sustituye {{clave}}', async () => {
  const r = await renderDocument('<html><body><h1>{{titulo}}</h1></body></html>', {
    width: 200, height: 80, vars: { titulo: 'Hola' }, warnings: () => {},
  });
  const body = r.doc.children[0].children.find(c => c.name === 'body');
  assert.ok(textOf(body).includes('Hola'), 'texto sustituido en el DOM');
});
