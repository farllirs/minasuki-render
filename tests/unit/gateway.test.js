import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  parseDdgHtml, parseDdgLite, parseBingHtml, parseWikipediaJson, parseGoogleNewsRss,
  parseOpenverseJson, parseCommonsJson, parseDdgImagesJson, parseSearxngJson,
  searchAll, SearchError, normalizeDdgLink,
} from '../../gateway/lib/search.js';
import fetchHandler from '../../gateway/api/fetch.js';
import healthHandler from '../../gateway/api/health.js';
import searchHandler from '../../gateway/api/search.js';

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

function startServer(handler) {
  return new Promise(resolve => {
    const srv = http.createServer(handler);
    srv.listen(0, '127.0.0.1', () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });
}

function getJson(url) {
  return fetch(url).then(async r => ({ status: r.status, headers: r.headers, body: await r.json() }));
}

test('gateway parsers: DDG html y lite', () => {
  const html = `<div class="result results_links">
    <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fejemplo.com%2Fa%3Fx%3D1&amp;rut=abc">Título &amp; <b>uno</b></a>
    <a class="result__snippet" href="#">Resumen <b>uno</b></a>
    <a class="result__a" href="https://duckduckgo.com/y.js?ad_domain=spam.com">Anuncio</a>
  </div>
  <div class="result"><a class="result__a" href="https://otro.test/b">Otro</a><a class="result__snippet">Resumen dos</a></div>`;
  const r = parseDdgHtml(html, 5);
  assert.equal(r.length, 2);
  assert.equal(r[0].title, 'Título & uno');
  assert.equal(r[0].url, 'https://ejemplo.com/a?x=1');
  assert.equal(r[0].snippet, 'Resumen uno');
  assert.equal(r[1].url, 'https://otro.test/b');
  assert.equal(r[1].source, 'duckduckgo');
  assert.equal(normalizeDdgLink('javascript:alert(1)'), '');
  const lite = `<a class="result-link" href="https://a.test/">A</a><td class="result-snippet">Snippet A</td>`;
  assert.equal(parseDdgLite(lite, 3)[0].url, 'https://a.test/');
  assert.equal(parseDdgLite(lite, 3)[0].snippet, 'Snippet A');
});

test('gateway parsers: Bing, Wikipedia y Google News', () => {
  const bing = `<ol><li class="b_algo"><h2><a href="https://bing.test/1">Bing <strong>Uno</strong></a></h2><p>Descripción uno</p></li></ol>`;
  const b = parseBingHtml(bing, 5);
  assert.equal(b.length, 1);
  assert.equal(b[0].url, 'https://bing.test/1');
  assert.equal(b[0].title, 'Bing Uno');
  assert.equal(b[0].snippet, 'Descripción uno');

  const wiki = { query: { search: [{ title: 'Minasuki Render', snippet: 'Motor <span>HTML</span>' }] } };
  const w = parseWikipediaJson(wiki, 5, 'es');
  assert.equal(w[0].url, 'https://es.wikipedia.org/wiki/Minasuki_Render');
  assert.equal(w[0].snippet, 'Motor HTML');

  const rss = `<rss><channel><item><title><![CDATA[Noticia &amp; más]]></title><link>https://news.test/n</link><description>Resumen</description></item></channel></rss>`;
  const n = parseGoogleNewsRss(rss, 5);
  assert.equal(n[0].title, 'Noticia & más');
  assert.equal(n[0].url, 'https://news.test/n');
});

test('gateway parsers: imágenes Openverse, Commons, DDG y SearXNG', () => {
  const ov = parseOpenverseJson({ results: [{ title: 'Foto', url: 'https://img.test/a.jpg', thumbnail: 'https://img.test/t.jpg', width: 800, height: 600, creator: 'Ana', license: 'cc0' }] }, 5);
  assert.equal(ov[0].imageUrl, 'https://img.test/a.jpg');
  assert.equal(ov[0].width, 800);

  const cm = parseCommonsJson({ query: { pages: { 1: { title: 'File:Gato.jpg', imageinfo: [{ url: 'https://upload.test/gato.jpg', thumburl: 'https://upload.test/t.jpg', descriptionurl: 'https://commons.test/gato', width: 1200, height: 900 }] } } } }, 5);
  assert.equal(cm[0].title, 'Gato.jpg');
  assert.equal(cm[0].imageUrl, 'https://upload.test/gato.jpg');

  const ddg = parseDdgImagesJson({ results: [{ title: 'Perro', image: 'https://img.test/perro.png', thumbnail: 'https://img.test/pt.png', url: 'https://site.test/perro', width: 100, height: 50 }] }, 5);
  assert.equal(ddg[0].imageUrl, 'https://img.test/perro.png');
  assert.equal(ddg[0].landing, 'https://site.test/perro');

  const sx = parseSearxngJson({ results: [{ title: 'X', url: 'https://x.test', content: '<b>hola</b>' }] }, 5, 'web');
  assert.equal(sx[0].snippet, 'hola');
});

test('gateway searchAll: cadena de respaldo con fuentes simuladas', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push(String(url));
    const u = String(url);
    const json = obj => ({ ok: true, status: 200, async json() { return obj; }, async text() { return JSON.stringify(obj); } });
    const html = s => ({ ok: true, status: 200, async text() { return s; } });
    if (u.includes('html.duckduckgo.com')) return html(`<a class="result__a" href="https://ddg.test/1">DDG Uno</a><a class="result__snippet">S1</a>`);
    if (u.includes('bing.com')) throw new Error('bing caido');
    if (u.includes('wikipedia.org')) return json({ query: { search: [{ title: 'Wiki', snippet: 'S2' }] } });
    if (u.includes('news.google.com')) return html(`<item><title>News</title><link>https://news.test/3</link><description>D3</description></item>`);
    if (u.includes('api.openverse.org')) return json({ results: [{ title: 'OV', url: 'https://img.test/ov.jpg', thumbnail: 'https://img.test/t.jpg', width: 10, height: 20 }] });
    if (u.includes('commons.wikimedia.org')) return json({ query: { pages: { 1: { title: 'File:CM.jpg', imageinfo: [{ url: 'https://upload.test/cm.jpg', thumburl: 'https://upload.test/t.jpg', width: 30, height: 40 }] } } } });
    if (u.startsWith('https://duckduckgo.com/?q=')) return html(`<div vqd="4-12345"></div>`);
    if (u.includes('duckduckgo.com/i.js')) return json({ results: [{ title: 'DDG IMG', image: 'https://img.test/ddg.jpg', thumbnail: 'https://img.test/t.jpg', url: 'https://site.test', width: 50, height: 60 }] });
    throw new Error('URL inesperada: ' + u);
  };

  const web = await searchAll('prueba', { type: 'web', num: 5, fetchImpl });
  assert.ok(web.results.length >= 2);
  assert.equal(web.results[0].url, 'https://ddg.test/1');
  assert.ok(web.providers.find(p => p.id === 'bing').ok === false);
  assert.ok(web.providers.find(p => p.id === 'duckduckgo').ok === true);
  assert.ok(calls.some(u => u.includes('html.duckduckgo.com')));

  const web2 = await searchAll('prueba', { type: 'web', num: 3, source: 'wikipedia', fetchImpl });
  assert.equal(web2.results.length, 1);
  assert.equal(web2.results[0].source, 'wikipedia');

  const img = await searchAll('gato', { type: 'images', num: 5, fetchImpl });
  assert.equal(img.results.length, 3);
  assert.ok(img.results.every(r => r.imageUrl && r.source));

  await assert.rejects(() => searchAll('x', { source: 'inexistente', fetchImpl }), e => e instanceof SearchError && e.status === 400);
  await assert.rejects(() => searchAll('   ', { fetchImpl }), e => e instanceof SearchError && e.status === 400);
});

