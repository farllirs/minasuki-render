import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { serve } from '../../src/server.js';

async function post(url, body, headers = {}) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* html/svg */ }
  return { res, text, json };
}

test('servidor: auth, cabeceras, CORS y validaciones', async () => {
  const s = await serve({ port: 0, token: 'secreto', cors: 'https://mi-dominio.test', allowNetwork: false });
  try {
    const h = await fetch(`${s.url}/health`);
    assert.equal(h.status, 200);
    const health = await h.json();
    assert.equal(health.network, false);
    assert.equal(h.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(h.headers.get('x-frame-options'), 'DENY');
    assert.equal(h.headers.get('access-control-allow-origin'), 'https://mi-dominio.test');

    const opt = await fetch(`${s.url}/render`, { method: 'OPTIONS' });
    assert.equal(opt.status, 204);

    const noAuth = await post(`${s.url}/render`, { html: '<p>x</p>' });
    assert.equal(noAuth.res.status, 401);

    const badJs = await post(`${s.url}/render`, { html: '<p>x</p>', js: 'quizas' }, { authorization: 'Bearer secreto' });
    assert.equal(badJs.res.status, 422);
    assert.match(badJs.json.error, /js/);

    const badQuality = await post(`${s.url}/render`, { html: '<p>x</p>', quality: 500 }, { authorization: 'Bearer secreto' });
    assert.equal(badQuality.res.status, 422);

    const badVars = await post(`${s.url}/render`, { html: '<p>x</p>', vars: '{mal' }, { authorization: 'Bearer secreto' });
    assert.equal(badVars.res.status, 422);

    const ok = await post(`${s.url}/render`, { html: '<html><body><p>hola</p></body></html>', width: 100, height: 50 }, { authorization: 'Bearer secreto' });
    assert.equal(ok.res.status, 200);
    assert.equal(ok.res.headers.get('content-type'), 'image/png');
  } finally { await s.close(); }
});

test('servidor: el payload no puede activar allowNetwork', async () => {
  let trapHits = 0;
  const trap = http.createServer((req, res) => { trapHits++; res.end('x'); });
  await new Promise(r => trap.listen(0, '127.0.0.1', r));
  const trapUrl = `http://127.0.0.1:${trap.address().port}/x.png`;
  const s = await serve({ port: 0, allowNetwork: false });
  try {
    const r = await post(`${s.url}/render`, {
      html: `<html><body><img src="${trapUrl}"><p>ok</p></body></html>`,
      width: 120, height: 60, allowNetwork: true,
    });
    assert.equal(r.res.status, 200);
    assert.equal(trapHits, 0);
  } finally { await s.close(); trap.close(); }
});

test('servidor: body demasiado grande devuelve 413', async () => {
  const s = await serve({ port: 0, maxBodyBytes: 1024 });
  try {
    const r = await post(`${s.url}/render`, { html: '<p>' + 'x'.repeat(4000) + '</p>' });
    assert.equal(r.res.status, 413);
  } finally { await s.close(); }
});

test('servidor: timeout cancela y responde 504', async () => {
  const s = await serve({ port: 0, timeoutMs: 50, allowNetwork: false });
  try {
    const t0 = Date.now();
    const r = await post(`${s.url}/render`, {
      html: '<html><body><p>x</p><script>while(true){}</script></body></html>',
      width: 80, height: 40, js: { timeoutMs: 400 },
    });
    assert.equal(r.res.status, 504);
    assert.ok(Date.now() - t0 < 3000);
  } finally { await s.close(); }
});

test('servidor: pool de workers y caché de renders por hash', async () => {
  const s = await serve({ port: 0, workers: 2, cache: { ttlMs: 60000, maxEntries: 8 }, allowNetwork: false });
  try {
    const health = await (await fetch(`${s.url}/health`)).json();
    assert.equal(health.workers, 2);
    const body = { html: '<html><body style="margin:0;background:#f59e0b;width:120px;height:60px"><p>pool</p></body></html>', width: 120, height: 60 };
    const [a, b] = await Promise.all([
      post(`${s.url}/render`, body),
      post(`${s.url}/render`, { ...body, width: 121, height: 61 }),
    ]);
    assert.equal(a.res.status, 200);
    assert.equal(b.res.status, 200);
    assert.equal(a.res.headers.get('content-type'), 'image/png');
    assert.equal(b.res.headers.get('content-type'), 'image/png');
    assert.notEqual(a.res.headers.get('x-minasuki-cache'), 'hit');

    const cached = await post(`${s.url}/render`, body);
    assert.equal(cached.res.status, 200);
    assert.equal(cached.res.headers.get('x-minasuki-cache'), 'hit');
    assert.equal(Buffer.compare(Buffer.from(cached.text, 'binary'), Buffer.from(a.text, 'binary')), 0);

    const svg = await post(`${s.url}/render`, { ...body, format: 'svg' });
    assert.equal(svg.res.status, 200);
    assert.match(svg.res.headers.get('content-type'), /svg/);
    assert.match(svg.text, /<svg/);
  } finally { await s.close(); }
});

test('servidor: timeout dentro del pool responde 504 y el servidor sigue vivo', async () => {
  const s = await serve({ port: 0, workers: 2, timeoutMs: 900, allowNetwork: false });
  try {
    const slow = await post(`${s.url}/render`, {
      html: '<html><body><p>x</p><script>while(true){}</script></body></html>',
      width: 80, height: 40, js: { timeoutMs: 5000 },
    });
    assert.equal(slow.res.status, 504);
    const ok = await post(`${s.url}/render`, { html: '<html><body><p>vivo</p></body></html>', width: 80, height: 40 });
    assert.equal(ok.res.status, 200);
  } finally { await s.close(); }
});
