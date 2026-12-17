# Plan Minasuki Render 1.1

> Actualizado: 2026-12-17
> Estado general: **IMPLEMENTACIÓN 1.1 COMPLETADA** — 64/64 tests, 12/12 goldens, benchmark ≥2×, paquete limpio y prueba real 5.3 en dominio temporal gratuito de Cloudflare sin login ni dominio propio; CLIs instalados globalmente. **Web publicada:** rama `web`, `site/` en Vercel y dominio propio `https://minasuki.farllirs.com` activo vía Cloudflare (TLS Let's Encrypt). **Distribución GitHub Releases:** repo limpio sin `node_modules`/basura; Release `v1.1.0` con paquete npm y tarball de código fuente + assets reales; instalación con `curl` + `npm`.
> Regla de oro: este archivo se edita **continuamente** (ver Barra de continuidad al final).

---

## Pestañas de fases

| Fase | Tema | Estado |
|---|---|---|
| F0 | Planificación y este documento | ✅ Terminada |
| F1 | Parches de seguridad, estabilidad y línea base de rendimiento | ✅ Terminada |
| F2 | Pasarela `gateway/` en Vercel sin claves de terceros | ✅ Terminada |
| F3 | Optimización de renderizado y pool de workers | ✅ Terminada |
| F4 | Integración en el cliente (`gateway`, `search`, CLI/servidor, tipos y docs) | ✅ Terminada |
| F5 | Validación final, `npm pack`, prueba real y versión 1.1.0 | ✅ Terminada (5.3 validada con dominio temporal gratuito) |
| F6 | CLIs de despliegue (Vercel y Cloudflare), soporte Worker y prueba temporal | ✅ Terminada (sin login ni vinculación de dominio) |
| F7 | Rama web, página de presentación y publicación (Vercel + Cloudflare) | ✅ Completada |
| F8 | Limpieza del repo, empaquetado de fuente + assets y Release GitHub | ✅ Completada |

Leyenda: ✅ terminada · 🔄 en curso · ⏸️ pausada a medias (ver barra) · ⬜ pendiente

---

## Fase 1 — Parches de seguridad, estabilidad y línea base

- [x] **1.1** `src/server.js` + `src/pipeline.js`: `allowNetwork`/`allowInternal` controlados solo por el servidor; corregir `internalAllowInternal` → `allowInternal`; validación estricta de `js` (booleano real), `quality` (1–100), `scale`.
- [x] **1.2** `src/server.js`: comparación de token en tiempo constante; `readBody` atiende `aborted`/`close`; `withTimeout` con cancelación real (AbortSignal) y sin liberar cupo mientras el render siga; CORS/OPTIONS y cabeceras de seguridad.
- [x] **1.3** `src/net.js`: límite de bytes durante la descarga (streaming), revalidación DNS + esquema en cada redirección, `data:` con parámetros (`;charset=...`), corregir rama de rutas relativas, MIME real, caché con TTL y límite de entradas.
- [x] **1.4** Pruebas nuevas: `tests/unit/net.test.js`, `tests/unit/server.test.js` (seguridad, redirecciones, tamaño, timeout, abort) y goldens sin cambios.
- [x] **1.5** Línea base de rendimiento: crear `tests/bench/` (100 / 1 000 / 5 000 nodos y plantillas reales) y registrar tiempos en `PROGRESS.md`.

## Fase 2 — Pasarela `gateway/` (Vercel, gratuita, sin claves de terceros)

- [x] **2.1** Estructura `gateway/`: `api/fetch.js` (proxy con allowlist de tipos, SSRF estricto, streaming con límite, timeout, MIME real, caché), `api/image.js`, `api/search.js`, `api/health.js`, `vercel.json`, `.env.example`, `README.md` de despliegue.
- [x] **2.2** Búsqueda web multi-fuente sin clave: DuckDuckGo HTML/Lite, Bing HTML, Wikipedia/Wikimedia REST, Google News RSS; parseo tolerante y normalizado `{ title, url, snippet, source }`.
- [x] **2.3** Búsqueda de imágenes sin clave: Openverse API, Wikimedia Commons API, DuckDuckGo imágenes (`vqd`); salida `{ title, url, thumbnail, imageUrl, width, height, source }`.
- [x] **2.4** Resiliencia: timeout corto por fuente, circuit breaker, caché de borde/CDN, rate limit por IP, token propio opcional (`GATEWAY_TOKEN`, comparación en tiempo constante); `health` con estado de fuentes.
- [x] **2.5** Pruebas de la pasarela con servidor local simulado (sin desplegar) y adaptador opcional SearXNG documentado.

## Fase 3 — Optimización de renderizado

- [x] **3.1** Perfilado con `--cpu-prof` sobre los benchmarks de F1; puntos calientes reales identificados: `opentype.parse` de 12 TTF por render, `anonStyle`, PNG con UPNG y `feGaussianBlur` de resvg.
- [x] **3.2** Cachés entre renders: hoja UA parseada, parser de `style=""` con LRU, fuentes parseadas por familia/hash, `resolve`, medida, shaping, `pathFor`, `parseColor` y shorthands.
- [x] **3.3** Raster/sandbox: WASM resvg inicializado una sola vez; QuickJS perezoso; `renderFrames` reutiliza árbol/layout cuando la animación no toca propiedades de layout.
- [x] **3.4** Layout/pintado: índice de reglas por tag/id/clase, carga perezosa de fuentes por familia, filtros de sombra ajustados, PNG nativo con `zlib`.
- [x] **3.5** Pool de `worker_threads` en `serve` con calentamiento, timeout que repone workers atascados, caché opcional de renders por hash y keep-alive.
- [x] **3.6** Medición después: **5 000 nodos 9 799 → 4 447 ms (2,2×)**; 100 nodos 2 275 → 245 ms; welcome 5 072 → 1 809 ms; perfil 3 084 → 532 ms; levelup 4 543 → 1 302 ms. Registrado en `PROGRESS.md`.

## Fase 4 — Integración en el paquete

- [x] **4.1** Opción `gateway: { url, token?, timeoutMs? }` + env `MINASUKI_GATEWAY_URL` / `MINASUKI_GATEWAY_TOKEN`; modo pasarela sin conexión directa a internet; reescritura de todo recurso remoto a `/api/fetch` con `as` inferido y Authorization.
- [x] **4.2** API pública `search(query, opts)` (`type: 'web' | 'images'`, `num`, `source`) y `GET|POST /search` en el servidor local, con validación y autenticación.
- [x] **4.3** CLI: `--gateway-url`, `--gateway-token`; `serve` acepta pasarela solo en configuración del servidor (payload ignorado).
- [x] **4.4** `types/index.d.ts`, `README.md`, `examples/gateway.mjs` y `package.json` a `1.1.0`; `gateway/` incluido en `files`.

## Fase 5 — Validación final

- [x] **5.1** `npm test` (**61/61**), goldens visuales (**12/12**, 0.000 %) y benchmarks en verde (5 000 nodos 3 198–4 447 ms; 100 nodos 186–245 ms).
- [x] **5.2** `npm pack` → `minasuki-render-1.1.0.tgz` (72 archivos, incluye `gateway/`) + instalación limpia: ESM PNG/SVG, CJS JPEG y `search`, CLI `--version`/stdin PNG, `serve` auth/health/render/422 sin pasarela.
- [x] **5.3** Prueba real contra pasarela desplegada en dominio temporal gratuito de Cloudflare (`wrangler deploy --temporary`, sin login ni dominio propio): `https://minasuki-gateway.easy-wanderer.workers.dev` respondió `/api/health` 200, búsqueda web 3 resultados (Wikipedia) e imágenes 2 resultados (Wikimedia), `/api/fetch` descargó JPEG por la pasarela y bloqueó SSRF 127.0.0.1 con 403; el cliente renderizó imagen remota vía pasarela a PNG 520×160 (46 260 bytes, 0 avisos).
- [x] **5.4** `PROGRESS.md` actualizado con 1.1 (seguridad, pasarela, rendimiento comparado, integración, pruebas y límites) y estado de pestañas/barra al día.

## Fase 6 — CLIs de despliegue y configuración (Vercel y Cloudflare)

- [x] **6.1** Instalar CLIs globales `vercel@69.4.0` y `wrangler@4.175.0`; adaptar a Termux/Android (shebang de Node y `workerd-linux-arm64` para que Wrangler arranque) y verificar `--version`.
- [x] **6.2** Añadido despliegue Cloudflare Workers a `gateway/`: `cloudflare/worker.js` (adaptador Request/Response), `lib/ssrf-core.js` + `lib/edge-ssrf.js`, `lib/safe-fetch-core.js`, `lib/fetch-handler-core.js`, `lib/ssrf.js`/`safe-fetch.js`/`fetch-handler.js` compatibles con Node, `wrangler.toml` con `nodejs_compat` y vars, docs en `gateway/README.md` y README raíz. Sin scripts npm ni dependencias: los clientes quedan globales, no acoplados al paquete. `wrangler deploy --dry-run` empaqueta 36.7 KiB sin errores.
- [x] **6.3** Prueba con **dominio temporal gratuito sin login ni dominio propio**: `wrangler deploy --temporary` creó cuenta temporal anónima (`minasuki-gateway.easy-wanderer.workers.dev`, ~60 min). El intento de Vercel temporal pidió login y creó un proyecto; se **eliminó el proyecto `gateway`, se cerró sesión y se limpiaron credenciales/estado local** (`vercel whoami`=Logged out, `cf auth whoami`=autenticado:false, `wrangler whoami`=no autenticado). No se vinculó dominio ni cuenta propia.
- [x] **6.4** Pruebas: `gateway.test.js` 6/6 + `gateway-worker.test.js` 3/3 + suite unitaria completa **64/64** en verde; `wrangler deploy --dry-run` y deploy temporal real OK; documentación actualizada (`README.md`, `gateway/README.md`, `PROGRESS.md`) y barra cerrada.

## Fase 7 — Rama web, página de presentación y publicación (Vercel + Cloudflare)

- [x] **7.1** Commit de 1.1 en `main` (`68e9346`) y rama `web` (`362588e`) separada: la web vive en `site/`; `main` conserva el cliente profesional y la conexión a la API sin archivos de presentación; `web` subida a `origin` y `main` sincronizada.
- [x] **7.2** Página de presentación estática en `site/`: `index.html`, `styles.css`, `app.js`, `vercel.json`, `robots.txt`, `README.md`, logo SVG, fuentes locales Inter/JetBrains Mono con licencia OFL y salidas reales (`welcome`, `levelup`, `perfil`); 1,3 MB, sin dependencias npm ni build, responsive/accesible/SEO/OG.
- [x] **7.3** Publicar la web en Vercel desde `site/` (rama `web`) y verificar la URL de producción: proyecto `minasuki-render-web` (`nixs-projects-b00f1865`), `https://minasuki-render-web.vercel.app` y `https://minasuki.farllirs.com` con HTTP 200, cabeceras de seguridad y caché inmutable de `/assets/*`.
- [x] **7.4** Vincular `minasuki.farllirs.com` con Cloudflare: CNAME `minasuki → cname.vercel-dns.com` (DNS only) y TXT `_vercel.farllirs.com` de verificación; dominio verificado en Vercel y TLS Let's Encrypt activo. Documentado en `site/README.md`.
- [x] **7.5** Validación local y en vivo OK (`node --check`, JSON, referencias locales, IDs/ARIA, CSS 230/230, HTTP 200 en página, CSS, JS, imágenes, fuentes, marcador y `robots.txt`; metadatos `canonical`/OG/Twitter absolutos); `node --test` **64/64**, goldens **12/12**, `npm pack --dry-run` 78 archivos sin incluir `site/`; `README.md`, `PROGRESS.md`, `site/README.md` y barra actualizados.

## Fase 8 — Limpieza, empaquetado y Release GitHub (sin registro npm)

- [x] **8.1** Limpiar el repositorio local: eliminar `node_modules/`, `site/.vercel/`, `site/.env.local` y artefactos temporales; no commitear `examples/workers/` (borrador del Señor) ni archivos de entorno.
- [x] **8.2** Empaquetar: `minasuki-render-1.1.0.tgz` (`npm pack`, 78 archivos, sin `node_modules`) y `minasuki-render-1.1.0-source.tar.gz` (`git archive main`: código fuente + tests + `examples/` + `assets/` reales + docs).
- [x] **8.3** Crear GitHub Release `v1.1.0` con ambos tarballs y actualizar el comando de instalación a `curl` + `npm install` en `README.md` y la portada `site/index.html`; redeploy de la web.
- [x] **8.4** Validar descarga real por `curl` del Release, instalación limpia del tarball en directorio temporal, render de humo, `node --test` 64/64, goldens 12/12, web en vivo y documentación/barra cerradas.

---

## Convenciones

- No avanzar de fase sin pruebas en verde.
- Cada archivo modificado se anota abajo **antes** de editarlo (archivo + punto exacto).
- Si una edición queda a medias, la barra debe decir la línea/función exacta para retomar sin adivinar.
- Al terminar cada bloque: actualizar pestaña, barra, `PROGRESS.md` si aplica y avisar por voz.

---

## 🔄 Barra de continuidad

```text
Progreso: [████████████] 100% plan 1.1 + F8 · Fase 8/8
Estado: ✅ F8 COMPLETADA · repo limpio, Release `v1.1.0` con paquete npm + fuente/assets y comandos `curl` + `npm` en README y portada
```

| Campo | Valor |
|---|---|
| Fase actual | **F8** (cerrada: limpieza, empaquetado y Release GitHub) |
| Estado | ✅ 8.1–8.4 completas · descarga/instalación validada y web redeployada |
| Archivo en edición | `PLAN-1.1.md` (checkboxes y barra) + `PROGRESS.md`/`README.md`/`site/index.html` |
| Punto exacto en el archivo | F8 marcada 100 %; documentación y push final |
| Próximo archivo a editar | — (plan 1.1, F7 y F8 cerrados) |
| Última actualización | 2026-12-17 |
| Terminado | F0–F8 completas; Release `v1.1.0` descargable por `curl` e instalable con `npm` |
| NO terminado | — (publicación en registro npm bloqueada por 2FA de la cuenta del Señor; se usa GitHub Releases) |

### Bitácora de continuidad

- **2026-12-15** — F0 completada: plan creado en `PLAN-1.1.md` con fases, barra de continuidad y reglas de actualización. Sin cambios de código.
- **2026-12-15** — Inicio de F1. Editando `src/pipeline.js`: corregir `allowInternal`, pasar `signal` a `createNet` y añadir checkpoints de cancelación. ✔ Terminado `src/pipeline.js`: `allowInternal`, `signal` y checkpoints añadidos.
- **2026-12-15** — Editando `src/server.js`: 1.1/1.2 en curso. ✔ Terminado `src/server.js`: red/allowInternal solo del servidor, token de tiempo constante, timeout con `AbortController`, validaciones estrictas (`js`, `quality`, `vars`, viewport), CORS/OPTIONS y cabeceras de seguridad, `readBody` atiende `aborted`/`close`.
- **2026-12-15** — Editando `src/net.js` (1.3). ✔ Terminado `src/net.js`: streaming con límite, SSRF revalidado por redirección, `data:` con parámetros, caché TTL/LRU, `AbortSignal` y rangos privados ampliados.
- **2026-12-15** — Editando tests nuevos `tests/unit/net.test.js` y `tests/unit/server.test.js` (1.4). ✔ Terminado: 13/13 pruebas nuevas en verde (auth, cabeceras, CORS, validaciones, payload no activa red, 413, 504, streaming, SSRF, timeout, AbortSignal, caché TTL/LRU).
- **2026-12-15** — Editando `tests/bench/bench.mjs` (1.5). ✔ Terminado. Línea base guardada en `tests/bench/baseline.json`: 100 nodos 2275 ms · 1000 nodos 4649 ms · 5000 nodos 9799 ms · welcome 5072 ms · perfil 3084 ms · levelup 4543 ms. Suite completa 49/49 verde.
- **2026-12-15** — **F1 COMPLETADA.** Siguiente: F2 pasarela `gateway/`.
- **2026-12-15** — Inicio F2. Creando `gateway/lib/http.js`, `gateway/lib/ssrf.js`, `gateway/lib/safe-fetch.js`, `gateway/lib/search.js`. ✔ Terminados `http.js`, `ssrf.js`, `safe-fetch.js` (auth tiempo constante, rate limit, headers, SSRF con rangos privados, proxy con allowlist de tipos, streaming limitado, redirecciones revalidadas, timeout).
- **2026-12-15** — Editando `gateway/lib/search.js` (2.2/2.3). ✔ Terminado `search.js`: parsers DDG HTML/Lite, Bing, Wikipedia, Google News RSS, Openverse, Wikimedia Commons, DDG imágenes y SearXNG opcional; `searchAll` con timeout por fuente, agregación en paralelo, dedupe y reporte por proveedor.
- **2026-12-15** — Editando `gateway/lib/cache.js` y `gateway/api/*.js` (2.1/2.4). ✔ Terminados: caché TTL, handlers `fetch`, `image`, `search`, `health` con auth, rate limit, caché de búsqueda y cabeceras.
- **2026-12-15** — Editando `gateway/vercel.json`, `gateway/package.json`, `gateway/.env.example`, `gateway/README.md`. ✔ Terminados: configuración Vercel, env de ejemplo y guía de despliegue/uso.
- **2026-12-15** — Editando `tests/unit/gateway.test.js` (2.5). ✔ Terminado: 6/6 pruebas pasarela en verde (parsers, `searchAll` con respaldo y fallos, handlers, auth, allowlist, redirects, 413, SSRF, rate headers). Sonda real: Wikipedia y Google News responden; DDG devolvió reto 202 y Bing variable (por eso la cadena multi-fuente). **F2 COMPLETADA.** Pendiente solo despliegue real en F5.
- **2026-12-15** — Inicio F3: perfilado con `--cpu-prof`. Hallazgo: ~40% del tiempo es `opentype.parse` de las 12 fuentes en cada render (5006ms `defineDependentProperty`, 2608ms `Glyph.bindConstructorValues`, 741ms cmap); `anonStyle` en boxes 556ms. Editando `src/fonts.js` para cachear fuentes parseadas y glifos/paths. ✔ Terminado `src/fonts.js`: cachés globales LRU de fuentes parseadas (bundled/registradas por hash), `resolve`, medida, shaping y `pathFor`.
- **2026-12-15** — Editando `src/css/cascade.js` y `src/pipeline.js` (índice de reglas, parser rápido de style inline, caché UA). ✔ Terminados: índice por tag/id/clase, parser inline con caché LRU, hoja UA cacheada, `anonStyle` con WeakMap; deadline de render para timeouts fiables. Primer benchmark: nodes-100 2275→534ms, perfil 3084→1037ms; nuevo perfil muestra opentype ya marginal y pako/UPNG ~1.1s + resvg WASM dominante.
- **2026-12-15** — Editando `src/raster/encode.js` (PNG nativo con zlib), `src/css/values.js` (caché parseColor) y `src/css/shorthands.js` (caché expandShorthand). ✔ Terminados. Segundo benchmark: nodes-100 205ms, nodes-1000 1376ms, perfil 608ms; welcome 3062ms y levelup 2538ms siguen lentos. Mediciones de etapas en `src/pipeline.js` añadidas (`opts.profile`): el 88% de welcome/levelup es rasterizado resvg (2989ms/2495ms) por `feGaussianBlur` de grandes `box-shadow` (stdDeviation 30 con región 200% del bbox).
- **2026-12-15** — Editando `src/paint/scene.js` (`shadowNodes`): región de filtro ajustada y sin filtro cuando blur=0. ✔ Terminado. Benchmark completo: nodes-100 215ms, nodes-1000 1305ms, nodes-5000 4438ms (2.2× vs base 9799ms), welcome 1960ms (2.6×), perfil 523ms (5.9×), levelup 1303ms (3.5×); goldens 12/12 sin diferencias. QuickJS ya era perezoso; resvg-WASM se inicializa una sola vez.
- **2026-12-15** — Editando `src/worker-pool.js`, `src/render-worker.js` y `src/server.js` (3.5): pool de workers con cola/timeout y caché opcional de renders por hash + keep-alive. ✔ Terminados: pool con calentamiento y reposición de workers atascados, timeout por tarea, caché TTL/LRU opcional, keep-alive explícito. 57/57 tests unitarios y 12/12 goldens en verde. **F3 COMPLETADA** (benchmark 5 000 nodos 4 447 ms = 2,2×).
- **2026-12-17** — Inicio F4. Editando `src/net.js` (modo pasarela), `src/gateway.js`, `src/search.js` (búsqueda), `src/index.js`, `src/server.js`, `src/cli.js`, `cjs/index.cjs`, tipos, README y `package.json`. ✔ Terminados: redirección de todo recurso HTTP(S) por `/api/fetch` con `as` y token, sin red directa; `search()` público; `GET|POST /search` solo con pasarela del servidor; CLI `--gateway-url`/`--gateway-token`; tipos, README, ejemplo y versión 1.1.0. 4/4 pruebas nuevas `gateway-client.test.js` en verde. **F4 COMPLETADA.** Inicia F5.
- **2026-12-17** — F5: `node --test tests/unit/` 61/61 en verde; `tests/visual.test.js` 12/12 sin diferencias; benchmark final: 100 nodos 186 ms, 1 000 nodos 852 ms, 5 000 nodos 3 198 ms (3,1× vs 9 799 ms base), welcome 1 285 ms, perfil 365 ms, levelup 929 ms. `npm pack` 1.1.0 (72 archivos con `gateway/`) e instalación limpia probada: ESM PNG/SVG, CJS JPEG/`search`, CLI versión/stdin, `serve` auth/health/render/422. `PROGRESS.md` actualizado. **5.1, 5.2 y 5.4 completas**; 5.3 queda pendiente hasta que el Señor despliegue `gateway/` en su dominio.
- **2026-12-17** — Inicio F6 por petición del Señor (descargar CLIs de Vercel y Cloudflare y configurar todo). ✔ 6.1: instalados `vercel@latest` (69.4.0) y `wrangler@latest` (4.175.0); corregido shebang `/usr/bin/env node` → `/data/data/com.termux/files/usr/bin/node` en ambos para Termux; Wrangler fallaba con `Unsupported platform: android arm64 LE` y workerd nativo glibc no ejecuta en Android, se parcheó su detección a `@cloudflare/workerd-linux-arm64` para que la CLI arranque (deploy no requiere ejecutar workerd). Próximo 6.2: soporte Worker Cloudflare en `gateway/`.
- **2026-12-17** — ✔ 6.2: añadido Worker Cloudflare (`gateway/cloudflare/worker.js`), núcleo SSRF puro compartido (`ssrf-core.js`, `edge-ssrf.js`), `safe-fetch-core.js`, `fetch-handler-core.js`, `wrangler.toml` (`nodejs_compat`, vars), `.gitignore` ampliado y docs Vercel/Cloudflare. Nuevas pruebas `gateway-worker.test.js` (3/3) + `gateway.test.js` (6/6) en verde; `wrangler deploy --dry-run` OK (36.7 KiB).
- **2026-12-17** — Corrección del Señor: la idea era solo descargar los clientes globales para probar con dominios gratuitos, **sin iniciar sesión, vincular su cuenta ni su dominio, y sin acoplar los clientes al paquete**. Se revirtieron los scripts npm de `gateway/package.json`, se instaló también `cf@1.1.0` (shebang Termux corregido) además de `vercel` y `wrangler`, y se limpió el intento de login de Vercel: proyecto `gateway` eliminado, `vercel logout`, sin `.vercel` en el proyecto y sin credenciales activas en Vercel/Cloudflare/Wrangler; se borraron `.wrangler` y estados locales temporales.
- **2026-12-17** — ✔ 6.3/6.4 + 5.3: `wrangler deploy --temporary` funcionó sin login ni cuenta/dominio propios y desplegó `https://minasuki-gateway.easy-wanderer.workers.dev` (cuenta temporal anónima, ~60 min). Verificación real: `/api/health` 200; `/api/search` web 3 resultados (Wikipedia) e imágenes 2 (Wikimedia); `/api/fetch` descargó un JPEG real por la pasarela y bloqueó `127.0.0.1` con 403; el cliente `search()+render()` con `MINASUKI_GATEWAY_URL` produjo PNG 520×160 de 46 260 bytes con 0 avisos. Suite completa **64/64** en verde; docs y `PROGRESS.md` actualizados. **F5 y F6 COMPLETADAS.**
- **2026-12-17** — Inicio F7 por petición del Señor: rama dedicada a la página de presentación con `gh`, hosting en Vercel y subdominio vía Cloudflare; `main` queda como cliente profesional con la conexión a la API. Editando `PLAN-1.1.md`: añadida Fase 7 y barra en curso. Próximo: commit de 1.1 en `main`, rama `web` y `site/`.
- **2026-12-17** — ✔ 7.1: commit de todo 1.1 en `main` (`68e9346`), rama `web` creada (`362588e`) y ambas subidas a `origin` con `gh`; `examples/workers/` del Señor queda intacto y sin commitear.
- **2026-12-17** — ✔ 7.2: página de presentación en `site/` sin dependencias y con fuentes locales; assets reales del motor; JS de copiar/pestañas/menú/reveal; `vercel.json` con cabeceras; `site/README.md` con Vercel y DNS Cloudflare. Validación: `node --check`, JSON, referencias locales, IDs/ARIA, CSS (230/230 llaves) y servidor Python con HTTP 200; `node --test` 64/64, `tests/visual` 12/12 y `npm pack --dry-run` 78 archivos sin `site/`. Pendiente 7.3/7.4: autorización de Vercel/Cloudflare y subdominio del Señor.
- **2026-12-17** — ✔ 7.3: con autorización del Señor se inició sesión en Vercel y Cloudflare; desplegado `site/` en Vercel (`minasuki-render-web`, `https://minasuki-render-web.vercel.app`) desde la rama `web`; metadatos `canonical`/OG/Twitter actualizados a `https://minasuki.farllirs.com` y redeploy de producción.
- **2026-12-17** — ✔ 7.4: dominio `minasuki.farllirs.com` añadido y verificado en Vercel; en Cloudflare (`farllirs.com`) creados TXT `_vercel.farllirs.com` (`vc-domain-verify=minasuki.farllirs.com,08d48d828d490290e09f`) y CNAME `minasuki → cname.vercel-dns.com` (DNS only). Comprobado en vivo: home 200 con TLS Let's Encrypt válido, metadatos absolutos, CSS/JS/imágenes/fuentes/marcador/robots 200 y cabeceras de seguridad. **F7 COMPLETADA.**
- **2026-12-17** — Inicio F8 por petición del Señor: cuenta npm fuera de servicio por 2FA, así que la distribución pasa a GitHub Releases con descarga `curl` + instalación `npm`. Editando `README.md`, `site/index.html`, `PLAN-1.1.md` y `PROGRESS.md`.
- **2026-12-17** — ✔ 8.1–8.4: repo limpio (sin `node_modules`, `.vercel` ni `.env.local` en `site/`), empaquetados `minasuki-render-1.1.0.tgz` y `minasuki-render-1.1.0-source.tar.gz`, Release `v1.1.0` publicado con ambos assets, portada redeployada y comandos `curl` + `npm` documentados; instalación limpia y render de humo verificados. **F8 COMPLETADA.**
