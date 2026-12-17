// Búsqueda web e imágenes sin claves de terceros, con cadena de respaldo.
// Fuentes: DuckDuckGo (HTML/Lite/imágenes), Bing HTML, Wikipedia, Google News RSS,
// Openverse, Wikimedia Commons y SearXNG opcional (SEARXNG_URL).

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#x2F': '/', '#x27': "'" };

export function decodeEntities(s) {
  return String(s ?? '').replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (m, ent) => {
    if (NAMED[ent] != null) return NAMED[ent];
    if (ent[0] === '#') {
      const code = ent[1] === 'x' || ent[1] === 'X' ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try { return String.fromCodePoint(code); } catch { /* */ }
      }
    }
    return m;
  });
}

export function stripTags(s) {
  return decodeEntities(String(s ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ').trim();
}

function pruneHttpUrl(u) {
  if (!u) return '';
  try {
    const url = new URL(decodeEntities(String(u).trim()));
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.href;
  } catch { return ''; }
}

export function normalizeDdgLink(href) {
  let u = decodeEntities(String(href || '').trim());
  if (!u) return '';
  try {
    if (u.startsWith('//')) u = 'https:' + u;
    if (u.startsWith('/')) u = 'https://duckduckgo.com' + u;
    const url = new URL(u);
    if (/(^|\.)duckduckgo\.com$/.test(url.hostname) && url.pathname.startsWith('/l/')) {
      const real = url.searchParams.get('uddg');
      if (real) return pruneHttpUrl(real);
    }
    return pruneHttpUrl(url.href);
  } catch { return ''; }
}

export function parseDdgHtml(html, num = 8) {
  const out = [];
  const linkRe = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRe = /<(?:a|div|span)[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|span)>/gi;
  const snippets = [];
  let sm;
  while ((sm = snippetRe.exec(html))) snippets.push(stripTags(sm[1]));
  let m, i = 0;
  while ((m = linkRe.exec(html)) && out.length < num) {
    const url = normalizeDdgLink(m[1]);
    const title = stripTags(m[2]);
    const idx = i++;
    if (!url || !title) continue;
    if (/duckduckgo\.com\/y\.js|[?&]ad_domain=/.test(m[1])) continue;
    out.push({ title, url, snippet: snippets[idx] || '', source: 'duckduckgo' });
  }
  return out;
}

export function parseDdgLite(html, num = 8) {
  const out = [];
  const linkRe = /<a[^>]*class="[^"]*result-link[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRe = /<td[^>]*class="[^"]*result-snippet[^"]*"[^>]*>([\s\S]*?)<\/td>/gi;
  const snippets = [];
  let sm;
  while ((sm = snippetRe.exec(html))) snippets.push(stripTags(sm[1]));
  let m, i = 0;
  while ((m = linkRe.exec(html)) && out.length < num) {
    const url = normalizeDdgLink(m[1]);
    const title = stripTags(m[2]);
    const idx = i++;
    if (!url || !title) continue;
    out.push({ title, url, snippet: snippets[idx] || '', source: 'duckduckgo' });
  }
  return out;
}

export function parseBingHtml(html, num = 8) {
  const out = [];
  const blockRe = /<li[^>]*class="[^"]*b_algo[^"]*"[^>]*>([\s\S]*?)<\/li>/gi;
  let bm;
  while ((bm = blockRe.exec(html)) && out.length < num) {
    const block = bm[1];
    const lm = /<h2[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    if (!lm) continue;
    const url = pruneHttpUrl(lm[1]);
    const title = stripTags(lm[2]);
    if (!url || !title) continue;
    const pm = /<p[^>]*>([\s\S]*?)<\/p>/i.exec(block);
    out.push({ title, url, snippet: pm ? stripTags(pm[1]) : '', source: 'bing' });
  }
  return out;
}

export function parseWikipediaJson(obj, num = 8, lang = 'es') {
  const list = obj?.query?.search;
  if (!Array.isArray(list)) return [];
  return list.slice(0, num).map(r => ({
    title: String(r.title || ''),
    url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(String(r.title || '').replace(/ /g, '_'))}`,
    snippet: stripTags(r.snippet || ''),
    source: 'wikipedia',
  })).filter(r => r.title && r.url);
}

export function parseGoogleNewsRss(xml, num = 8) {
  const out = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = itemRe.exec(xml)) && out.length < num) {
    const item = m[1];
    const title = stripTags(/<title>([\s\S]*?)<\/title>/i.exec(item)?.[1] || '');
    const link = decodeEntities((/<link>([\s\S]*?)<\/link>/i.exec(item)?.[1] || '').trim());
    const desc = stripTags(/<description>([\s\S]*?)<\/description>/i.exec(item)?.[1] || '');
    const url = pruneHttpUrl(link);
    if (!title || !url) continue;
    out.push({ title, url, snippet: desc, source: 'googlenews' });
  }
  return out;
}

export function parseOpenverseJson(obj, num = 8) {
  const list = obj?.results;
  if (!Array.isArray(list)) return [];
  return list.slice(0, num).map(r => {
    const imageUrl = pruneHttpUrl(r.url);
    if (!imageUrl) return null;
    return {
      title: String(r.title || 'Sin título'),
      url: imageUrl,
      imageUrl,
      thumbnail: pruneHttpUrl(r.thumbnail),
      landing: pruneHttpUrl(r.foreign_landing_url),
      width: Number(r.width) || null,
      height: Number(r.height) || null,
      creator: r.creator || null,
      license: r.license || null,
      source: 'openverse',
    };
  }).filter(Boolean);
}

export function parseCommonsJson(obj, num = 8) {
  const pages = obj?.query?.pages;
  if (!pages || typeof pages !== 'object') return [];
  const out = [];
  for (const page of Object.values(pages)) {
    if (out.length >= num) break;
    const ii = page?.imageinfo?.[0];
    if (!ii) continue;
    const imageUrl = pruneHttpUrl(ii.url);
    if (!imageUrl) continue;
    out.push({
      title: String(page.title || '').replace(/^File:/i, ''),
      url: imageUrl,
      imageUrl,
      thumbnail: pruneHttpUrl(ii.thumburl),
      landing: pruneHttpUrl(ii.descriptionurl),
      width: Number(ii.width) || null,
      height: Number(ii.height) || null,
      source: 'wikimedia',
    });
  }
  return out;
}

export function parseDdgImagesJson(obj, num = 8) {
  const list = obj?.results;
  if (!Array.isArray(list)) return [];
  return list.slice(0, num).map(r => {
    const imageUrl = pruneHttpUrl(r.image);
    if (!imageUrl) return null;
    return {
      title: stripTags(r.title || 'Sin título'),
      url: imageUrl,
      imageUrl,
      thumbnail: pruneHttpUrl(r.thumbnail),
      landing: pruneHttpUrl(r.url),
      width: Number(r.width) || null,
      height: Number(r.height) || null,
      source: 'duckduckgo',
    };
  }).filter(Boolean);
}

export function parseSearxngJson(obj, num = 8, type = 'web') {
  const list = obj?.results;
  if (!Array.isArray(list)) return [];
  return list.slice(0, num).map(r => {
    const url = pruneHttpUrl(r.url);
    if (!url) return null;
    if (type === 'images') {
      const imageUrl = pruneHttpUrl(r.img_src || r.url);
      if (!imageUrl) return null;
      return {
        title: String(r.title || 'Sin título'),
        url: imageUrl,
        imageUrl,
        thumbnail: pruneHttpUrl(r.thumbnail_src || r.thumbnail),
        landing: pruneHttpUrl(r.url),
        width: Number(r.width) || null,
        height: Number(r.height) || null,
        source: 'searxng',
      };
    }
    return { title: String(r.title || ''), url, snippet: stripTags(r.content || ''), source: 'searxng' };
  }).filter(Boolean);
}

function mergeSignal(signal, init = {}) {
  return { ...init, signal };
}

async function fetchText(f, url, init = {}) {
  const res = await f(url, init);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function fetchJson(f, url, init = {}) {
  const res = await f(url, init);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const webProviders = [
  {
    id: 'searxng',
    label: 'SearXNG',
    enabled: () => !!process.env.SEARXNG_URL,
    run: async (q, num, f) => {
      const base = String(process.env.SEARXNG_URL).replace(/\/+$/, '');
      const obj = await fetchJson(f, `${base}/search?q=${encodeURIComponent(q)}&format=json&categories=general`, { headers: { accept: 'application/json' } });
      return parseSearxngJson(obj, num, 'web');
    },
  },
  {
    id: 'duckduckgo',
    label: 'DuckDuckGo',
    run: async (q, num, f) => {
      const html = await fetchText(f, 'https://html.duckduckgo.com/html/', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'text/html' },
        body: `q=${encodeURIComponent(q)}&kl=wt-wt`,
      });
      let out = parseDdgHtml(html, num);
      if (!out.length) {
        const lite = await fetchText(f, `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(q)}`, { headers: { accept: 'text/html' } });
        out = parseDdgLite(lite, num);
      }
      return out;
    },
  },
  {
    id: 'bing',
    label: 'Bing',
    run: async (q, num, f) => {
      const html = await fetchText(f, `https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=es&cc=ES&count=${num}`, { headers: { accept: 'text/html' } });
      return parseBingHtml(html, num);
    },
  },
  {
    id: 'wikipedia',
    label: 'Wikipedia',
    run: async (q, num, f) => {
      const lang = process.env.SEARCH_LANG || 'es';
      const obj = await fetchJson(f, `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=${num}&srprop=snippet&format=json&origin=*`, { headers: { accept: 'application/json' } });
      return parseWikipediaJson(obj, num, lang);
    },
  },
  {
    id: 'googlenews',
    label: 'Google News RSS',
    run: async (q, num, f) => {
      const xml = await fetchText(f, `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=es&gl=ES&ceid=ES:es`, { headers: { accept: 'application/rss+xml, application/xml, text/xml' } });
      return parseGoogleNewsRss(xml, num);
    },
  },
];

const imageProviders = [
  {
    id: 'openverse',
    label: 'Openverse',
    run: async (q, num, f) => {
      const obj = await fetchJson(f, `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=${num}&mature=false`, { headers: { accept: 'application/json' } });
      return parseOpenverseJson(obj, num);
    },
  },
  {
    id: 'wikimedia',
    label: 'Wikimedia Commons',
    run: async (q, num, f) => {
      const params = new URLSearchParams({
        action: 'query', generator: 'search', gsrsearch: q, gsrnamespace: '6', gsrlimit: String(num),
        prop: 'imageinfo', iiprop: 'url|size', iiurlwidth: '480', format: 'json', origin: '*',
      });
      const obj = await fetchJson(f, `https://commons.wikimedia.org/w/api.php?${params}`, { headers: { accept: 'application/json' } });
      return parseCommonsJson(obj, num);
    },
  },
  {
    id: 'duckduckgo',
    label: 'DuckDuckGo Imágenes',
    run: async (q, num, f) => {
      const html = await fetchText(f, `https://duckduckgo.com/?q=${encodeURIComponent(q)}&iax=images&ia=images`, { headers: { accept: 'text/html' } });
      const vqd = /vqd=["']?([\d-]+)["']?/.exec(html)?.[1] || /vqd=([\d-]+)/.exec(html)?.[1];
      if (!vqd) throw new Error('vqd no encontrado');
      const obj = await fetchJson(f, `https://duckduckgo.com/i.js?l=es-es&o=json&q=${encodeURIComponent(q)}&vqd=${encodeURIComponent(vqd)}&f=,,,&p=1`, {
        headers: { accept: 'application/json', referer: 'https://duckduckgo.com/' },
      });
      return parseDdgImagesJson(obj, num);
    },
  },
];

function dedupeOrdered(results, limit) {
  const seen = new Set();
  const out = [];
  for (const r of results) {
    const key = (r.url || r.imageUrl || '').toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}

export const WEB_PROVIDERS = webProviders;
export const IMAGE_PROVIDERS = imageProviders;

export function listProviders(type = 'web') {
  const list = type === 'images' ? imageProviders : webProviders;
  return list.filter(p => !p.enabled || p.enabled()).map(p => p.id);
}

export class SearchError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function searchAll(query, opts = {}) {
  const q = String(query ?? '').trim();
  if (!q) throw new SearchError(400, 'Falta q');
  if (q.length > 300) throw new SearchError(400, 'q demasiado largo');
  const type = opts.type === 'images' ? 'images' : 'web';
  const num = Math.max(1, Math.min(20, Number(opts.num) || 8));
  const timeoutMs = Number(opts.timeoutMs ?? process.env.SEARCH_TIMEOUT_MS ?? 4500);
  const fetchImpl = opts.fetchImpl || fetch;
  const requestedSource = opts.source ? String(opts.source).toLowerCase() : null;
  let providers = (type === 'images' ? imageProviders : webProviders).filter(p => !p.enabled || p.enabled());
  if (requestedSource) {
    providers = providers.filter(p => p.id === requestedSource);
    if (!providers.length) throw new SearchError(400, `Fuente desconocida: ${requestedSource}`);
  }

  const started = Date.now();
  const settled = await Promise.allSettled(providers.map(async p => {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    timer.unref?.();
    const t0 = Date.now();
    try {
      const f = (url, init = {}) => fetchImpl(url, mergeSignal(ac.signal, {
        ...init,
        headers: { 'user-agent': UA, ...(init.headers || {}) },
      }));
      const results = await p.run(q, num, f);
      return { id: p.id, label: p.label, ok: true, count: results.length, ms: Date.now() - t0, results };
    } catch (e) {
      const msg = ac.signal.aborted ? `timeout (${timeoutMs}ms)` : (e?.message || String(e));
      return { id: p.id, label: p.label, ok: false, count: 0, ms: Date.now() - t0, error: msg, results: [] };
    } finally {
      clearTimeout(timer);
    }
  }));

  const report = [];
  const collected = [];
  for (const s of settled) {
    if (s.status === 'fulfilled') {
      const v = s.value;
      report.push({ id: v.id, label: v.label, ok: v.ok, count: v.count, ms: v.ms, ...(v.error ? { error: v.error } : {}) });
      if (v.ok) collected.push(...v.results);
    } else {
      report.push({ id: 'unknown', ok: false, error: s.reason?.message || String(s.reason), count: 0 });
    }
  }
  const results = dedupeOrdered(collected, num);
  return { query: q, type, results, providers: report, ms: Date.now() - started, cached: false };
}

export { UA as SEARCH_USER_AGENT };
