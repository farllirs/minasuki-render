import { applyBaseHeaders, requireAuth, sendJson } from '../lib/http.js';
import { listProviders } from '../lib/search.js';

export default async function handler(req, res) {
  applyBaseHeaders(res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' }, { Allow: 'GET, OPTIONS' });
  if (!requireAuth(req, res)) return;
  return sendJson(res, 200, {
    ok: true,
    service: 'minasuki-gateway',
    version: '1.0.0',
    authRequired: !!process.env.GATEWAY_TOKEN,
    uptime: typeof process.uptime === 'function' ? Math.round(process.uptime()) : 0,
    providers: {
      web: listProviders('web'),
      images: listProviders('images'),
    },
  });
}
