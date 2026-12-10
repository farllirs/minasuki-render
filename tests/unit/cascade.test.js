import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML, getBody } from '../../src/dom.js';
import { collectSheets } from '../../src/css/sheets.js';
import { computeStyles } from '../../src/css/cascade.js';

async function styled(html, css, opts = {}) {
  const doc = parseHTML(`<html><head><style>${css}</style></head><body>${html}</body></html>`);
  const sheets = await collectSheets(doc, { warnings: () => {}, mediaCtx: { width: opts.width ?? 800, height: 600, colorScheme: 'light' } });
  computeStyles(doc, sheets, { width: 800, height: 600, warnings: () => {}, ...opts });
  return doc;
}

const byId = (doc, id) => {
  let found = null;
  const walk = n => {
    if (n.attribs && n.attribs.id === id) found = n;
    for (const c of n.children || []) walk(c);
  };
  walk(doc);
  return found;
};

test('especificidad: id > clase > etiqueta', async () => {
  const doc = await styled('<p id="x" class="c">hola</p>', 'p{color:#111}.c{color:#222}#x{color:#333}');
  assert.equal(byId(doc, 'x').__s.color, 'rgba(51,51,51,1)');
});

test('!important gana sin importar especificidad', async () => {
  const doc = await styled('<p id="x" class="c">hola</p>', 'p{color:#111 !important}#x{color:#333}.c{color:#222}');
  assert.equal(byId(doc, 'x').__s.color, 'rgba(17,17,17,1)');
});

test('la herencia llega al hijo', async () => {
  const doc = await styled('<div id="p" style="color:#0f0;font-size:20px"><span id="c">x</span></div>', '');
  assert.equal(byId(doc, 'c').__s.color, 'rgba(0,255,0,1)');
  assert.equal(byId(doc, 'c').__s['font-size'], '20px');
});

test('var() con fallback', async () => {
  const doc = await styled('<p id="x">hola</p>', ':root{--brand:#123456}p{color:var(--brand);background-color:var(--missing,#abcdef)}');
  assert.equal(byId(doc, 'x').__s.color, 'rgba(18,52,86,1)');
  assert.equal(byId(doc, 'x').__s['background-color'], 'rgba(171,205,239,1)');
});

test('pseudo-elementos guardan estilo y contenido', async () => {
  const doc = await styled('<p id="x">hola</p>', 'p::before{content:"→ ";color:#f00}');
  const p = byId(doc, 'x');
  assert.ok(p.__before);
  assert.equal(p.__before.content, '→ ');
  assert.equal(p.__before.style.color, 'rgba(255,0,0,1)');
});

test('inline style gana a la hoja', async () => {
  const doc = await styled('<p id="x" style="color:#abc">hola</p>', '#x{color:#000}');
  assert.equal(byId(doc, 'x').__s.color, 'rgba(170,187,204,1)');
});

test('@media respeta el viewport', async () => {
  const doc = await styled('<p id="x">hola</p>', '@media (max-width: 500px){p{color:#f00}}', { width: 400 });
  assert.equal(byId(doc, 'x').__s.color, 'rgba(255,0,0,1)');
  const doc2 = await styled('<p id="x">hola</p>', '@media (max-width: 500px){p{color:#f00}}', { width: 800 });
  assert.notEqual(byId(doc2, 'x').__s.color, 'rgba(255,0,0,1)');
});