test('gateway handlers: health, auth y search validan parámetros', async () => {
  const { srv, base } = await startServer((req, res) => {
    if (req.url.startsWith('/api/health')) return healthHandler(req, res);
    if (req.url.startsWith('/api/search')) return searchHandler(req, res);
    res.writeHead(404); res.end();
  });
  try {
    await withEnv({ GATEWAY_TOKEN: undefined }, async () => {
      const h = await getJson(`${base}/api/health`);
      assert.equal(h.status, 200);
      assert.equal(h.body.ok, true);
      assert.ok(h.body.providers.web.includes('wikipedia'));
      assert.ok(h.body.providers.images.includes('openverse'));
      assert.equal(h.headers.get('x-content-type-options'), 'nosniff');
      const badType = await getJson(`${base}/api/search?q=x&type=videos`);
      assert.equal(badType.status, 400);
      const noQ = await getJson(`${base}/api/search?q=`);
      assert.equal(noQ.status, 400);
    });
    await withEnv({ GATEWAY_TOKEN: 'tok123' }, async () => {
      const unauth = await getJson(`${base}/api/health`);
      assert.equal(unauth.status, 401);
      const res = await fetch(`${base}/api/health`, { headers: { authorization: 'Bearer tok123' } });
      assert.equal(res.status, 200);
    });
  } finally { srv.close(); }
});

