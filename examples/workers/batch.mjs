import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createRenderPool } from './pool.mjs';

const count = Number(process.argv[2] || 4);
const dir = process.argv[3] || 'examples/out/batch';
const workers = Number(process.argv[4] || 0) || undefined;

const card = n => `<!doctype html><html><body style="margin:0;width:600px;height:220px;font-family:Inter;
background:linear-gradient(135deg,#1a1208,#5a3608);color:#fff8e7;display:flex;align-items:center;padding:32px">
<div style="width:120px;height:120px;border-radius:999px;background:#f59e0b;color:#2a1a08;
display:flex;align-items:center;justify-content:center;font-size:42px;font-weight:700">${n}</div>
<div style="margin-left:28px"><div style="font-size:34px;font-weight:700">Tarjeta ${n}</div>
<div style="color:#d6bd93;font-size:18px;margin-top:6px">Renderizada en un worker</div></div></body></html>`;

await mkdir(dir, { recursive: true });
const pool = createRenderPool(workers);
const t0 = performance.now();
const jobs = Array.from({ length: count }, (_, i) => pool.render(card(i + 1), { width: 600, height: 220 }));
const buffers = await Promise.all(jobs);
for (let i = 0; i < buffers.length; i++) await writeFile(join(dir, `card-${i + 1}.png`), buffers[i]);
const ms = Math.round(performance.now() - t0);
console.log(`${count} tarjetas en ${ms} ms con ${pool.size} workers → ${dir}`);
await pool.close();
