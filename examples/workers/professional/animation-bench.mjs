// Benchmarks reproducibles del pipeline GIF de Minasuki Render.
// Ejecutar desde cualquier carpeta: node examples/workers/professional/animation-bench.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { renderFrames } from '../../../src/index.js';
import { encodeGIFAnim } from '../../../src/raster/encode.js';

const outDir = new URL('output/animation-benchmark/', import.meta.url);
await mkdir(outDir, { recursive: true });

function shell(width, height, content, css) {
  return `<!doctype html><html><head><style>
    *{box-sizing:border-box}html,body{margin:0;width:${width}px;height:${height}px;overflow:hidden}
    .scene{position:relative;width:${width}px;height:${height}px;overflow:hidden;background:#0b1020}
    ${css}
  </style></head><body><main class="scene">${content}</main></body></html>`;
}

const cases = [
  {
    id: 'facil', label: 'Fácil: una forma con opacidad y traslación', width: 160, height: 90,
    fps: 6, duration: 1,
    html: shell(160, 90, '<div class="orb"></div>', `
      .orb{position:absolute;left:24px;top:24px;width:42px;height:42px;border-radius:50%;background:#38bdf8;animation:move 1s ease-in-out infinite alternate}
      @keyframes move{from{transform:translateX(0) scale(.7);opacity:.45}to{transform:translateX(70px) scale(1);opacity:1}}`),
  },
  {
    id: 'mediana', label: 'Mediana: seis elementos con transformaciones y color', width: 320, height: 180,
    fps: 10, duration: 1.2,
    html: shell(320, 180, Array.from({ length: 6 }, (_, i) => `<div class="card c${i}">${i + 1}</div>`).join(''), `
      .card{position:absolute;left:20px;top:24px;width:72px;height:72px;border-radius:16px;display:flex;align-items:center;justify-content:center;color:#fff;font:700 24px sans-serif;animation:travel 1.2s ease-in-out infinite alternate}
      ${Array.from({ length: 6 }, (_, i) => `.c${i}{left:${14 + (i % 3) * 100}px;top:${18 + Math.floor(i / 3) * 82}px;background:${['#f43f5e','#8b5cf6','#06b6d4','#f59e0b','#22c55e','#ec4899'][i]};animation-delay:${i * 70}ms}`).join('\n')}
      @keyframes travel{from{transform:translateY(0) rotate(-8deg) scale(.86);opacity:.65}to{transform:translateY(18px) rotate(8deg) scale(1);opacity:1}}`),
  },
  {
    id: 'compleja', label: 'Compleja: veinte elementos, varias animaciones y sombras', width: 480, height: 270,
    fps: 12, duration: 1.5,
    html: shell(480, 270,
      Array.from({ length: 20 }, (_, i) => `<div class="particle p${i}"></div>`).join('') + '<div class="title">ANIMACIÓN</div>', `
      .particle{position:absolute;width:34px;height:34px;border-radius:10px;box-shadow:0 8px 18px rgba(0,0,0,.35);animation:float 1.5s ease-in-out infinite alternate}
      ${Array.from({ length: 20 }, (_, i) => `.p${i}{left:${12 + (i % 5) * 91}px;top:${10 + Math.floor(i / 5) * 61}px;background:${['#38bdf8','#a78bfa','#fb7185','#fbbf24','#34d399'][i % 5]};animation-name:${['float','pulse','spin','float'][i % 4]};animation-delay:${(i % 6) * 55}ms}`).join('\n')}
      .title{position:absolute;left:0;right:0;top:118px;text-align:center;color:#fff;font:700 30px sans-serif;text-shadow:0 3px 14px #000}
      @keyframes float{from{transform:translateY(0) rotate(-12deg) scale(.72);opacity:.55}to{transform:translateY(22px) rotate(12deg) scale(1);opacity:1}}
      @keyframes pulse{from{transform:scale(.65);opacity:.5}to{transform:scale(1.18);opacity:1}}
      @keyframes spin{from{transform:rotate(0deg) scale(.8)}to{transform:rotate(180deg) scale(1.1)}}`),
  },
];

function countGifFrames(gif) {
  if (gif.toString('ascii', 0, 6) !== 'GIF89a' && gif.toString('ascii', 0, 6) !== 'GIF87a') throw new Error('Cabecera GIF inválida');
  const packed = gif[10];
  let p = 13 + ((packed & 0x80) ? 3 * (2 ** ((packed & 7) + 1)) : 0);
  let count = 0;
  const skipBlocks = () => { while (p < gif.length) { const size = gif[p++]; if (!size) break; p += size; } };
  while (p < gif.length) {
    const marker = gif[p++];
    if (marker === 0x3b) break;
    if (marker === 0x21) { p++; skipBlocks(); continue; }
    if (marker !== 0x2c) throw new Error(`Bloque GIF inválido en byte ${p - 1}`);
    count++;
    p += 8;
    const flags = gif[p++];
    if (flags & 0x80) p += 3 * (2 ** ((flags & 7) + 1));
    p++;
    skipBlocks();
  }
  return count;
}

const results = [];
for (const item of cases) {
  const warnings = [];
  const startFrames = performance.now();
  const rendered = await renderFrames(item.html, {
    width: item.width, height: item.height,
    animate: { fps: item.fps, duration: item.duration },
    warnings: warning => warnings.push(warning),
  });
  const framesMs = performance.now() - startFrames;

  const startEncode = performance.now();
  const gif = encodeGIFAnim(
    rendered.frames.map(frame => frame.data), rendered.width, rendered.height,
    rendered.delays, { colors: 256 },
  );
  const encodeMs = performance.now() - startEncode;
  const gifFrames = countGifFrames(gif);
  const expectedFrames = Math.ceil(item.fps * item.duration);
  if (gifFrames !== expectedFrames) throw new Error(`${item.id}: ${gifFrames} frames GIF, se esperaban ${expectedFrames}`);
  if (warnings.length) throw new Error(`${item.id}: warnings: ${warnings.map(w => w.message || w).join(' | ')}`);

  const file = `${item.id}.gif`;
  await writeFile(new URL(file, outDir), gif);
  const result = {
    id: item.id, label: item.label, width: rendered.width, height: rendered.height,
    fps: rendered.fps, frames: gifFrames, bytes: gif.length,
    frameRenderMs: Math.round(framesMs), encodeGifMs: Math.round(encodeMs),
    totalMs: Math.round(framesMs + encodeMs), msPerFrame: +(framesMs / gifFrames).toFixed(1),
    warnings: warnings.length, file: `output/animation-benchmark/${file}`,
  };
  results.push(result);
  console.log(`${item.label}: ${result.width}×${result.height}, ${result.frames} frames, ${result.totalMs} ms total (${result.frameRenderMs} ms frames + ${result.encodeGifMs} ms GIF), ${result.bytes} B`);
}

await writeFile(new URL('manifest.json', outDir), `${JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2)}\n`);
console.log(`\nGIFs y métricas guardados en ${new URL('./output/animation-benchmark/', import.meta.url).pathname}`);
