import { HttpError } from './ssrf-core.js';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const MAX_REDIRECTS = 4;

const FONT_EXT = { '.ttf': 1, '.otf': 1, '.woff': 1, '.woff2': 1 };
const IMAGE_EXT = { '.png': 1, '.jpg': 1, '.jpeg': 1, '.gif': 1, '.webp': 1, '.svg': 1, '.avif': 1, '.bmp': 1, '.ico': 1 };

function extOf(u) {
  try { return new URL(u).pathname.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] || ''; } catch { return ''; }
}

function typeAllowed(as, contentType, url) {
  const ct = String(contentType || '').toLowerCase().split(';')[0].trim();
  const ext = extOf(url);
  switch (as) {
    case 'image':
      return ct.startsWith('image/') || (!ct && IMAGE_EXT[ext]);
    case 'font':
      return ct.startsWith('font/') || ct === 'application/font-woff' || ct === 'application/x-font-ttf' ||
        ct === 'application/x-font-opentype' || ct === 'application/vnd.ms-opentype' ||
        ((ct === 'application/octet-stream' || !ct) && !!FONT_EXT[ext]);
    case 'css':
      return ct === 'text/css' || (!ct && ext === '.css');
    case 'script':
      return /^(text|application)\/(x-)?(java|ecma)script$/.test(ct) || (!ct && ext === '.js');
    case 'html':
      return ct === 'text/html' || ct === 'application/xhtml+xml' || (!ct && (ext === '.html' || ext === '.htm'));
    case 'raw':
    default:
      return ct.startsWith('image/') || ct.startsWith('font/') || ct.startsWith('text/') ||
        ct === 'application/json' || ct === 'application/xml' || ct === 'application/javascript' ||
        ct === 'application/xhtml+xml' || ct === 'application/font-woff' ||
        ct === 'application/x-font-ttf' || ct === 'application/x-font-opentype' ||
        ct === 'application/vnd.ms-opentype' ||
        (!ct && (IMAGE_EXT[ext] || FONT_EXT[ext] || ext === '.css' || ext === '.js' || ext === '.json' || ext === '.txt'));
  }
}

export const ALLOWED_AS = ['image', 'font', 'css', 'script', 'html', 'raw'];

export async function fetchUpstream(rawUrl, opts = {}) {
  const validateUrl = opts.validateUrl;
  if (typeof validateUrl !== 'function') throw new HttpError(500, 'Validador SSRF no configurado', 'NO_VALIDATOR');
  const as = ALLOWED_AS.includes(opts.as) ? opts.as : 'raw';
  const timeoutMs = opts.timeoutMs ?? Number(process.env.GATEWAY_FETCH_TIMEOUT_MS || 10000);
  const maxBytes = opts.maxBytes ?? Number(process.env.GATEWAY_FETCH_MAX_BYTES || 10 * 1024 * 1024);
  let current;
  try { current = new URL(rawUrl); } catch { throw new HttpError(400, 'URL inválida', 'BAD_URL'); }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  timer.unref?.();
  try {
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
      await validateUrl(current);
      const res = await fetch(current, {
        signal: ctrl.signal,
        redirect: 'manual',
        headers: {
          'user-agent': USER_AGENT,
          'accept': as === 'image' ? 'image/avif,image/webp,image/png,image/svg+xml,image/*,*/*;q=0.5' : '*/*',
        },
      });
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const loc = res.headers.get('location');
        try { await res.body?.cancel?.(); } catch { /* */ }
        if (!loc) throw new HttpError(502, 'Redirección sin Location', 'BAD_REDIRECT');
        if (redirects === MAX_REDIRECTS) throw new HttpError(502, 'Demasiadas redirecciones', 'BAD_REDIRECT');
        try { current = new URL(loc, current); } catch { throw new HttpError(502, 'Redirección inválida', 'BAD_REDIRECT'); }
        continue;
      }
      if (res.status >= 400) {
        try { await res.body?.cancel?.(); } catch { /* */ }
        throw new HttpError(502, `Origen respondió ${res.status}`, 'UPSTREAM_ERROR');
      }
      const contentType = res.headers.get('content-type') || '';
      if (!typeAllowed(as, contentType, current.href)) {
        try { await res.body?.cancel?.(); } catch { /* */ }
        throw new HttpError(415, `Tipo de contenido no permitido para as=${as}: ${contentType || 'desconocido'}`, 'UNSUPPORTED_TYPE');
      }
      const declared = Number(res.headers.get('content-length'));
      if (Number.isFinite(declared) && declared > maxBytes) {
        try { await res.body?.cancel?.(); } catch { /* */ }
        throw new HttpError(413, `Recurso demasiado grande (${declared} bytes)`, 'TOO_LARGE');
      }
      if (opts.headOnly) {
        try { await res.body?.cancel?.(); } catch { /* */ }
        return { status: res.status, contentType, finalUrl: current.href, size: Number.isFinite(declared) ? declared : null, data: Buffer.alloc(0) };
      }
      let data;
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const chunks = [];
        let total = 0;
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.byteLength;
            if (total > maxBytes) {
              try { await reader.cancel(); } catch { /* */ }
              throw new HttpError(413, `Recurso demasiado grande (>${maxBytes} bytes)`, 'TOO_LARGE');
            }
            chunks.push(Buffer.from(value));
          }
        } finally {
          try { reader.releaseLock(); } catch { /* */ }
        }
        data = Buffer.concat(chunks);
      } else {
        data = Buffer.from(await res.arrayBuffer());
        if (data.length > maxBytes) throw new HttpError(413, `Recurso demasiado grande (${data.length} bytes)`, 'TOO_LARGE');
      }
      return { status: 200, data, contentType, finalUrl: current.href, size: data.length };
    }
    throw new HttpError(502, 'Demasiadas redirecciones', 'BAD_REDIRECT');
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if (ctrl.signal.aborted) throw new HttpError(504, 'Tiempo de espera agotado en el origen', 'TIMEOUT');
    if (e?.name === 'AbortError') throw new HttpError(504, 'Tiempo de espera agotado en el origen', 'TIMEOUT');
    throw new HttpError(502, `Error de red: ${e.message}`, 'UPSTREAM_ERROR');
  } finally {
    clearTimeout(timer);
  }
}
