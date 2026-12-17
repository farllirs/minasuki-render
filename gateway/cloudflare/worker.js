import { assertAllowedUrlEdge } from '../lib/edge-ssrf.js';

// Entrada para Cloudflare Workers (módulo ES). Reutiliza exactamente los
// mismos handlers, auth, rate limit, caché y validaciones que la versión
// Vercel, adaptando Request/Response Web al contrato req/res de Node.

import healthHandler from '../api/health.js';
import searchHandler from '../api/search.js';
import { createFetchHandlerCore } from '../lib/fetch-handler-core.js';

const fetchHandler = createFetchHandlerCore(null, { validateUrl: assertAllowedUrlEdge });
const imageHandler = createFetchHandlerCore('image', { validateUrl: assertAllowedUrlEdge });

const routes = {
  '/api/health': healthHandler,
  '/api/search': searchHandler,
  '/api/fetch': fetchHandler,
  '/api/image': imageHandler,
};

function toNodeRequest(request, url) {
  const headers = {};
  for (const [k, v] of request.headers) headers[k.toLowerCase()] = v;
  return {
    method: request.method,
    url: url.pathname + url.search,
    headers,
    socket: { remoteAddress: headers['cf-connecting-ip'] || headers['x-forwarded-for'] || 'unknown' },
  };
}

function createCaptureRes() {
  const res = {
    status: 200,
    headers: {},
    body: null,
    setHeader(name, value) {
      this.headers[String(name).toLowerCase()] = String(value);
    },
    writeHead(status, headers) {
      this.status = status;
      if (headers) {
        for (const [k, v] of Object.entries(headers)) this.setHeader(k, v);
      }
      return this;
    },
    end(body) {
      if (body !== undefined && body !== null) this.body = body;
      return this;
    },
  };
  return res;
}

async function dispatch(request) {
  let url;
  try { url = new URL(request.url); } catch {
    return new Response(JSON.stringify({ error: 'URL inválida' }), {
      status: 400,
      headers: { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' },
    });
  }
  const handler = routes[url.pathname] || (url.pathname === '/api' || url.pathname === '/' ? healthHandler : null);
  if (!handler) {
    return new Response(JSON.stringify({ error: 'No encontrado' }), {
      status: 404,
      headers: { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' },
    });
  }
  const req = toNodeRequest(request, url);
  const res = createCaptureRes();
  try {
    await handler(req, res);
  } catch (e) {
    const msg = e?.message || 'Error inesperado';
    res.status = 500;
    res.headers['content-type'] = 'application/json; charset=utf-8';
    res.body = JSON.stringify({ error: msg });
  }
  const init = { status: res.status, headers: res.headers };
  if (res.body === null || res.status === 204 || res.status === 304 || res.status === 205) {
    return new Response(null, init);
  }
  return new Response(res.body, init);
}

export default {
  async fetch(request) {
    return dispatch(request);
  },
};

export { dispatch as handleRequest };
