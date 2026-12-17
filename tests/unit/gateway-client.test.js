import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { renderDocument } from '../../src/pipeline.js';
import { search } from '../../src/search.js';
import { serve } from '../../src/server.js';

const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function startMockGateway({ token = 'gw-token' } = {}) {
  const hits = [];
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://localhost');
    const auth = req.headers.authorization || '';
    if (token && auth !== `Bearer ${token}`) {
      res.writeHead(401, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ error: 'No autorizado' }));
    }
    if (u.pathname === '/api/fetch') {
      const target = u.searchParams.get('url');
      const as = u.searchParams.get('as');
      hits.push({ path: 'fetch', target, as, auth });
      if (target.endsWith('/remote.png')) {
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'public' });
        return res.end(PNG_1X1);
      }
      if (target.endsWith('/style.css')) {
        res.writeHead(200, { 'content-type': 'text/css' });
        return res.end('body{margin:0}.box{width:20px;height:20px;background:#ff0000}');
      }
      res.writeHead(404, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Recurso no encontrado en el mock' }));
    }
    if (u.pathname === '/api/search') {
      const q = u.searchParams.get('q');
      hits.push({ path: 'search', q, type: u.searchParams.get('type'), num: u.searchParams.get('num'), source: u.searchParams.get('source'), auth });
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({
        query: q,
        type: u.searchParams.get('type') || 'web',
        results: [{ title: 'Resultado de prueba', url: 'https://example.com/r', snippet: 'ok', source: 'mock' }],
        providers: [{ id: 'mock', ok: true, count: 1, ms: 1 }],
        ms: 1,
        cached: false,
      }));
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'Ruta desconocida' }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  return { url, hits, close: () => new Promise(resolve => server.close(resolve)) };
}

test('cliente: render remoto (CSS + imagen) pasa por la pasarela con token, sin red directa', async () => {
  const mock = await startMockGateway();
  try {
    const warnings = [];
    const html = `<!doctype html><html><head>
      <link rel="stylesheet" href="http://example.com/style.css">
    </head><body>
      <div class="box"></div>
      <img src="http://example.com/remote.png" width="12" height="12">
    </body></html>`;
    const result = await renderDocument(html, {
      width: 60, height: 40, scale: 1,
      allowNetwork: false,
      gateway: { url: mock.url, token: 'gw-token', timeoutMs: 5000 },
      warnings: w => warnings.push(w),
    });
    assert.ok(result.width > 0 && result.height > 0);
    const fetchHits = mock.hits.filter(h => h.path === 'fetch');
    assert.ok(fetchHits.some(h => h.target === 'http://example.com/remote.png' && h.as === 'image'), 'imagen vía pasarela como image');
    assert.ok(fetchHits.some(h => h.target === 'http://example.com/style.css' && h.as === 'css'), 'CSS vía pasarela como css');
    assert.ok(fetchHits.every(h => h.auth === 'Bearer gw-token'), 'token enviado a la pasarela');
    assert.ok(!warnings.some(w => w.code === 'net'), 'sin avisos de red: ' + JSON.stringify(warnings));
  } finally { await mock.close(); }
});

test('cliente: sin pasarela y allowNetwork=false no hay conexión directa ni toca el mock', async () => {
  const mock = await startMockGateway();
  try {
    const warnings = [];
    await renderDocument('<html><body><img src="http://example.com/remote.png"></body></html>', {
      width: 60, height: 40, allowNetwork: false, warnings: w => warnings.push(w),
    });
    assert.equal(mock.hits.length, 0);
    assert.ok(warnings.some(w => w.code === 'net' && /deshabilitada/i.test(w.message)));
  } finally { await mock.close(); }
});