test('gateway fetch handler: proxy, allowlist, redirects, límite, auth y rate headers', async () => {
  const origin = await startServer((req, res) => {
    if (req.url === '/img.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(Buffer.from([1, 2, 3, 4])); return; }
    if (req.url === '/page.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<h1>x</h1>'); return; }
    if (req.url === '/redir') { res.writeHead(302, { location: `${origin.base}/img.png` }); res.end(); return; }
    if (req.url === '/redir-file') { res.writeHead(302, { location: 'file:///etc/passwd' }); res.end(); return; }
    if (req.url === '/big') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(Buffer.alloc(500, 1)); return; }
    res.writeHead(404); res.end();
  });
  const gw = await startServer((req, res) => fetchHandler(req, res));
  try {
    await withEnv({ GATEWAY_ALLOW_PRIVATE: '1', GATEWAY_TOKEN: undefined, GATEWAY_FETCH_MAX_BYTES: '200' }, async () => {
      const ok = await fetch(`${gw.base}/api/fetch?url=${encodeURIComponent(origin.base + '/img.png')}&as=image`);
      assert.equal(ok.status, 200);
      assert.equal(ok.headers.get('content-type'), 'image/png');
      assert.equal(ok.headers.get('x-ratelimit-limit'), '300');
      assert.deepEqual([...new Uint8Array(await ok.arrayBuffer())], [1, 2, 3, 4]);

      const badType = await fetch(`${gw.base}/api/fetch?url=${encodeURIComponent(origin.base + '/page.html')}&as=image`);
      assert.equal(badType.status, 415);

      const redir = await fetch(`${gw.base}/api/fetch?url=${encodeURIComponent(origin.base + '/redir')}&as=image`);
      assert.equal(redir.status, 200);
      assert.equal(redir.headers.get('content-type'), 'image/png');

      const fileRedir = await fetch(`${gw.base}/api/fetch?url=${encodeURIComponent(origin.base + '/redir-file')}&as=image`);
      assert.equal(fileRedir.status, 400);

      const big = await fetch(`${gw.base}/api/fetch?url=${encodeURIComponent(origin.base + '/big')}&as=image`);
      assert.equal(big.status, 413);

      const missing = await fetch(`${gw.base}/api/fetch`);
      assert.equal(missing.status, 400);

      const file = await fetch(`${gw.base}/api/fetch?url=${encodeURIComponent('file:///etc/passwd')}&as=raw`);
      assert.equal(file.status, 400);

      const badAs = await fetch(`${gw.base}/api/fetch?url=${encodeURIComponent(origin.base + '/img.png')}&as=exe`);
      assert.equal(badAs.status, 400);
    });
    await withEnv({ GATEWAY_ALLOW_PRIVATE: '1', GATEWAY_TOKEN: 'tok' }, async () => {
      const noAuth = await fetch(`${gw.base}/api/fetch?url=${encodeURIComponent(origin.base + '/img.png')}&as=image`);
      assert.equal(noAuth.status, 401);
      const auth = await fetch(`${gw.base}/api/fetch?url=${encodeURIComponent(origin.base + '/img.png')}&as=image`, { headers: { authorization: 'Bearer tok' } });
      assert.equal(auth.status, 200);
    });
    await withEnv({ GATEWAY_ALLOW_PRIVATE: '0', GATEWAY_TOKEN: undefined }, async () => {
      const priv = await fetch(`${gw.base}/api/fetch?url=${encodeURIComponent(origin.base + '/img.png')}&as=image`);
      assert.equal(priv.status, 403);
    });
  } finally { gw.srv.close(); origin.srv.close(); }
});
