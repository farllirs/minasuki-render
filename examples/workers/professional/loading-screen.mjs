// Genera una pantalla de carga GIF de 500×500 con el logo local del paquete.
// Ejecutar desde cualquier carpeta: node examples/workers/professional/loading-screen.mjs
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { renderFrames } from '../../../src/index.js';
import { encodeGIFAnim } from '../../../src/raster/encode.js';

const width = 500;
const height = 500;
const fps = 12;
const duration = 3;
const expectedFrames = Math.ceil(fps * duration);
const outDir = new URL('output/animation-benchmark/', import.meta.url);
const logo = await readFile(new URL('../../../assets/logo.svg', import.meta.url));
const logoData = `data:image/svg+xml;base64,${logo.toString('base64')}`;
await mkdir(outDir, { recursive: true });

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box}html,body{margin:0;width:500px;height:500px;overflow:hidden}
  body{font-family:Inter,Arial,sans-serif;color:#fff;background:#17130d}
  .screen{position:relative;width:500px;height:500px;display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;background:radial-gradient(circle at 50% 42%,#44300e 0%,#211a0e 44%,#17130d 78%)}
  .aura{position:absolute;width:270px;height:270px;border-radius:50%;background:radial-gradient(circle,rgba(245,158,11,.22),rgba(245,158,11,0) 70%)}
  .logo-frame{position:relative;width:190px;height:190px;display:flex;align-items:center;justify-content:center;border:2px solid #f59e0b;border-radius:50%;box-shadow:0 0 0 9px rgba(245,158,11,.10),0 0 45px rgba(245,158,11,.35);background:rgba(24,18,8,.78);animation:logo 3s cubic-bezier(.2,.75,.25,1) both}
  .logo-frame img{width:142px;height:142px;object-fit:contain}
  .brand{margin-top:27px;font-size:25px;line-height:1;font-weight:700;letter-spacing:2px;color:#fff;animation:caption 3s ease both}
  .brand span{color:#f59e0b}
  .loading{margin-top:13px;font-size:11px;letter-spacing:4px;color:#d6b77a;animation:caption 3s ease both}
  @keyframes logo{
    0%{transform:rotate(-220deg) scale(.18);opacity:0}
    22%{transform:rotate(12deg) scale(1.08);opacity:1}
    30%,70%{transform:rotate(0deg) scale(1);opacity:1}
    100%{transform:rotate(200deg) scale(.48);opacity:0}
  }
  @keyframes caption{
    0%,18%{opacity:0;transform:translateY(10px)}
    30%,70%{opacity:1;transform:translateY(0)}
    100%{opacity:0;transform:translateY(-8px)}
  }
</style></head><body><main class="screen"><div class="aura"></div><div class="logo-frame"><img src="${logoData}" alt="Logo Minasuki Render"></div><div class="brand">MINASUKI <span>RENDER</span></div><div class="loading">CARGANDO</div></main></body></html>`;

function countGifFrames(gif) {
  const header = gif.toString('ascii', 0, 6);
  if (header !== 'GIF89a' && header !== 'GIF87a') throw new Error('Cabecera GIF inválida');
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

const warnings = [];
const startFrames = performance.now();
const rendered = await renderFrames(html, {
  width, height, animate: { fps, duration },
  warnings: warning => warnings.push(warning),
});
const frameRenderMs = performance.now() - startFrames;
const startEncode = performance.now();
const gif = encodeGIFAnim(rendered.frames.map(frame => frame.data), width, height, rendered.delays, { colors: 256 });
const encodeGifMs = performance.now() - startEncode;
const frameCount = countGifFrames(gif);
if (frameCount !== expectedFrames) throw new Error(`Se generaron ${frameCount} frames; se esperaban ${expectedFrames}`);
if (warnings.length) throw new Error(`El render produjo warnings: ${warnings.map(w => w.message || w).join(' | ')}`);

const gifFile = 'loading-minasuki.gif';
const htmlFile = 'loading-minasuki.html';
await writeFile(new URL(gifFile, outDir), gif);
await writeFile(new URL(htmlFile, outDir), html);
const manifest = {
  width, height, fps, durationSeconds: duration, frames: frameCount,
  gifBytes: gif.length, frameRenderMs: Math.round(frameRenderMs),
  encodeGifMs: Math.round(encodeGifMs), totalMs: Math.round(frameRenderMs + encodeGifMs),
  warnings: warnings.length,
  logoSource: 'assets/logo.svg',
  gif: `output/animation-benchmark/${gifFile}`,
  html: `output/animation-benchmark/${htmlFile}`,
};
await writeFile(new URL('loading-screen.json', outDir), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Pantalla GIF ${width}×${height}: ${frameCount} frames · ${gif.length} B · ${manifest.totalMs} ms total (${manifest.frameRenderMs} ms frames + ${manifest.encodeGifMs} ms codificación) · ${warnings.length} warnings`);
console.log(`Guardado: ${new URL(gifFile, outDir).pathname}`);
