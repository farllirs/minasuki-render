// Uso: node examples/basic.mjs
import { writeFile } from 'node:fs/promises';
import { render } from '../src/index.js';

const html = `
  <div style="width:600px;padding:40px;font-family:Inter;background:#0f172a;color:#f8fafc">
    <h1 style="margin:0 0 8px;font-size:34px">Minasuki Render</h1>
    <p style="margin:0;color:#94a3b8">HTML/CSS a PNG sin Chromium.</p>
  </div>`;

const png = await render(html, { width: 600, height: 'auto' });
await writeFile(new URL('./out/basic.png', import.meta.url), png);
console.log('examples/out/basic.png', png.length, 'bytes');