test('cliente: search() consulta /api/search de la pasarela y valida parámetros', async () => {
  const mock = await startMockGateway();
  const prevUrl = process.env.MINASUKI_GATEWAY_URL;
  const prevToken = process.env.MINASUKI_GATEWAY_TOKEN;
  delete process.env.MINASUKI_GATEWAY_URL;
  delete process.env.MINASUKI_GATEWAY_TOKEN;
  try {
    const data = await search('minasuki render', {
      gateway: { url: mock.url, token: 'gw-token' }, type: 'images', num: 3, source: 'wikipedia',
    });
    assert.equal(data.query, 'minasuki render');
    assert.equal(data.type, 'images');
    assert.equal(data.results[0].source, 'mock');
    const hit = mock.hits.find(h => h.path === 'search');
    assert.equal(hit.type, 'images');
    assert.equal(hit.num, '3');
    assert.equal(hit.source, 'wikipedia');
    assert.equal(hit.auth, 'Bearer gw-token');

    // Fallback por variables de entorno
    process.env.MINASUKI_GATEWAY_URL = mock.url;
    process.env.MINASUKI_GATEWAY_TOKEN = 'gw-token';
    const envData = await search('hola', { num: 2 });
    assert.equal(envData.type, 'web');
    const envHit = mock.hits.filter(h => h.path === 'search').pop();
    assert.equal(envHit.source, null);
    assert.equal(envHit.num, '2');

    delete process.env.MINASUKI_GATEWAY_URL;
    await assert.rejects(() => search('sin pasarela'), /Pasarela no configurada/);
    await assert.rejects(() => search('x', { gateway: { url: 'ftp://mal' } }), /http/);
    await assert.rejects(() => search('   ', { gateway: mock.url }), /consulta/);
  } finally {
    if (prevUrl === undefined) delete process.env.MINASUKI_GATEWAY_URL; else process.env.MINASUKI_GATEWAY_URL = prevUrl;
    if (prevToken === undefined) delete process.env.MINASUKI_GATEWAY_TOKEN; else process.env.MINASUKI_GATEWAY_TOKEN = prevToken;
    await mock.close();
  }
});

test('servidor: /search y /render usan solo la pasarela configurada por el servidor', async () => {
  const mock = await startMockGateway();
  const s = await serve({ port: 0, token: 'srv-token', gateway: { url: mock.url, token: 'gw-token' } });
  try {
    const noAuth = await fetch(`${s.url}/search?q=hola`);
    assert.equal(noAuth.status, 401);

    const headers = { authorization: 'Bearer srv-token', 'content-type': 'application/json' };
    const searchRes = await fetch(`${s.url}/search`, { method: 'POST', headers, body: JSON.stringify({ q: 'hola', type: 'web', num: 4 }) });
    assert.equal(searchRes.status, 200);
    const searchJson = await searchRes.json();
    assert.equal(searchJson.results[0].title, 'Resultado de prueba');
    assert.equal(mock.hits.filter(h => h.path === 'search').length, 1);

    const getRes = await fetch(`${s.url}/search?q=imagenes&type=images&num=2`, { headers: { authorization: 'Bearer srv-token' } });
    assert.equal(getRes.status, 200);
    assert.equal((await getRes.json()).type, 'images');

    const badType = await fetch(`${s.url}/search?q=x&type=video`, { headers: { authorization: 'Bearer srv-token' } });
    assert.equal(badType.status, 422);

    const renderRes = await fetch(`${s.url}/render`, {
      method: 'POST', headers,
      body: JSON.stringify({
        html: '<html><body><img src="http://example.com/remote.png" width="10" height="10"></body></html>',
        width: 40, height: 40,
        gateway: { url: 'http://127.0.0.1:1' }, // ignorado: manda la configuración del servidor
        allowNetwork: false,
      }),
    });
    assert.equal(renderRes.status, 200);
    assert.ok(mock.hits.some(h => h.path === 'fetch' && h.target === 'http://example.com/remote.png'));
  } finally {
    await s.close();
    const noGw = await serve({ port: 0 });
    try {
      const r = await fetch(`${noGw.url}/search?q=x`);
      assert.equal(r.status, 422);
      const body = await fetch(`${noGw.url}/search`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q: 'x', gateway: { url: mock.url } }) });
      assert.equal(body.status, 422);
    } finally { await noGw.close(); }
    await mock.close();
  }
});
