import { createServer } from 'node:http';
import { imageSize } from 'image-size';
import { render } from './index.js';

const FORMATS = ['png', 'jpeg', 'webp', 'svg', 'gif', 'apng', 'raw'];
const MIME = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  gif: 'image/gif',
  apng: 'image/apng',
  raw: 'application/octet-stream',
};

export async function serve(opts = {}) {
  const port = opts.port ?? 3000;
  const host = opts.host ?? '127.0.0.1';
  const token = opts.token || null;
  const maxBody = opts.maxBodyBytes ?? 2 * 1024 * 1024;
  const maxPixels = opts.maxPixels ?? 4096 * 4096;
  const maxFrames = opts.maxFrames ?? 300;
  const timeoutMs = opts.timeoutMs ?? 30000;
  const maxConcurrent = opts.maxConcurrent ?? 2;
  const maxQueue = opts.maxQueue ?? 32;
  const baseDir = opts.baseDir;
  const allowNetwork = !!opts.allowNetwork;

  let active = 0;
  const queue = [];

  const acquire = () => new Promise((resolve, reject) => {
    if (active < maxConcurrent) { active++; resolve(); return; }
    if (queue.length >= maxQueue) { reject(Object.assign(new Error('Servidor ocupado'), { status: 503 })); return; }
    queue.push({ resolve, reject });
  });
  const release = () => {
    active--;
    const next = queue.shift();
    if (next) { active++; next.resolve(); }
  };

  const server = createServer(async (req, res) => {
    const started = Date.now();
    try {
      if (req.method === 'GET' && req.url === '/health') {
        return sendJson(res, 200, { ok: true, uptime: process.uptime(), active, queued: queue.length, formats: FORMATS });
      }
      if (req.method === 'GET' && req.url === '/formats') {
        return sendJson(res, 200, { formats: FORMATS, mime: MIME });
      }
      if (req.method !== 'POST' || (req.url !== '/render' && !req.url.startsWith('/render?'))) {
        return sendJson(res, 404, { error: 'No encontrado' });
      }
      if (token) {
        const header = req.headers.authorization || '';
        const got = header.startsWith('Bearer ') ? header.slice(7) : '';
        if (got !== token) return sendJson(res, 401, { error: 'No autorizado' });
      }

      const query = new URL(req.url, 'http://localhost').searchParams;
      const body = await readBody(req, maxBody);
      let payload;
      let isHtml = false;
      const ctype = String(req.headers['content-type'] || '').toLowerCase();
      if (ctype.includes('application/json')) {
        try { payload = JSON.parse(body); } catch { return sendJson(res, 422, { error: 'JSON inválido' }); }
        if (!payload || typeof payload !== 'object') return sendJson(res, 422, { error: 'Payload vacío' });
      } else if (ctype.includes('text/html') || (!ctype && body.trim().startsWith('<'))) {
        payload = { html: body };
        isHtml = true;
      } else {
        try { payload = JSON.parse(body); } catch { payload = { html: body }; }
      }
      if (!payload.html || typeof payload.html !== 'string') return sendJson(res, 422, { error: 'Falta html' });

      const ro = normalizeOptions(payload, query, isHtml, { baseDir, allowNetwork, maxPixels, maxFrames });
      if (ro.error) return sendJson(res, 422, { error: ro.error });

      await acquire();
      let output;
      try {
        output = await withTimeout(render(payload.html, ro.opts), timeoutMs);
      } finally { release(); }

      const format = ro.opts.format;
      if (format === 'svg') {
        const text = String(output);
        if (query.get('json') === '1') return sendJson(res, 200, { format, data: Buffer.from(text).toString('base64') });
        res.writeHead(200, { 'Content-Type': MIME.svg, 'Cache-Control': 'no-store' });
        return res.end(text);
      }
      if (format === 'raw') {
        if (query.get('json') === '1') return sendJson(res, 200, { format, width: output.width, height: output.height, data: Buffer.from(output.data).toString('base64') });
        res.writeHead(200, { 'Content-Type': MIME.raw, 'X-Width': String(output.width), 'X-Height': String(output.height) });
        return res.end(Buffer.from(output.data));
      }
      if (query.get('json') === '1') {
        let width = ro.opts.width, height = ro.opts.height;
        try { const dim = imageSize(output); width = dim.width; height = dim.height; } catch { /* tamaño desconocido */ }
        return sendJson(res, 200, { format, width, height, data: Buffer.from(output).toString('base64') });
      }
      res.writeHead(200, { 'Content-Type': MIME[format] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(output);
    } catch (e) {
      const status = e.status || 500;
      if (status === 413) return sendJson(res, 413, { error: e.message });
      if (status === 504) return sendJson(res, 504, { error: 'Tiempo de render agotado' });
      if (status === 503) return sendJson(res, 503, { error: e.message });
      return sendJson(res, status, { error: e.message || 'Error interno', ms: Date.now() - started });
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve());
  });
  const actualPort = server.address().port;
  return {
    port: actualPort,
    url: `http://${host}:${actualPort}`,
    close: () => new Promise(resolve => server.close(resolve)),
  };
}

function normalizeOptions(payload, query, isHtml, limits) {
  const pick = key => payload[key] !== undefined ? payload[key] : query.get(key) ?? undefined;
  const num = (key, fallback) => {
    const v = pick(key);
    if (v === undefined || v === null || v === '') return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  };
  const bool = key => {
    const v = pick(key);
    return v === true || v === '1' || v === 'true';
  };

  const width = num('width', 800);
  let height = pick('height');
  if (height === undefined || height === null || height === '') height = undefined;
  else if (height !== 'auto') { height = Number(height); if (!Number.isFinite(height)) return { error: 'height inválido' }; }
  const scale = num('scale', 1);
  const format = String(pick('format') || 'png').toLowerCase();
  if (!FORMATS.includes(format)) return { error: `Formato no soportado: ${format}` };
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(scale) || scale <= 0 || scale > 8) return { error: 'width/scale inválidos' };
  const h = height === 'auto' ? 0 : (height ?? 1);
  if (width * Math.max(h, 1) * scale * scale > limits.maxPixels) return { error: 'Viewport demasiado grande' };

  let vars = pick('vars');
  if (typeof vars === 'string') { try { vars = JSON.parse(vars); } catch { vars = undefined; } }
  if (vars && typeof vars !== 'object') return { error: 'vars inválido' };

  let animate = payload.animate !== undefined ? payload.animate : undefined;
  if (animate === undefined && (format === 'gif' || format === 'apng')) animate = true;
  if (typeof animate === 'object' && animate) {
    if (animate.fps != null && !(Number(animate.fps) > 0 && Number(animate.fps) <= 60)) return { error: 'fps inválido' };
    if (animate.duration != null && !(Number(animate.duration) > 0 && Number(animate.duration) <= 60)) return { error: 'duration inválida' };
    if (animate.fps && animate.duration && Number(animate.fps) * Number(animate.duration) > limits.maxFrames) return { error: 'Demasiados frames' };
  }
  if (format === 'gif' || format === 'apng') {
    const fps = (animate && animate.fps) || 10;
    const duration = (animate && animate.duration) || 2;
    if (fps * duration > limits.maxFrames) return { error: 'Demasiados frames' };
  }

  const opts = {
    width,
    height,
    scale,
    format,
    quality: num('quality', 90),
    background: pick('background'),
    vars,
    baseDir: limits.baseDir,
    allowNetwork: payload.allowNetwork !== undefined ? !!payload.allowNetwork : limits.allowNetwork,
    js: payload.js !== undefined ? payload.js : true,
    animate,
    gif: payload.gif,
    svg: payload.svg,
    media: payload.media,
    fonts: payload.fonts,
    warnings: w => { if (process.env.MINASUKI_DEBUG) console.warn('[render]', w.code, w.message); },
  };
  if (opts.background === undefined) delete opts.background;
  if (opts.vars === undefined) delete opts.vars;
  if (opts.gif === undefined) delete opts.gif;
  if (opts.svg === undefined) delete opts.svg;
  if (opts.media === undefined) delete opts.media;
  if (opts.fonts === undefined) delete opts.fonts;
  return { opts };
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Body demasiado grande'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function withTimeout(promise, ms) {
  let timer;
  const t = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { status: 504 })), ms);
    timer.unref?.();
  });
  return Promise.race([promise, t]).finally(() => clearTimeout(timer));
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
