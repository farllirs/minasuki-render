#!/usr/bin/env node
// Benchmark de Minasuki Render: nodos sintéticos y plantillas reales.
// Uso: node tests/bench/bench.mjs [--save <archivo.json>] [--quick]
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { render } from '../../src/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const saveIdx = args.indexOf('--save');
const saveFile = saveIdx >= 0 ? args[saveIdx + 1] : null;
const quick = args.includes('--quick');

function pageWithNodes(n) {
  const items = Array.from({ length: n }, (_, i) => `<div style="height:1px;background:#${(i % 0xffffff).toString(16).padStart(6, '0')}"></div>`).join('');
  return `<!doctype html><html><head><style>html,body{margin:0;padding:0}</style></head><body><div>${items}</div></body></html>`;
}

const cases = [];
for (const n of (quick ? [100, 1000] : [100, 1000, 5000])) {
  cases.push({ name: `nodes-${n}`, html: pageWithNodes(n), opts: { width: 800, height: 'auto', warnings: () => {} } });
}
for (const tpl of ['01-factura', '03-reporte-ejecutivo', '06-ficha-producto']) {
  const file = path.join(root, 'examples/workers/professional/templates', `${tpl}.html`);
  try {
    const html = await readFile(file, 'utf8');
    cases.push({ name: `professional-${tpl}`, html, opts: { width: 900, height: 'auto', warnings: () => {} } });
  } catch { /* plantilla profesional ausente */ }
}

// Calentamiento (carga WASM, fuentes, etc.)
await render('<html><body><p>warmup</p></body></html>', { width: 64, height: 32, warnings: () => {} });

const results = [];
for (const c of cases) {
  const t0 = performance.now();
  const out = await render(c.html, c.opts);
  const ms = Math.round((performance.now() - t0) * 10) / 10;
  results.push({ name: c.name, ms, bytes: out.length });
  console.log(`${c.name.padEnd(20)} ${String(ms).padStart(10)} ms  ${(out.length / 1024).toFixed(1)} KB`);
}

if (saveFile) {
  const payload = { date: new Date().toISOString(), node: process.version, platform: process.platform, arch: process.arch, results };
  await writeFile(path.resolve(root, saveFile), JSON.stringify(payload, null, 2) + '\n');
  console.log(`Guardado en ${saveFile}`);
}
