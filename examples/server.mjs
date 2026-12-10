// Uso: node examples/server.mjs
import { serve } from '../src/index.js';

const server = await serve({ port: 0, token: 'demo' });
console.log(`Escuchando en ${server.url} · token: demo`);

const res = await fetch(`${server.url}/render?json=1`, {
  method: 'POST',
  headers: { 'content-type': 'text/html', authorization: 'Bearer demo' },
  body: '<h1 style="font-family:Inter">Hola desde HTTP</h1>',
});
const json = await res.json();
console.log('POST /render', res.status, json.format, `${json.width}×${json.height}`, `${json.data.length} chars base64`);

await server.close();
