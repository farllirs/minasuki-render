import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../gateway/cloudflare/worker.js';

const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

function withEnv(vars, fn) {
  const prev = {};
  for (const k of Object.keys(vars)) prev[k] = process.env[k];
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  return Promise.resolve().then(fn).finally(() => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
}

async function withFetch(mock, fn) {
  const prev = globalThis.fetch;
  globalThis.fetch = mock;
  try { return await fn(); } finally { globalThis.fetch = prev; }
}

test('worker Cloudflare: /api/health con auth, cabeceras y proveedores', async () => {
  await withEnv({ GATEWAY_TOKEN: 'edge-token' }, async () => {
    const noAuth = await worker.fetch(new Request('https://gw.test/api/health'));
    assert.equal(noAuth.status, 401);
    assert.equal(noAuth.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(noAuth.headers.get('x-frame-options'), 'DENY');

    const res = await worker.fetch(new Request('https://gw.test/api/health', {
      headers: { authorization: 'Bearer edge-token' },
    }));
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.authRequired, true);
    assert.ok(body.providers.web.includes('wikipedia'));
    assert.ok(body.providers.images.includes('commons') || body.providers.images.includes('wikimedia') || body.providers.images.length > 0);
  });
});

test('worker Cloudflare: /api/fetch exige auth, valida SSRF y respeta redirects', async () => {
  const seen = [];
  const mock = async (input) => {
    const u = String(input);
    seen.push(u);
    if (u === 'https://example.com/pic.png') {
      return new Response(PNG_1X1, { status: 200, headers: { 'content-type': 'image/png' } });
    }
    if (u === 'https://example.com/redir.png') {
      return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/privado.png' } });
    }
    return new Response('no', { status: 404 });
  };
  await withEnv({ GATEWAY_TOKEN: undefined, GATEWAY_ALLOW_PRIVATE: undefined }, () => withFetch(mock, async () => {
    const blocked = await worker.fetch(new Request('https://gw.test/api/fetch?url=http%3A%2F%2F127.0.0.1%2Fsecret&as=raw'));
    assert.equal(blocked.status, 403);
    assert.equal(seen.length, 0, 'no debe hacer fetch a IP privada');
    assert.equal((await blocked.json()).code, 'BLOCKED_IP');

    const localhost = await worker.fetch(new Request('https://gw.test/api/image?url=http%3A%2F%2Flocalhost%2Fa.png'));
    assert.equal(localhost.status, 403);

    const redir = await worker.fetch(new Request('https://gw.test/api/fetch?url=https%3A%2F%2Fexample.com%2Fredir.png&as=image'));
    assert.equal(redir.status, 403);
    assert.deepEqual(seen, ['https://example.com/redir.png']);

    const ok = await worker.fetch(new Request('https://gw.test/api/image?url=https%3A%2F%2Fexample.com%2Fpic.png'));
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('content-type'), 'image/png');
    assert.equal(ok.headers.get('cache-control'), 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
    const bytes = Buffer.from(await ok.arrayBuffer());
    assert.deepEqual(bytes, PNG_1X1);
  }));
});

test('worker Cloudflare: /api/search usa las mismas fuentes y valida parámetros', async () => {
  const seen = [];
  const mock = async (input) => {
    const u = String(input);
    seen.push(u);
    if (u.includes('es.wikipedia.org/w/api.php')) {
      return new Response(JSON.stringify({
        query: { search: [{ title: 'Minasuki Render', snippet: 'Motor <span>HTML</span>' }] },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response('no', { status: 500 });
  };
  await withEnv({ GATEWAY_TOKEN: 'edge-token' }, () => withFetch(mock, async () => {
    const auth = { authorization: 'Bearer edge-token' };
    const noAuth = await worker.fetch(new Request('https://gw.test/api/search?q=x'));
    assert.equal(noAuth.status, 401);

    const bad = await worker.fetch(new Request('https://gw.test/api/search?q=x&type=video', { headers: auth }));
    assert.equal(bad.status, 400);

    const res = await worker.fetch(new Request('https://gw.test/api/search?q=minasuki&type=web&num=3&source=wikipedia', { headers: auth }));
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.query, 'minasuki');
    assert.equal(body.results.length, 1);
    assert.equal(body.results[0].source, 'wikipedia');
    assert.equal(body.results[0].url, 'https://es.wikipedia.org/wiki/Minasuki_Render');
    assert.equal(body.results[0].snippet, 'Motor HTML');
    assert.ok(seen.some(u => u.includes('es.wikipedia.org')));

    const missing = await worker.fetch(new Request('https://gw.test/no-existe', { headers: auth }));
    assert.equal(missing.status, 404);
  }));
});
