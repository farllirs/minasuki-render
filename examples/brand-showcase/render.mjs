import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { render } from '../../src/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const templates = path.join(here, 'templates');
const output = path.join(root, 'assets/showcase/2026-minimal');
await mkdir(output, { recursive: true });
const items = [
  ['01-brand-hero', '01-brand-hero.html', 'png', { width: 1200, height: 630 }],
  ['02-tea-product', '02-tea-product.html', 'png', { width: 1000, height: 1000 }],
  ['03-engine-dashboard', '03-engine-dashboard.html', 'webp', { width: 1200, height: 900, quality: 92 }],
  ['04-kyoto-poster', '04-kyoto-poster.html', 'jpeg', { width: 900, height: 1200, quality: 94 }],
  ['05-render-pipeline', '05-render-pipeline.html', 'svg', { width: 1200, height: 700 }],
  ['06-logo-orbit', '06-logo-orbit.html', 'gif', { width: 520, height: 520, animate: { fps: 12, duration: 1.5, loop: 0 }, gif: { colors: 192 } }],
  ['07-honey-waves', '07-honey-waves.html', 'apng', { width: 520, height: 520, animate: { fps: 12, duration: 1.5, loop: 0 } }],
];
const manifest = [];
for (const [name, template, format, options] of items) {
  const html = await readFile(path.join(templates, template), 'utf8');
  const data = await render(html, { ...options, format, baseDir: root, quality: options.quality ?? 'high' });
  const file = `${name}.${format}`;
  const bytes = typeof data === 'string' ? Buffer.byteLength(data) : data.byteLength;
  await writeFile(path.join(output, file), data);
  manifest.push({ name, template, format, width: options.width, height: options.height, bytes });
  console.log(`${file} · ${bytes.toLocaleString()} bytes`);
}
await writeFile(path.join(output, 'manifest.json'), JSON.stringify({ palette: { cream: '#F5EFE3', honey: '#D49A40', ink: '#2B2924', moss: '#7F8971' }, items: manifest }, null, 2) + String.fromCharCode(10));
console.log(`
${manifest.length} piezas listas en ${output}`);
