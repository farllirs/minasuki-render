import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../workers/professional/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('output/manifest.json', root), 'utf8'));
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const cards = manifest.items.map(item => {
  const image = `../workers/professional/${item.file}`;
  const warnings = item.warnings?.length
    ? `<details><summary>${item.warnings.length} avisos</summary><pre>${esc(JSON.stringify(item.warnings, null, 2))}</pre></details>`
    : '<span class="ok">Sin avisos</span>';
  return `<article class="card">
  <a href="${esc(image)}"><img src="${esc(image)}" alt="${esc(item.title)}"></a>
  <div class="body"><p class="category">${esc(item.category)}</p><h2>${esc(item.title)}</h2><p>${esc(item.detail)}</p>
  <dl><dt>Resolución</dt><dd>${item.width} × ${item.height}</dd><dt>Salida</dt><dd>${esc(item.format || 'png')} · ${Number(item.bytes).toLocaleString('es-ES')} bytes</dd><dt>Render</dt><dd>${esc(item.ms)} ms</dd></dl>
  ${warnings}</div></article>`;
}).join('\n');
const page = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Galería · Minasuki Render</title><meta name="description" content="Composiciones de documentos, reportes, tarjetas, pósteres y productos generadas con HTML y CSS.">
<style>
:root{color-scheme:dark;--bg:#0b1020;--panel:#111a2e;--line:#26334c;--text:#eef4ff;--muted:#a6b3c9;--accent:#73e0c1}*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 50% -20%,#1e3450,var(--bg) 65%);color:var(--text);font:16px/1.55 system-ui,sans-serif}main{width:min(1180px,calc(100% - 32px));margin:auto;padding:64px 0}header{max-width:720px;margin-bottom:32px}h1{font-size:clamp(2rem,6vw,4rem);line-height:1.05;margin:.25em 0}p{color:var(--muted)}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:18px}.card{overflow:hidden;border:1px solid var(--line);border-radius:18px;background:var(--panel)}.card img{display:block;width:100%;height:auto;background:#080d18}.body{padding:18px}.category{margin:0;color:var(--accent);font-size:.78rem;text-transform:uppercase;letter-spacing:.08em}h2{margin:.2em 0;font-size:1.3rem}dl{display:grid;grid-template-columns:auto 1fr;gap:2px 12px;font-size:.86rem}dt{color:var(--muted)}dd{margin:0}details{font-size:.82rem}.ok{color:var(--accent)}pre{white-space:pre-wrap;overflow-wrap:anywhere}footer{margin-top:30px;color:var(--muted);font-size:.85rem}
</style></head><body><main><header><p>MINASUKI RENDER · ${esc(manifest.package)}</p><h1>De HTML a imagen.</h1><p>Ejemplos reales de documentos, reportes, tarjetas, eventos y productos. Cada ficha muestra las opciones, resolución, tamaño, tiempo y warnings registrados al renderizar.</p></header><section class="grid">${cards}</section><footer>Generada ${esc(manifest.generatedAt)} · Datos: <a href="../workers/professional/output/manifest.json">manifest.json</a></footer></main></body></html>`;
await writeFile(new URL('index.html', import.meta.url), page);
console.log('Galería generada en examples/gallery/index.html');
