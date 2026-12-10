import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render } from '../../src/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');

const jobs = [
  ['hero', 1200, 520],
  ['showcase', 1200, 720],
];

for (const [name, width, height] of jobs) {
  const html = await readFile(resolve(here, `${name}.html`), 'utf8');
  const warnings = [];
  const png = await render(html, {
    width,
    height,
    baseDir: root,
    warnings: (w) => warnings.push(w),
  });
  await writeFile(resolve(here, `${name}.png`), png);
  console.log(`${name}.png`, `${png.length} bytes`, `${warnings.length} warnings`);
  for (const w of warnings) console.log('  -', w.code, w.message);
}
