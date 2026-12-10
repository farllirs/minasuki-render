// Uso: node examples/render-templates.mjs
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { render } from '../src/index.js';

const templates = [
  ['welcome', 900, 300],
  ['perfil', 960, 600],
  ['levelup', 900, 300],
];

await mkdir(new URL('./out/', import.meta.url), { recursive: true });
for (const [name, width, height] of templates) {
  const html = await readFile(new URL(`./templates/${name}.html`, import.meta.url), 'utf8');
  const warnings = [];
  const png = await render(html, { width, height, warnings: w => warnings.push(w) });
  await writeFile(new URL(`./out/${name}.png`, import.meta.url), png);
  console.log(`${name}.png`, `${width}×${height}`, png.length, 'bytes', warnings.length ? warnings : 'sin warnings');
}
