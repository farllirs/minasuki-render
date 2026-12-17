# Minasuki Gateway

Pasarela propia para dar acceso a internet a `minasuki-render` sin claves de terceros ni servicios de pago. Se despliega en **Vercel** (funciones Node) o en **Cloudflare Workers** (adaptador Web incluido en `cloudflare/worker.js`), y se usa desde su dominio o subdominio. Ambos despliegues comparten exactamente los mismos endpoints, auth, rate limit, caché y validaciones SSRF.

## Endpoints

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/health` | Estado, versión y fuentes disponibles. |
| GET | `/api/search?q=&type=web\|images&num=8&source=` | Búsqueda web o de imágenes normalizada. |
| GET | `/api/fetch?url=&as=image\|font\|css\|script\|html\|raw` | Proxy controlado de recursos (imágenes, CSS, fuentes, etc.). |
| GET | `/api/image?url=` | Atajo de `/api/fetch` con `as=image`. |

### Fuentes de búsqueda (sin claves)

- **Web**: SearXNG (opcional, `SEARXNG_URL`), DuckDuckGo HTML/Lite, Bing HTML, Wikipedia REST, Google News RSS.
- **Imágenes**: Openverse API, Wikimedia Commons API, DuckDuckGo Imágenes.

Cada respuesta de `/api/search` incluye `{ query, type, results, providers: [{ id, ok, count, ms, error? }], ms, cached }`.
Los resultados web son `{ title, url, snippet, source }`; los de imágenes añaden `imageUrl`, `thumbnail`, `landing`, `width`, `height`.

### Seguridad

- Sin `GATEWAY_TOKEN` la pasarela es pública (protegida por rate limit por IP y allowlist de contenido). Con `GATEWAY_TOKEN` exige `Authorization: Bearer <token>` (comparación en tiempo constante).
- `/api/fetch` bloquea `localhost`, dominios internos, IPs privadas/reservadas (IPv4, IPv6 y mapeadas), credenciales en URL, protocolos distintos de `http(s)`, revalida cada redirección, limita tamaño en streaming (10 MB por defecto) y solo sirve tipos permitidos según `as`.
- Rate limit en memoria por instancia: 60 búsquedas/min y 300 descargas/min (configurable por env).
- Caché de búsqueda en memoria (5 min) + `Cache-Control` para CDN de Vercel; recursos con `s-maxage=86400`.

## Prueba gratuita sin cuenta ni dominio (recomendado para validar)

La pasarela se puede probar en un dominio temporal `*.workers.dev` de Cloudflare sin iniciar sesión, sin vincular cuenta ni dominio propio:

```bash
cd gateway
wrangler deploy --temporary
```

Wrangler crea una cuenta temporal anónima (el despliegue es válido ~60 minutos y muestra una URL de reclamo opcional) y devuelve una URL como `https://minasuki-gateway.<nombre-aleatorio>.workers.dev`. Sin `GATEWAY_TOKEN` la prueba es pública y solo para validar; para un despliegue permanente use la sección siguiente y defina el secreto. En Vercel, `vercel deploy --temporary` puede exigir iniciar sesión según la cuenta, así que no es necesario para esta prueba.

## Despliegue permanente en Vercel

1. Instale la CLI de Vercel (`npm i -g vercel`) e inicie sesión (`vercel login`) solo si desea un despliegue permanente en su cuenta.
2. Desde esta carpeta:
   ```bash
   cd gateway
   vercel --prod
   ```
3. En el panel de Vercel del proyecto, **Settings → Domains**, añada su subdominio (por ejemplo `render-api.su-dominio.com`) y cree el registro DNS que indique Vercel (normalmente `CNAME` a `cname.vercel-dns.com`).
4. En **Settings → Environment Variables**, defina `GATEWAY_TOKEN` con una cadena aleatoria larga (recomendado) y, si quiere, `SEARCH_LANG`, límites, etc. (ver `.env.example`). Redespliegue si cambia variables.
5. Compruebe:
   ```bash
   curl -H "Authorization: Bearer SU_TOKEN" https://render-api.su-dominio.com/api/health
   curl -H "Authorization: Bearer SU_TOKEN" "https://render-api.su-dominio.com/api/search?q=minasuki&type=web&num=5"
   curl -H "Authorization: Bearer SU_TOKEN" -o foto.jpg "https://render-api.su-dominio.com/api/image?url=https%3A%2F%2Fejemplo.com%2Ffoto.jpg"
   ```

## Despliegue permanente en Cloudflare Workers (alternativa)

`wrangler.toml` y `cloudflare/worker.js` permiten publicar la misma pasarela en el plan gratuito de Cloudflare. Requiere `nodejs_compat` (ya configurado). Para una prueba sin cuenta use `wrangler deploy --temporary` (ver arriba); para un despliegue permanente:

1. Instale Wrangler (`npm i -g wrangler`; en Termux/Android el binario local de `workerd` no ejecuta, pero `wrangler deploy` funciona sin él).
2. Inicie sesión:
   ```bash
   cd gateway
   wrangler login
   # o en entornos sin navegador local:
   wrangler login --device --browser=false
   ```
3. Defina el secreto opcional (recomendado) y despliegue:
   ```bash
   wrangler secret put GATEWAY_TOKEN   # pegue una cadena aleatoria larga
   wrangler deploy
   ```
   Wrangler imprime la URL `https://minasuki-gateway.<subdominio>.workers.dev`. Para usar su propio dominio, descomente `routes` en `wrangler.toml` con el dominio cuya zona DNS esté en Cloudflare y vuelva a desplegar.
4. Pruebe con los mismos `curl` del apartado anterior cambiando el dominio, y configure en el cliente `MINASUKI_GATEWAY_URL=https://su-dominio` y `MINASUKI_GATEWAY_TOKEN`.

> En Cloudflare Workers la validación SSRF bloquea protocolos, credenciales, `localhost`, dominios internos e IPs privadas literales en cada redirección; la propia red de Workers no tiene ruta hacia la red privada/local del usuario. El rate limit y la caché son por aislamiento (isla) y Cloudflare añade su propia caché de borde.

## Configuración local y pruebas

No requiere dependencias npm: usa `fetch` nativo de Node 20+.

```bash
GATEWAY_TOKEN=secreto GATEWAY_ALLOW_PRIVATE=1 node --test ../tests/unit/gateway.test.js
```

> Nota: DuckDuckGo y Bing por HTML pueden limitar peticiones o cambiar su marcado; por eso el motor consulta las fuentes en paralelo y devuelve lo que responda cada una (Wikipedia, Openverse y Wikimedia son APIs oficiales sin clave). Si desea independencia total, configure `SEARXNG_URL` con una instancia propia.

## Costes

Las funciones de Vercel tienen plan gratuito (con cuota de invocaciones y ancho de banda). La pasarela no usa ninguna API de pago ni clave de terceros; el único secreto es el `GATEWAY_TOKEN` que usted mismo elige.
