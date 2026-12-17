# PROGRESS — Minasuki Render

> Estado del motor HTML/CSS → imagen. Última actualización: 2026-12-17 (versión **1.1.1**).
> Plan 1.1 (`PLAN-1.1.md`): **F0–F6 completas**, incluida la prueba real 5.3 en un dominio temporal gratuito de Cloudflare sin iniciar sesión ni vincular dominio/cuenta propia. **F7 completada:** rama `web` y página estática `site/` publicada en Vercel y en `https://minasuki.farllirs.com` (Cloudflare CNAME + TLS Let's Encrypt).
> `npm test` **78/78** en verde · 12/12 goldens visuales sin diferencias (0.000 %) · `npm pack` + instalación limpia ESM/CJS/CLI/`serve` verificados · CLIs globales `vercel` 69.4.0, `wrangler` 4.175.0 y `cf` 1.1.0 instalados. **F8 completada:** repo limpio sin `node_modules`/temporales y Release `v1.1.0` en GitHub con paquete npm + fuentes/assets para `curl` + `npm`.

## Actualización 1.1 (2026-12-17)

### Seguridad y estabilidad (F1)

- `src/server.js`: `allowNetwork`/`allowInternal` deciden solo por configuración del servidor (el payload no puede activarlos); comparación de token en tiempo constante; validación estricta de `js`, `quality`, `scale`, `vars`, viewport y dimensiones (máx. 16384 px); timeout real con `AbortController` + deadline de pipeline; CORS/OPTIONS y cabeceras `nosniff`/`DENY`/`no-referrer`; `readBody` atiende `aborted`/`close`; 413 sin romper el socket.
- `src/net.js`: descarga en streaming con límite de bytes, bloqueo SSRF ampliado (IPv4/IPv6/privadas/mapeadas, credenciales, protocolos), revalidación en cada redirección (máx. 3), `data:` con parámetros (`;charset=`), rutas relativas corregidas, MIME real, caché TTL+LRU, propagación de `AbortSignal` y timeout.
- `src/pipeline.js`: corregido `allowInternal`, checkpoints de cancelación entre etapas y deadline de render.

### Pasarela gratuita `gateway/` (F2, sin claves de terceros)

- Funciones Vercel Node sin dependencias npm: `GET /api/health`, `GET /api/search?q=&type=web|images&num=&source=`, `GET /api/fetch?url=&as=image|font|css|script|html|raw` y `GET /api/image?url=`.
- Búsqueda web multi-fuente: Wikipedia API, Google News RSS, DuckDuckGo HTML/Lite, Bing HTML y SearXNG opcional (`SEARXNG_URL`). Imágenes: Openverse, Wikimedia Commons y DuckDuckGo Imágenes. Agregación en paralelo con timeout, dedupe y reporte por proveedor; respaldo real probado por sonda (Wikipedia y Google News responden; DDG devolvió reto 202 y Bing varió, de ahí la cadena multifuente).
- Seguridad: allowlist de tipos, SSRF estricto, streaming limitado (10 MB), redirecciones revalidadas, rate limit por IP, `GATEWAY_TOKEN` opcional con comparación en tiempo constante y caché memoria + CDN (`s-maxage`).
- Despliegue documentado en `gateway/README.md`: permanente en Vercel o Cloudflare Workers (dominio propio/cuenta) y **prueba temporal gratuita con `cd gateway && wrangler deploy --temporary`** (sin login, sin dominio, cuenta anónima ~60 min).
- **Cloudflare Workers (F6):** `gateway/cloudflare/worker.js` adapta `Request/Response` Web a los mismos handlers; `lib/ssrf-core.js` + `lib/edge-ssrf.js` validan SSRF en edge; `lib/safe-fetch-core.js` y `lib/fetch-handler-core.js` comparten lógica Node/edge; `wrangler.toml` con `nodejs_compat` y vars. `wrangler deploy --dry-run` (36.7 KiB) y deploy temporal real verificados.
- **Prueba real 5.3 (dominio temporal gratuito, sin login):** `https://minasuki-gateway.easy-wanderer.workers.dev` respondió `/api/health`, búsqueda web e imágenes, descargó un JPEG real por `/api/fetch` y bloqueó SSRF a `127.0.0.1` con 403; el cliente renderizó una imagen remota vía pasarela a PNG 520×160 (46 260 bytes, 0 avisos). El intento de Vercel temporal pidió login; se eliminó el proyecto `gateway` creado, se cerró sesión y se limpiaron credenciales/estado local; no se vinculó dominio ni cuenta propia.

### Rendimiento (F3)

| Benchmark | Línea base (1.0) | Después (1.1) | Mejora |
|---|---:|---:|---:|
| 100 nodos | 2 275 ms | 186–245 ms | ~10× |
| 1 000 nodos | 4 649 ms | 852–1 305 ms | ~4–5× |
| 5 000 nodos | 9 799 ms | 3 198–4 447 ms | **2,2–3,1×** |
| Plantilla welcome | 5 072 ms | 1 285–1 960 ms | ~3–4× |
| Plantilla perfil | 3 084 ms | 365–532 ms | ~6–8× |
| Plantilla levelup | 4 543 ms | 929–1 302 ms | ~3,5–5× |

- Perfilado con `--cpu-prof`: `opentype.parse` de 12 TTF en cada render (~40 %), `anonStyle`, PNG con UPNG y `feGaussianBlur` de resvg.
- Cachés globales LRU: fuentes parseadas (por archivo/hash), `resolve`, medida, shaping, `pathFor`, parser de `style=""`, hoja UA, `parseColor`, `expandShorthand`, hoja de red con TTL. Carga perezosa de fuentes por familia y fallback de glifos.
- Raster/pintado: PNG nativo con `zlib`, filtros de sombra con región `userSpaceOnUse` ajustada (bbox + 3σ) y sin filtro si blur=0, índice de reglas CSS por tag/id/clase, `anonStyle` cacheado, WASM resvg inicializado una vez, QuickJS perezoso.
- `renderFrames` reutiliza árbol de cajas y layout cuando ninguna animación toca propiedades de layout.
- Servidor: `workers`/`MINASUKI_WORKERS` (pool `worker_threads` con calentamiento y reposición de workers atascados por timeout), `cache`/`MINASUKI_CACHE_TTL_MS` (resultados por hash HTML+opciones, TTL/LRU) y keep-alive configurable.

### Integración cliente (F4)

- `gateway: { url, token?, timeoutMs? }` (o env `MINASUKI_GATEWAY_URL` / `MINASUKI_GATEWAY_TOKEN`): todo recurso HTTP(S) (imágenes, CSS, `@import`, `@font-face`, `<script src>`) se reescribe a `${gateway.url}/api/fetch?url=...&as=...`; sin red directa y sin exigir `allowNetwork`.
- `search(query, { gateway, type, num, source, timeoutMs, signal })` exportado en ESM y CJS; `GET|POST /search` en `serve`, usando solo la pasarela configurada en el servidor (el payload no puede fijarla).
- CLI `--gateway-url` / `--gateway-token` en render y `serve`; `cjs/index.cjs` exporta `search`; `types/index.d.ts`, README y `examples/gateway.mjs` actualizados; versión `1.1.0` y `gateway/` incluido en el paquete npm.

### Página de presentación y publicación (F7)

- Rama **`web`** separada de `main`; la web vive aislada en `site/` (no se incluye en el paquete npm: 78 archivos sin `site/`).
- `site/index.html`, `styles.css`, `app.js`, `vercel.json`, `robots.txt`, `README.md`: página estática sin dependencias ni build, fuentes locales Inter/JetBrains Mono (OFL), logo SVG y salidas reales del motor (`welcome`, `levelup`, `perfil`); copiar al portapapeles, pestañas ESM/CJS/CLI, menú móvil, animaciones con `prefers-reduced-motion` y SEO/OG.
- **Vercel:** proyecto `minasuki-render-web` (`nixs-projects-b00f1865`), despliegue de producción desde `site/` en la rama `web`; URL `https://minasuki-render-web.vercel.app`.
- **Cloudflare:** en la zona `farllirs.com`, TXT `_vercel.farllirs.com` de verificación y CNAME `minasuki → cname.vercel-dns.com` (DNS only). Dominio verificado en Vercel y **`https://minasuki.farllirs.com`** en vivo con TLS Let's Encrypt, HTTP 200, metadatos absolutos y cabeceras de seguridad.
- Validación local y en vivo: `node --check`, JSON, referencias locales, IDs/ARIA sin duplicados, CSS 230/230 llaves, Python HTTP 200, `node --test` **78/78**, goldens **12/12**, `npm pack --dry-run` limpio.
- Automatización GitHub→Vercel pendiente de una *Login Connection* de GitHub en Vercel (el despliegue por CLI funciona); `main` conserva solo cliente + pasarela y `web` la web.

### Distribución y limpieza (F8)

- Repo limpio: eliminados `node_modules/`, `site/.vercel/` y `site/.env.local`; `examples/workers/` (borrador del Señor) se mantiene intacto y sin commitear.
- **GitHub Release `v1.1.0`** con dos assets:
  - `minasuki-render-1.1.0.tgz` — paquete npm (78 archivos, sin `node_modules`).
  - `minasuki-render-1.1.0-source.tar.gz` — código fuente + tests + `examples/` + `assets/` reales + docs (`git archive main`, sin `node_modules` ni archivos de entorno).
- Instalación documentada sin depender del registro npm:
  ```bash
  curl -fL -o minasuki-render-1.1.0.tgz \
    https://github.com/farllirs/minasuki-render/releases/download/v1.1.0/minasuki-render-1.1.0.tgz
  npm install ./minasuki-render-1.1.0.tgz
  ```
- Portada `site/index.html` y `README.md` actualizados al comando `curl` + `npm`; portada redeployada en Vercel.
- Motivo: la cuenta npm del Señor está fuera de servicio por un problema de autenticación en dos factores; el Release cubre descarga e instalación sin publicar en npm.

## Resumen ejecutivo

| Área | Estado |
|---|---|
| Raster PNG/JPEG/WebP/SVG/GIF/APNG/raw | Completo |
| DOM + CSS (cascada, var, calc, media, fuentes) | Completo |
| Layout block/flex/inline/absolute/grid/table | Completo |
| Pintado (fondos, bordes, sombras, filtros, clip, texto) | Completo |
| Animación (@keyframes, GIF, APNG, SVG animado, frames) | Completo |
| Sandbox JS (QuickJS + mini-DOM) | Completo |
| Servidor HTTP + CLI + CJS + tipos | Completo |
| README, ejemplos y plantillas reales | Completo |
| `npm pack` + instalación limpia ESM/CJS/CLI/serve | Completo |
| Web de presentación (`web` → `site/`, Vercel + Cloudflare) | Completo — `https://minasuki.farllirs.com` |
| Release GitHub `v1.1.0` + repo limpio sin dependencias | Completo — instalación con `curl` + `npm` |

## Checklist del plan

- [x] **0 Scaffold** — `package.json`, ESM, dependencias, `fonts/`, estructura.
- [x] **1 Raster base** — resvg WASM, PNG, JPEG, cabeceras verificadas.
- [x] **2 Fuentes** — 12 TTF (Inter, Noto Serif, JetBrains Mono), medida y paths.
- [x] **3 DOM + CSS** — parse5, css-tree, selectores, especificidad, `!important`, herencia, `var()`, `calc()`, `@media`.
- [x] **4 Árbol de cajas + Yoga** — block, flex, absolute, replaced; colapso de márgenes.
- [x] **5 Inline** — líneas, wrapping, alineación, spans, listas, decoraciones.
- [x] **6 Pintado completo** — fondos, bordes, radios, sombras (incluye `inset`), gradientes, imágenes, overflow, transform, filtros, clip-path. Goldens 05–12 revisados a ojo.
- [x] **7 Grid + tabla** — grid con `auto-fill`/`auto-fit`, `minmax`, áreas y spans; tablas con `thead`/`tbody`, badges inline-block y colores alternos.
- [x] **8 Fuentes remotas** — `@font-face`, `<link>`, `@import`, WOFF2 implementados.
- [x] **9 Animación** — keyframes, timeline, GIF, APNG, SVG animado y `renderFrames`.
- [x] **10 JS** — sandbox QuickJS, mini-DOM, timers, corte de bucles infinitos.
- [x] **11 Servidor + CLI** — `/render`, `/health`, `/formats`, token, límites, CLI render/serve.
- [x] **12 Tipos + README + ejemplos** — `.d.ts`, wrapper CJS, README con cada opción y `examples/`.
- [x] **13 Plantillas reales** — welcome 900×300, perfil 960×600, levelup 900×300; **sin warnings** y revisadas visualmente.
- [x] **14 Empaquetado** — `npm pack` → `minasuki-render-1.0.0.tgz`; instalación limpia y pruebas ESM, CJS, CLI y `serve`.
- [x] **F7 Web** — rama `web` con `site/` estático; Vercel `minasuki-render-web`; Cloudflare CNAME `minasuki → cname.vercel-dns.com` + TXT de verificación; `https://minasuki.farllirs.com` en vivo con TLS.
- [x] **F8 Release** — repo limpio sin `node_modules`/basura; Release GitHub `v1.1.0` con paquete npm + fuente/assets; instalación `curl` + `npm`.

## Pruebas

- Unitarias (`node --test tests/unit/`): **78/78 verdes** (última corrida 2026-12-17), incluyendo `net.test.js` (9), `server.test.js` (6), `gateway.test.js` (6), `gateway-worker.test.js` (3) y `gateway-client.test.js` (4).
- Visuales (`node tests/visual.test.js`): **12/12 fixtures, 0.000 % diff** contra goldens.
- Cobertura: valores CSS, cascada, layout 1–7, easing/interpolación/frames, cabeceras de formato, SSRF/redirecciones/tamaño/caché, seguridad y timeout del servidor, pool/caché, parsers y handlers de pasarela, render remoto por pasarela con token, `search()`, `/search`, robustez (HTML roto, CSS inválido, imagen faltante, bucle JS, 5 000 nodos, `vars`).
- Paquete limpio (1.1.0): PNG ESM, JPEG CJS, SVG, CLI por stdin, `serve` con auth 401/422/200, `search` exportado y `gateway/` incluido en el tarball.

## Plantillas reales

| Plantilla | Tamaño | Warnings | Archivo |
|---|---|---|---|
| Welcome | 900×300 | 0 | `examples/out/welcome.png` |
| Perfil | 960×600 | 0 | `examples/out/perfil.png` |
| Level Up | 900×300 | 0 | `examples/out/levelup.png` |

Fuentes en `examples/templates/`; script `examples/render-templates.mjs`.

## Decisiones y cambios respecto al plan

- **Coordenadas relativas al padre** en el árbol de cajas; Grid/Tabla mantienen coordenadas internas relativas y el pintado suma el origen del contenedor.
- **Animación correcta sobre rápida**: cada frame reconstruye árbol de cajas y layout.
- **Texto como paths** (opentype), sin `<text>`: resvg no necesita fuentes.
- **SVG animado** muestrea `transform`, `opacity`, `fill` y `stroke` a `@keyframes`.
- **WebP** inicializa el WASM de `@jsquash/webp` desde disco.
- **`grid-area`** expandido correctamente a las cuatro líneas (1, 2, 3 y 4 valores).
- **Ancho externo vs interno**: los subárboles de grid/tabla reciben ancho de borde; con `content-box` se descuentan padding y borde antes de fijar el ancho de Yoga.
- **Server JSON** incluye `width`/`height` reales leyendo el buffer con `image-size`.
- **Assets del README** generados con el propio motor: `assets/readme/hero.html` y `showcase.html` → PNG (dirección de hoja de pruebas, marcas de corte y salidas reales).

## Bugs corregidos

- Doble liberación de árboles Yoga.
- Orden UA/autor y `order` de reglas.
- `flex:1` no aplicado a hijos flex.
- Colapso de márgenes entre hermanos y con el padre.
- Suma doble de coordenadas al pintar.
- Líneas de texto todas en `y=0` (texto superpuesto).
- Wrappers inline anónimos heredando `height/background` del contenedor.
- Pseudo-elementos: `sortDecls` recibía un comparador en lugar de una lista.
- HSL/HWB no convertidos a RGB.
- `grid-area` solo asignaba filas, no columnas.
- WebP WASM y rutas `file://`.
- Grid: contenedor con ancho cero; `minmax(px,1fr)` no contaba como pista fija en `auto-fill`; `fr` dentro de `minmax` no se repartía.
- Contenedor grid/tabla recibía ancho interior en vez de ancho de borde (padding sumado dos veces).
- Tabla: `thead`/`tbody` se trataban como inline y colapsaban la tabla en un solo bloque.
- `inline-block` sin medición propia: badges y pills no pintaban texto; además punteros Yoga liberados se reutilizaban.
- Sombras `inset` pintadas detrás del fondo (invisibles); ahora van sobre fondo y borde.
- Server JSON sin `width`/`height` en salidas raster.
- CLI ilegible en Termux por `#!/usr/bin/env node`; ahora se publica un lanzador `/bin/sh` (`bin/minasuki-render`) y un alias Node para Windows.
- `<img>` con ancho/alto explícitos y `display:block` se pintaba vacía: Yoga no disparaba el measure y faltaba el data URI. Ahora la medición se resuelve al crear el nodo.
- `overflow:hidden` recortaba a la caja de contenido y cortaba el fondo del padding; ahora recorta a la caja de padding, como el navegador.

## Limitaciones conocidas

1. **Rendimiento**: 5 000 divs simples tardan ~3,2–4,5 s en Termux/Android (antes 8–16 s; ~2,2–3,1× de mejora); 100 nodos ~186–245 ms (<300 ms). Para cargas grandes, usar `serve` con `workers` y `cache`.
2. **CLI y shebang**: resuelto con `bin/minasuki-render`, un lanzador `/bin/sh` que resuelve el enlace de npm y localiza Node sin depender de `/usr/bin/env` (inexistente en Termux). En Windows se usa el alias `minasuki-render-node`.
3. **Assets del README**: `assets/` y `examples/` no forman parte del paquete npm; `files` incluye `src`, `bin`, `cjs`, `fonts`, `types`, `gateway` y `README.md`.
4. **CJK/emoji**: las fuentes incluidas son latinas; un glifo ausente puede aparecer como tofu o quedar en blanco. Para CJK hay que registrar una fuente propia.
5. **CSS no soportado**: transformaciones 3D (`rotateX`, `perspective`), `position: sticky` avanzado, `backdrop-filter`; se ignoran con warning cuando aplica.
6. **Red**: desactivada por defecto; `allowNetwork` bloquea IPs privadas (anti-SSRF) o `gateway` enruta todo por la pasarela propia. La prueba real 5.3 ya se validó con un dominio temporal gratuito de Cloudflare (`wrangler deploy --temporary`, sin login ni dominio propio); el despliegue permanente en dominio/cuenta del usuario es opcional.

## Archivos clave

- `src/index.js` — API pública y despacho de formatos.
- `src/pipeline.js` — parse → JS → CSS → imágenes → layout → pintado → SVG.
- `src/layout/` — cajas, block, inline, grid, tabla, Yoga.
- `src/paint/` — escena, fondos, texto, efectos.
- `src/anim/` — keyframes, timeline, frames, SVG animado.
- `src/js/` — mini-DOM y sandbox QuickJS.
- `src/raster/` — resvg y codificadores.
- `src/server.js`, `src/cli.js` — API HTTP y CLI.
- `bin/minasuki-render` — lanzador `/bin/sh` portable (Termux, Linux, macOS).
- `tests/unit/`, `tests/fixtures/`, `tests/golden/` — pruebas.
- `examples/templates/`, `examples/out/` — plantillas y resultados.
- `assets/` — imágenes del README generadas por el motor.


## Revisión de hallazgos de Minasuki Docs (2026-12-17)

- E3: se añadió el pintado de `background-clip:text` para gradientes y colores sólidos.
- E4: se corrigió la creación de pistas implícitas, la colocación con líneas/span y el dimensionado de filas que abarcan varias pistas; se añadió un warning si un elemento Grid con texto queda sin dimensiones visibles.
- E2/E5: los glifos ausentes ahora avisan con `font-glyph`; `backdrop-filter` avisa que se ignora.
- La revisión de regresiones del 2026-12-17 aportó nuevos casos B1–B9. Se corrigieron y probaron B1/B1b (fondo de `body` y márgenes exteriores), B2 (pseudo-elementos vacíos), B3 (`vars` como custom properties), B4 (`inline-block` wrap/márgenes), B5 (retardo GIF), B6 (`left` animado), B7 (shorthand `background` en keyframes) y B8 (alto automático mínimo 1 px). B9 quedó descrito con precisión: los glifos ausentes pueden renderizar tofu; se actualizó el warning.
- Hallazgos de empaquetado: lockfile alineado a 1.1.1; condiciones de tipos ESM/CJS separadas; wrapper CJS expone las funciones disponibles, espera el registro de fuentes y propaga errores de importación; `-h` sin valor muestra ayuda y con valor configura alto. `npm pack --dry-run` cuenta 79 entradas en el paquete local.
- E1 corresponde al enlace de Node/npm del entorno, no al motor. En este Termux, Node inicia con `env -u LD_LIBRARY_PATH`; el valor heredado de `LD_LIBRARY_PATH` provoca la carga de una `libc++_shared.so` incompatible.
- Validación local del 2026-12-17: `npm test` 78/78, `npm run test:visual` 12/12 con 0.000 % diff, regresiones B1–B8 8/8, importación ESM/CJS y CLI `-h` verificadas. Cambios solo locales; no se ha hecho push ni se tocó la rama/web.


## Actualización 1.1.1 (2026-12-17)

Versión de mantenimiento con correcciones de inline-block y márgenes, pseudo-elementos vacíos, variables CSS desde `vars`, propagación del fondo de `body`, temporización GIF, abreviaturas de fondo en keyframes y alineación de APIs ESM/CJS/tipos/CLI.

- Verificación local en Termux/Android arm64: unitarias **78/78**, visuales **12/12 (0.000 % diff)**; importación ESM, CommonJS y ayuda CLI también verificadas.
- Verificación adicional del motor en Ubuntu 24.04.5 x86_64, Node 22.23.5: render PNG, CLI, CJS, servidor y caso de 5 000 nodos completados; límites y cobertura por entorno constan en `RELEASE-NOTES-1.1.1.md`.
- Release GitHub **v1.1.1 publicada** con paquete npm, fuente limpia y SHA-256; `v1.1.0` permanece descargable como versión anterior. El tarball de fuente excluye dependencias descargadas y pruebas; conserva los ejemplos y sus renders. El repositorio mantiene las pruebas para desarrollo.
- La pasarela y la web conservan sus contratos actuales; no se realizaron cambios en el sitio.

- **Versionado y reversión:** `v1.1.0` se conserva como release anterior; `v1.1.1` quedó publicada con tag propio, paquete npm `.tgz`, fuente sin `node_modules/` ni `tests/`, sumas SHA-256 y notas con instrucciones para reinstalar la versión anterior.
