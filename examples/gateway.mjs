// Ejemplo: búsqueda y render con recursos remotos a través de la pasarela gateway/.
// Requiere MINASUKI_GATEWAY_URL (y MINASUKI_GATEWAY_TOKEN si la pasarela lo pide):
//   MINASUKI_GATEWAY_URL=https://mi-pasarela.vercel.app node examples/gateway.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { render, search } from '../src/index.js';

const url = process.env.MINASUKI_GATEWAY_URL;
if (!url) {
  console.error('Defina MINASUKI_GATEWAY_URL con la URL de su pasarela desplegada (ver gateway/README.md).');
  process.exit(1);
}
const gateway = { url, token: process.env.MINASUKI_GATEWAY_TOKEN };

const web = await search('Minasuki Render HTML a imagen', { gateway, type: 'web', num: 3 });
console.log('Web:', web.results.map(r => r.title).join(' | '));

const images = await search('paisaje abstracto', { gateway, type: 'images', num: 1 });
const imageUrl = images.results[0]?.imageUrl || images.results[0]?.thumbnail || '';
console.log('Imagen:', imageUrl);

const html = `<!doctype html><html><body style="margin:0;width:600px;height:200px;display:flex;
  align-items:center;gap:20px;padding:24px;box-sizing:border-box;font-family:Inter;
  background:#0f172a;color:#fff8e7">
  ${imageUrl ? `<img src="${imageUrl}" style="width:120px;height:120px;border-radius:18px;object-fit:cover">` : ''}
  <div><div style="font-size:12px;letter-spacing:2px;color:#fcd34d">MINASUKI GATEWAY</div>
  <div style="font-size:30px;font-weight:700;margin-top:6px">Búsqueda + render remoto</div></div>
</body></html>`;

await mkdir('examples/out', { recursive: true });
const png = await render(html, { width: 600, height: 200, gateway });
await writeFile('examples/out/gateway.png', png);
console.log('PNG escrito en examples/out/gateway.png');
