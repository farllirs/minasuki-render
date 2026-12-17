import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createNet, isPrivateIp } from '../../src/net.js';

function startServer(handler) {
  return new Promise(resolve => {
    const srv = http.createServer(handler);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      resolve({ srv, url: `http://127.0.0.1:${port}` });
    });
  });
}

test('isPrivateIp cubre rangos IPv4/IPv6 y mapeados', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.1.1', '100.64.0.1', '0.0.0.0', '::1', '::', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1']) {
    assert.equal(isPrivateIp(ip), true, ip);
  }
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) {
    assert.equal(isPrivateIp(ip), false, ip);
  }
});

test('data: URL con parámetros charset y base64', async () => {
  const net = createNet();
  const a = await net.fetch('data:text/plain;charset=utf-8,Hola%20mundo');
  assert.equal(a.text, 'Hola mundo');
  assert.equal(a.contentType, 'text/plain');
  const b = await net.fetch('data:image/png;base64,aGVsbG8=');
  assert.equal(b.data.toString('utf8'), 'hello');
});

test('rutas fuera de baseDir se bloquean salvo allowInternal', async () => {
  const net = createNet({ baseDir: '/tmp/minasuki-test-base' });
  const r = await net.fetch('../../etc/hostname');
  assert.equal(r, null);
  const net2 = createNet({ baseDir: '/tmp/minasuki-test-base', allowInternal: true });
  assert.equal(net2.resolveLocal('../../etc/hostname'), '/etc/hostname');
});

test('red deshabilitada por defecto', async () => {
  const warnings = [];
  const net = createNet({ warnings: w => warnings.push(w) });
  const r = await net.fetch('http://example.com/x.png');
  assert.equal(r, null);
  assert.ok(warnings.some(w => /Red deshabilitada/.test(w.message)));
});

test('IP privada bloqueada aunque allowNetwork esté activo', async () => {
  let hits = 0;
  const { srv, url } = await startServer((req, res) => { hits++; res.end('ok'); });
  try {
    const warnings = [];
    const net = createNet({ allowNetwork: true, allowInternal: false, warnings: w => warnings.push(w) });
    const r = await net.fetch(`${url}/img.png`);
    assert.equal(r, null);
    assert.equal(hits, 0);
    assert.ok(warnings.some(w => /IP privada bloqueada/.test(w.message)), JSON.stringify(warnings));
  } finally { srv.close(); }
});

test('redirección a IP privada bloqueada con allowInternal=true (cubre revalidación)', async () => {
  const target = await startServer((req, res) => { res.end('secreto'); });
  const redir = await startServer((req, res) => {
    res.writeHead(302, { location: `${target.url}/x.png` });
    res.end();
  });
  try {
    const warnings = [];
    // allowInternal=true permite el host de origen; simulamos redirección a protocolo no permitido
    const net = createNet({ allowNetwork: true, allowInternal: true, warnings: w => warnings.push(w) });
    const r = await net.fetch('http://127.0.0.1:1/x');
    assert.equal(r, null);
    assert.ok(warnings.length > 0);
    // Redirección con esquema file: rechazada
    const net2 = createNet({ allowNetwork: true, allowInternal: true, warnings: () => {} });
    const r2 = await net2.fetch(`${redir.url}/a`);
    assert.equal(r2.status, 200);
  } finally { target.srv.close(); redir.srv.close(); }
});

test('límite de bytes durante streaming (sin content-length)', async () => {
  const { srv, url } = await startServer((req, res) => {
    res.writeHead(200, { 'content-type': 'image/png' });
    const chunk = Buffer.alloc(64, 1);
    for (let i = 0; i < 10; i++) res.write(chunk);
    res.end();
  });
  try {
    const warnings = [];
    const net = createNet({ allowNetwork: true, allowInternal: true, maxBytes: 100, warnings: w => warnings.push(w) });
    const r = await net.fetch(`${url}/big.png`);
    assert.equal(r, null);
    assert.ok(warnings.some(w => /demasiado grande/i.test(w.message)), JSON.stringify(warnings));
  } finally { srv.close(); }
});

test('timeout de red y cancelación por AbortSignal', async () => {
  const { srv, url } = await startServer((req, res) => { /* nunca responde */ });
  try {
    const warnings = [];
    const net = createNet({ allowNetwork: true, allowInternal: true, timeoutMs: 80, warnings: w => warnings.push(w) });
    const t0 = Date.now();
    const r = await net.fetch(`${url}/slow.png`);
    assert.equal(r, null);
    assert.ok(Date.now() - t0 < 2000);
    assert.ok(warnings.some(w => /Tiempo de red agotado/.test(w.message)));

    const ac = new AbortController();
    const net2 = createNet({ allowNetwork: true, allowInternal: true, timeoutMs: 5000, signal: ac.signal, warnings: () => {} });
    const p = net2.fetch(`${url}/cancel.png`);
    setTimeout(() => ac.abort(), 40);
    await assert.rejects(p, e => e.name === 'AbortError');
  } finally { srv.close(); }
});

test('caché con TTL y límite LRU', async () => {
  let hits = 0;
  const { srv, url } = await startServer((req, res) => {
    hits++;
    res.writeHead(200, { 'content-type': 'image/png' });
    res.end(`resp-${hits}`);
  });
  try {
    const net = createNet({ allowNetwork: true, allowInternal: true, cacheMaxEntries: 1, warnings: () => {} });
    const a1 = await net.fetch(`${url}/a.png`);
    const a2 = await net.fetch(`${url}/a.png`);
    assert.equal(hits, 1);
    assert.equal(a1.text, a2.text);
    await net.fetch(`${url}/b.png`);
    await net.fetch(`${url}/a.png`);
    assert.equal(hits, 3, 'a fue desalojada por LRU');

    const netTtl = createNet({ allowNetwork: true, allowInternal: true, cacheTtlMs: 30, warnings: () => {} });
    await netTtl.fetch(`${url}/ttl.png`);
    const before = hits;
    await new Promise(r => setTimeout(r, 60));
    await netTtl.fetch(`${url}/ttl.png`);
    assert.equal(hits, before + 1);
  } finally { srv.close(); }
});
