import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
let ready = null;
let ResvgClass = null;

export async function initResvg() {
  if (ready) return ready;
  ready = (async () => {
    const mod = await import('@resvg/resvg-wasm');
    const dir = path.dirname(require.resolve('@resvg/resvg-wasm'));
    await mod.initWasm(readFileSync(path.join(dir, 'index_bg.wasm')));
    ResvgClass = mod.Resvg;
  })();
  return ready;
}

export async function svgToRGBA(svg, width, height, scale = 1) {
  await initResvg();
  const r = new ResvgClass(svg, {
    fitTo: { mode: 'width', value: Math.max(1, Math.round(width * scale)) },
    background: 'transparent',
  });
  const img = r.render();
  const data = Buffer.from(img.pixels);
  return { data, width: img.width, height: img.height };
}

export async function svgToRGBAAt(svg, width, height) {
  await initResvg();
  const r = new ResvgClass(svg, { fitTo: { mode: 'width', value: Math.max(1, Math.round(width)) }, background: 'transparent' });
  const img = r.render();
  return { data: Buffer.from(img.pixels), width: img.width, height: img.height };
}
