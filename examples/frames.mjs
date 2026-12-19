// Uso: node examples/frames.mjs
import { writeFile } from 'node:fs/promises';
import { render, renderAnimation, renderFrames } from '../src/index.js';

const html = `
  <div style="width:320px;height:180px;display:flex;align-items:center;justify-content:center;background:#111;font-family:Inter">
    <div style="width:70px;height:70px;border-radius:18px;background:#e11d48;animation:spin 1s ease-in-out infinite alternate"></div>
  </div>
  <style>
    @keyframes spin { from { transform: rotate(0deg) scale(.7); opacity:.4 } to { transform: rotate(90deg) scale(1); opacity:1 } }
  </style>`;

const gif = await render(html, { width: 320, height: 180, format: 'gif', animate: { fps: 12, duration: 1 } });
await writeFile(new URL('./out/frames.gif', import.meta.url), gif);

const frames = await renderFrames(html, { width: 320, height: 180, animate: { fps: 12, duration: 1 } });
const encodedFrames = await renderAnimation(frames);
await writeFile(new URL('./out/frames-from-rgba.gif', import.meta.url), encodedFrames);
console.log('examples/out/frames.gif', gif.length, 'bytes ·', frames.frames.length, 'frames');
console.log('examples/out/frames-from-rgba.gif', encodedFrames.length, 'bytes · encoded from RGBA frames');
