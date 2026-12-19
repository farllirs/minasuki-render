import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { render } from '../../src/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const html = await readFile(path.join(here, 'templates/00-readme-hero.html'), 'utf8');
const output = path.join(root, 'assets/readme');
await mkdir(output, { recursive: true });
const svg = await render(html, { width: 1200, height: 300, format: 'svg', baseDir: root, quality: 'high' });
const png = await render(html, { width: 1200, height: 300, format: 'png', baseDir: root, quality: 'high' });
await writeFile(path.join(output, 'hero.svg'), svg);
await writeFile('/data/data/com.termux/files/usr/tmp/minasuki-readme-hero-preview.png', png);
console.log(`README hero generado: ${Buffer.byteLength(svg)} bytes SVG; PNG de vista previa temporal.`);
