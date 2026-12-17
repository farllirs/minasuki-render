import { createHash, timingSafeEqual } from 'node:crypto';

export function applyBaseHeaders(res) {
  if (typeof res.setHeader !== 'function') return;
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  const cors = process.env.GATEWAY_CORS;
  if (cors) {
    res.setHeader('Access-Control-Allow-Origin', cors);
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Vary', 'Origin');
  }
}

export function sendJson(res, status, obj, headers = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
}

export function tokenMatches(expected, got) {
  const a = createHash('sha256').update(String(expected)).digest();
  const b = createHash('sha256').update(String(got || '')).digest();
  return timingSafeEqual(a, b);
}

export function requireAuth(req, res) {
  const token = process.env.GATEWAY_TOKEN;
  if (!token) return true;
  const header = String(req.headers?.authorization || '');
  const got = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!tokenMatches(token, got)) {
    sendJson(res, 401, { error: 'No autorizado' });
    return false;
  }
  return true;
}

export function clientIp(req) {
  const cf = req.headers?.['cf-connecting-ip'];
  if (typeof cf === 'string' && cf.trim()) return cf.trim();
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  const real = req.headers?.['x-real-ip'];
  if (typeof real === 'string' && real.trim()) return real.trim();
  return req.socket?.remoteAddress || 'unknown';
}

export function rateLimit({ windowMs = 60000, max = 60, name = 'default' } = {}) {
  const buckets = new Map();
  let lastSweep = Date.now();
  return function check(req) {
    const now = Date.now();
    if (now - lastSweep > windowMs * 10) {
      for (const [k, v] of buckets) if (v.reset <= now) buckets.delete(k);
      lastSweep = now;
    }
    const key = `${name}:${clientIp(req)}`;
    let b = buckets.get(key);
    if (!b || b.reset <= now) {
      b = { count: 0, reset: now + windowMs };
      buckets.set(key, b);
    }
    b.count++;
    if (buckets.size > 5000) {
      const oldest = buckets.keys().next().value;
      buckets.delete(oldest);
    }
    return {
      ok: b.count <= max,
      limit: max,
      remaining: Math.max(0, max - b.count),
      resetMs: Math.max(0, b.reset - now),
    };
  };
}

const limiters = new Map();
export function getRateLimiter(name, opts) {
  if (!limiters.has(name)) limiters.set(name, rateLimit({ ...opts, name }));
  return limiters.get(name);
}

export function applyRateLimit(res, req, limiter) {
  const r = limiter(req);
  if (typeof res.setHeader === 'function') {
    res.setHeader('X-RateLimit-Limit', String(r.limit));
    res.setHeader('X-RateLimit-Remaining', String(r.remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(r.resetMs / 1000)));
  }
  if (!r.ok) {
    sendJson(res, 429, { error: 'Demasiadas peticiones', retryAfterMs: r.resetMs }, { 'Retry-After': String(Math.ceil(r.resetMs / 1000)) });
    return false;
  }
  return true;
}

export function envInt(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}
