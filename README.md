<p align="center">
  <img src="assets/logo.svg" alt="Icono oficial original de Minasuki Render" width="88">
</p>

<p align="center">
  <img src="assets/readme/hero.png" alt="Minasuki Render: HTML dentro, píxeles fuera. Renderiza HTML y CSS a imagen en Node sin Chromium." width="100%">
</p>

<p align="center">
  <img alt="Node ≥18" src="https://img.shields.io/badge/node-%E2%89%A518-38bdf8">
  <img alt="Sin Chromium" src="https://img.shields.io/badge/sin-Chromium-a78bfa">
  <img alt="Siete formatos" src="https://img.shields.io/badge/7-formatos-f472b6">
  <img alt="Licencia MIT" src="https://img.shields.io/badge/license-MIT-86efac">
</p>

<p align="center">
  <b>HTML y CSS a imagen en Node puro.</b><br>
  PNG · JPEG · WebP · SVG · GIF · APNG · raw — sin Chromium, sin binarios nativos.
</p>

<p align="center">
  <a href="https://minasuki.farllirs.com"><b>Página de presentación → minasuki.farllirs.com</b></a>
</p>

## Qué es

Minasuki Render convierte HTML y CSS en imágenes desde Node. Hace layout real con Yoga, resuelve la cascada, convierte el texto a paths y rasteriza con WASM; no descarga Chromium ni compila módulos nativos.

Sirve para tarjetas sociales, previews, banners, certificados, niveles de Discord o cualquier imagen que hoy generarías abriendo un navegador.

## Novedades de la versión 1.1.1

Esta actualización afina layout, CSS y animaciones, y alinea las interfaces ESM, CommonJS y CLI:

- `inline-block` ahora ajusta línea y respeta márgenes; también se conservan los márgenes exteriores en altura automática.
- `::before` y `::after` decorativos con `content: ""` se generan, y `vars` puede definir propiedades CSS personalizadas como `--accent`.
- El fondo sólido de `body` cubre el lienzo; los fondos abreviados de `@keyframes` se expanden y el intervalo de GIF respeta los milisegundos esperados.
- CommonJS expone las mismas APIs principales que ESM, el registro de fuentes propaga errores y `-h` muestra ayuda cuando no recibe un valor.
- Tipos ESM/CJS y metadatos del paquete quedan alineados.

Pruebas locales en Termux sobre Android: 78/78 unitarias y 12/12 comparaciones visuales, con diferencia de píxeles de 0.000 %. La documentación de cambios y límites está en [RELEASE-NOTES-1.1.1.md](RELEASE-NOTES-1.1.1.md).

<p align="center">
  <img src="assets/readme/version-1.1.1/loading-minasuki.gif" alt="Animación de carga de Minasuki Render: el icono aparece, gira y se desvanece" width="300">
</p>

## Salidas reales

<p align="center">
  <img src="assets/readme/showcase.png" alt="Tres plantillas de Minasuki Render: bienvenida, subida de nivel y perfil" width="100%">
</p>

Las tres se renderizaron con el propio motor desde HTML, sin capturas ni retoques. El código está en [`examples/templates/`](examples/templates) y se regenera con:

```bash
node examples/render-templates.mjs
```

### Galería profesional 1.1.1

Seis composiciones renderizadas por Minasuki Render. Abre cualquier imagen para verla en resolución completa.

<table>
  <tr>
    <td align="center"><a href="examples/workers/professional/output/01-factura.png"><img src="examples/workers/professional/output/01-factura.png" alt="Factura profesional renderizada con Minasuki Render" width="300"></a><br><sub>Factura · 900 × 1160</sub></td>
    <td align="center"><a href="examples/workers/professional/output/02-certificado.png"><img src="examples/workers/professional/output/02-certificado.png" alt="Certificado profesional renderizado con Minasuki Render" width="300"></a><br><sub>Certificado · 1200 × 850</sub></td>
    <td align="center"><a href="examples/workers/professional/output/03-reporte-ejecutivo.png"><img src="examples/workers/professional/output/03-reporte-ejecutivo.png" alt="Reporte ejecutivo renderizado con Minasuki Render" width="300"></a><br><sub>Reporte ejecutivo · 1200 × 900</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="examples/workers/professional/output/04-tarjeta-presentacion.png"><img src="examples/workers/professional/output/04-tarjeta-presentacion.png" alt="Tarjeta de presentación renderizada con Minasuki Render" width="300"></a><br><sub>Tarjeta · 1050 × 600</sub></td>
    <td align="center"><a href="examples/workers/professional/output/05-poster-evento.png"><img src="examples/workers/professional/output/05-poster-evento.png" alt="Póster de evento renderizado con Minasuki Render" width="300"></a><br><sub>Póster · 900 × 1200</sub></td>
    <td align="center"><a href="examples/workers/professional/output/06-ficha-producto.png"><img src="examples/workers/professional/output/06-ficha-producto.png" alt="Ficha de producto renderizada con Minasuki Render" width="300"></a><br><sub>Ficha de producto · 1100 × 800</sub></td>
  </tr>
</table>

### Animaciones

<p align="center">
  <img src="examples/workers/professional/output/animation-benchmark/facil.gif" alt="Animación sencilla generada por Minasuki Render" width="300">
  <img src="examples/workers/professional/output/animation-benchmark/mediana.gif" alt="Animación de complejidad media generada por Minasuki Render" width="300">
</p>

El icono oficial también aparece en la animación de carga de arriba. La animación compleja se mantiene fuera de esta galería mientras se prepara una versión visualmente corregida.

## Instalación

El paquete se distribuye como **GitHub Release**, sin depender de publicar en el registro npm. Este comando consulta la última release publicada y descarga automáticamente su `.tgz`:

### Paquete npm (recomendado)

```bash
asset_url="$(curl -fsSL https://api.github.com/repos/farllirs/minasuki-render/releases/latest | node -e 'let s="";process.stdin.on("data",x=>s+=x).on("end",()=>{const r=JSON.parse(s);const a=r.assets.find(x=>/^minasuki-render-.+\.tgz$/.test(x.name));if(!a){console.error("La última release no contiene el paquete .tgz");process.exitCode=1}else process.stdout.write(a.browser_download_url)})')"
curl -fL "$asset_url" -o minasuki-render.tgz
npm install ./minasuki-render.tgz
```

### Código fuente + assets reales

```bash
asset_url="$(curl -fsSL https://api.github.com/repos/farllirs/minasuki-render/releases/latest | node -e 'let s="";process.stdin.on("data",x=>s+=x).on("end",()=>{const r=JSON.parse(s);const a=r.assets.find(x=>/^minasuki-render-.+-source\.tar\.gz$/.test(x.name));if(!a){console.error("La última release no contiene el tarball de fuentes");process.exitCode=1}else process.stdout.write(a.browser_download_url)})')"
curl -fL "$asset_url" -o minasuki-render-source.tar.gz
tar -xzf minasuki-render-source.tar.gz
cd minasuki-render-1.1.1
npm ci
```

El paquete npm incluye `src/`, `bin/`, `cjs/`, `fonts/`, `types/`, `gateway/` y `README.md`, sin `node_modules`. El tarball de fuentes incluye el código, la documentación, `examples/` y sus renders; omite `node_modules/` y `tests/`. El repositorio Git conserva las pruebas unitarias y visuales para desarrollo.

## Primer render

```js
import { render } from 'minasuki-render';
import { writeFile } from 'node:fs/promises';

const png = await render(`
  <div style="width:600px;padding:40px;font-family:Inter;background:#0f172a;color:#fff">
    <h1 style="margin:0">Hola, Minasuki</h1>
  </div>
`, { width: 600, height: 'auto' });

await writeFile('out.png', png);
```

`height: 'auto'` ajusta el alto al contenido. `render` devuelve un `Buffer` para PNG, JPEG, WebP, GIF y APNG; un `string` para SVG; y `{ data, width, height }` para `raw`.

### CommonJS

```js
const { render } = require('minasuki-render');

const png = await render('<h1 style="font-family:Inter">Hola</h1>', {
  width: 480,
  height: 'auto',
});
```

### CLI

```bash
# archivo → archivo
minasuki-render card.html -o card.png -w 900 -h auto

# stdin → stdout
cat card.html | minasuki-render -o card.png

# animación
minasuki-render anim.html -o anim.gif --fps 12 --duration 2

# servidor
minasuki-render serve --port 3000 --token secreto

# red y búsqueda a través de tu pasarela propia
minasuki-render card.html -o card.png --gateway-url https://mi-pasarela.vercel.app --gateway-token secreto
minasuki-render serve --port 3000 --gateway-url https://mi-pasarela.vercel.app --gateway-token secreto
```

> **Termux:** el comando `minasuki-render` es un lanzador `/bin/sh` que localiza Node aunque Termux no tenga `/usr/bin/env`, así que funciona sin `termux-fix-shebang` ni rutas manuales.
> **Windows:** usa `minasuki-render-node`, el alias con shebang estándar de Node (npm instala ambos comandos).

## Pasarela propia y búsqueda (v1.1)

La carpeta [`gateway/`](gateway) es una pasarela gratuita para Vercel (y alternativa en Cloudflare Workers con `gateway/wrangler.toml`), sin dependencias npm ni claves de terceros: búsqueda web/imágenes con fuentes públicas sin clave (Wikipedia, Wikimedia Commons, Openverse, Google News RSS, DuckDuckGo/Bing con respaldo) y proxy controlado de recursos (`/api/fetch`, `/api/image`) con allowlist de tipos, límite de tamaño, bloqueo SSRF y rate limit. El paquete principal requiere Node ≥18; la pasarela independiente requiere Node ≥20. Los pasos de despliegue en Vercel y Cloudflare están en [`gateway/README.md`](gateway/README.md). Para probar sin cuenta ni dominio propio: `cd gateway && wrangler deploy --temporary`.

Con la pasarela configurada, **todo recurso remoto del HTML** (imágenes, CSS, `@import`, fuentes, `<script src>`) se pide a `${gateway.url}/api/fetch?url=...&as=...` y el motor **no abre conexiones directas a internet**; no hace falta `allowNetwork`.

```js
import { render, search } from 'minasuki-render';

// Red vía pasarela (token opcional si definió GATEWAY_TOKEN en Vercel)
const png = await render(htmlConImagenRemota, {
  width: 900, height: 'auto',
  gateway: { url: 'https://mi-pasarela.vercel.app', token: 'secreto' },
});

// Búsqueda web o de imágenes (type: 'web' | 'images', num 1–20, source opcional)
const web = await search('minasuki render', {
  gateway: { url: 'https://mi-pasarela.vercel.app', token: 'secreto' },
  type: 'web', num: 5,
});
const imagenes = await search('gato', { gateway: { url: 'https://mi-pasarela.vercel.app' }, type: 'images', num: 8 });
console.log(web.results, imagenes.results);
```

También se puede configurar por entorno: `MINASUKI_GATEWAY_URL` y `MINASUKI_GATEWAY_TOKEN` (sin pasar `gateway` en cada llamada), o `gateway: false` para desactivarla explícitamente.

En el servidor, `POST /render` usa la pasarela configurada en `serve({ gateway })` (nunca la del payload) y `GET|POST /search?q=...&type=web|images&num=8` expone la búsqueda:

```bash
minasuki-render serve --port 3000 --gateway-url https://mi-pasarela.vercel.app --gateway-token secreto
curl -H 'Authorization: Bearer secreto' 'http://127.0.0.1:3000/search?q=minasuki&type=web&num=5'
```

Rendimiento y servidor (v1.1): cachés compartidas de fuentes/CSS/colores/shorthands/red, carga perezosa de fuentes por familia, PNG nativo con `zlib`, región de filtros ajustada y `renderFrames` reutiliza layout si la animación no toca propiedades de layout. `serve()` añade pool opcional de `worker_threads` (`workers: true | número`), caché opcional de renders por hash (`cache: true | { ttlMs, maxEntries }`), `/search` y keep-alive configurable. Medición de etapas con `profile: true`.

## Cómo funciona

1. **DOM y CSS:** parse5 construye el árbol, css-tree recoge las hojas y la cascada calcula cada propiedad.
2. **Cajas y layout:** el árbol de cajas se traduce a Yoga; block, flex, grid, tablas, inline y absolutos comparten el mismo sistema de coordenadas.
3. **Texto:** cada línea se mide y se convierte a paths de OpenType, así que el SVG no necesita fuentes del sistema.
4. **Pintado:** fondos, bordes, sombras, gradientes, filtros, `clip-path` y transforms se serializan a SVG.
5. **Rasterizado:** resvg (WASM) produce los píxeles y los codificadores generan PNG, JPEG, WebP, GIF o APNG.

## Cobertura

- **Layout:** block, inline, inline-block, flex, grid con `auto-fill`/`auto-fit` y `minmax`, tablas con `thead`/`tbody`, listas, `position`, `z-index`, `overflow`, `box-sizing` y colapso de márgenes.
- **CSS:** especificidad, `!important`, herencia, pseudo-clases, `::before`/`::after`, `var()`, `calc()`, `min()`, `max()`, `clamp()` y `@media`.
- **Pintado:** múltiples fondos, gradientes linear/radial/repeating, `background-clip:text` con gradientes y colores sólidos, imágenes, bordes por lado, `border-radius`, `outline`, `box-shadow` (incluye `inset`), `text-shadow`, `transform`, `opacity`, `filter`, `clip-path` y `mix-blend-mode`.
- **Texto y fuentes:** 12 TTF incluidas, `@font-face`, `@import`, `<link>`, WOFF2, fuentes remotas con `allowNetwork`, `letter-spacing`, `word-spacing`, `text-align`, `text-indent`, `text-transform`, `text-decoration`, `white-space`, `word-break`, `overflow-wrap`, `text-overflow: ellipsis` y `-webkit-text-stroke`.
- **JavaScript:** `<script>` clásicos y `DOMContentLoaded` en un sandbox QuickJS con mini DOM, `setTimeout`/`setInterval` y corte de bucles infinitos.
- **Animación:** `@keyframes` a GIF, APNG o SVG animado; también frames RGBA para tu propio codificador.

<details>
<summary>Cobertura CSS detallada</summary>

- **Selectores:** tipo, clase, id, atributo, descendiente, hijo, hermano, `:is`, `:where`, `:not`, `:nth-child`, `:first-child`, `:last-child`.
- **Unidades:** px, em, rem, %, vw, vh, vmin, vmax, pt, pc, in, cm, mm, ch.
- **Media:** ancho, alto, orientación, `prefers-color-scheme`, `and`, comas y `not`.
- **Fondos:** `background-size`, `background-position`, `background-repeat`, `background-clip` y capas múltiples.
- **Formas:** `border-radius` por esquina, `clip-path`, `outline-offset` y `mix-blend-mode`.
- **Texto:** `line-height`, `text-shadow`, `text-overflow`, `white-space: pre`/`nowrap` y decoraciones.

</details>

## Formatos

| Formato | Extensión | Notas |
|---|---|---|
| PNG | `.png` | RGBA, `scale` para pixel ratio |
| JPEG | `.jpg` / `.jpeg` | `quality` 1–100; en gráficos planos PNG/WebP puede pesar menos |
| WebP | `.webp` | WASM, `quality` 1–100 |
| SVG | `.svg` | Estático o animado con `svg.animated` |
| GIF | `.gif` | Requiere `animate`; paleta y dithering |
| APNG | `.apng` | Animación con canal alfa |
| raw | — | `{ data, width, height }` RGBA para tu encoder |

BMP y otros formatos no listados se rechazan como formatos no soportados.

## Animación

```js
// GIF
const gif = await render(html, {
  width: 480, height: 270, format: 'gif',
  animate: { fps: 12, duration: 2, loop: 0 },
});

// APNG con alfa
const apng = await render(html, {
  width: 480, height: 270, format: 'apng',
  animate: { fps: 12, duration: 2 },
});

// SVG animado con CSS @keyframes
const svg = await render(html, {
  width: 480, height: 270, format: 'svg',
  svg: { animated: true },
});

// Frame estático en t = 0.5 s
const png = await render(html, {
  width: 480, height: 270,
  animate: { time: 0.5 },
});
```

Cada frame reconstruye el árbol de cajas y el layout si la animación toca propiedades de layout; si solo anima color, opacidad o transform, reutiliza el layout y solo repinta.

## API

### `render(input, options)`

`input` es un string HTML o `{ html }`. Devuelve un `Buffer` (PNG/JPEG/WebP/GIF/APNG), un `string` (SVG) o `{ data, width, height }` (raw).

| Opción | Tipo | Default | Descripción |
|---|---|---|---|
| `width` | `number` | `800` | Viewport horizontal |
| `height` | `number \| 'auto'` | `'auto'` | Alto del viewport o alto del contenido |
| `scale` | `number` | `1` | Pixel ratio (1–8 recomendado) |
| `format` | `Format` | `'png'` | Formato de salida |
| `quality` | `number` | `90` | Calidad JPEG/WebP |
| `background` | `string` | — | Color de fondo CSS |
| `vars` | `Record<string, string>` | — | Inyecta propiedades CSS `--nombre` y sustituye marcadores `{{nombre}}` en el HTML |
| `fonts` | `FontSpec[]` | — | Fuentes locales, en buffer o URL |
| `baseDir` | `string` | `process.cwd()` | Base para rutas e imágenes |
| `allowNetwork` | `boolean` | `false` | Permite recursos HTTP(S) directos (bloquea IPs privadas) |
| `gateway` | `string \| { url, token?, timeoutMs? } \| false` | env `MINASUKI_GATEWAY_URL` | Enruta todo recurso HTTP(S) por tu pasarela `gateway/` sin red directa |
| `networkTimeoutMs` | `number` | `10000` | Timeout por descarga de recurso |
| `profile` | `boolean` | `false` | Devuelve tiempos por etapa en `renderDocument` (`MINASUKI_PROFILE=1`) |
| `js` | `boolean \| object` | `true` | Sandbox QuickJS (`timeoutMs`, `memoryMb`) |
| `animate` | `boolean \| object` | — | `{ fps, duration, loop, time }` |
| `gif` | `object` | — | `{ colors, transparent, dither }` |
| `svg` | `object` | — | `{ animated: true }` |
| `media` | `object` | — | `{ colorScheme: 'light' \| 'dark' }` |
| `warnings` | `(w) => void` | — | Recibe cada warning sin lanzar excepción |

### `renderFrames(input, options)`

Devuelve `{ frames, width, height, fps, durationMs }`, donde cada frame es `{ data, width, height, timeMs }` en RGBA.

```js
const { frames, fps } = await renderFrames(html, {
  width: 320,
  height: 180,
  animate: { fps: 12, duration: 1 },
});
```

### `createRenderer(defaults)`

Crea un renderer con opciones fijas y `registerFont`/`close` incluidos.

```js
import { createRenderer } from 'minasuki-render';

const r = createRenderer({ width: 900, format: 'webp', quality: 82 });
const webp = await r.render(html);
await r.close();
```

### `registerFont(spec)`

Registra una fuente global para todas las llamadas.

```js
import { registerFont } from 'minasuki-render';

registerFont({ name: 'MiFuente', path: './fonts/MiFuente.ttf', weight: 700 });
```

### `search(query, options)`

Búsqueda web (`type: 'web'`) o de imágenes (`type: 'images'`) a través de la pasarela. Devuelve `{ query, type, results, providers, ms, cached? }`; cada resultado web es `{ title, url, snippet, source }` y los de imagen añaden `imageUrl`, `thumbnail`, `landing`, `width`, `height`.

| Opción | Tipo | Default | Descripción |
|---|---|---|---|
| `type` | `'web' \| 'images'` | `'web'` | Tipo de búsqueda |
| `num` | `number` | `8` | Resultados deseados (1–20) |
| `source` | `string` | — | Filtra una fuente concreta (p. ej. `wikipedia`, `openverse`) |
| `gateway` | `string \| { url, token? } \| false` | env | Pasarela a usar; nunca usa claves de terceros |
| `timeoutMs` | `number` | `15000` | Timeout de la petición |
| `signal` | `AbortSignal` | — | Cancelación |

## Servidor HTTP

```bash
curl -X POST 'http://127.0.0.1:3000/render' \
  -H 'Authorization: Bearer secreto' \
  -H 'Content-Type: text/html' \
  --data '<h1 style="font-family:Inter">Hola</h1>' \
  -o out.png
```

`POST /render` acepta JSON (`{ html, ...opciones }`) o `text/html` con opciones por query. Con `?json=1` devuelve `{ format, width, height, data }` en base64. `GET|POST /search` busca a través de la pasarela configurada en el servidor. También existen `GET /health` y `GET /formats`. Las opciones de red, acceso interno y pasarela las decide solo el servidor, nunca el payload.

### `serve(options)`

| Opción | Default | Descripción |
|---|---|---|
| `port` | `3000` | Puerto (`0` elige uno libre) |
| `host` | `'127.0.0.1'` | Interfaz de escucha |
| `token` | — | Bearer token obligatorio si se define (para `/render` y `/search`) |
| `allowNetwork` | `false` | Habilita red directa y bloquea IPs privadas |
| `allowInternal` | `false` | Permite IPs/rutas internas (úsese con cuidado) |
| `gateway` | — | Pasarela para recursos remotos y `/search` (URL u objeto; env como respaldo) |
| `workers` | `0` | Pool de `worker_threads`: `true` usa núcleos libres, un número fija tamaño |
| `cache` | — | Caché de renders: `true` (60 s), número (TTL ms) o `{ ttlMs, maxEntries }` |
| `cors` | — | Origen permitido o `true` para `*` |
| `baseDir` | — | Restringe rutas de archivos |
| `maxBodyBytes` | `2 MB` | Tamaño máximo de payload |
| `maxPixels` | `4096²` | Límite de viewport × escala |
| `maxFrames` | `300` | Frames máximos por animación |
| `timeoutMs` | `30000` | Tiempo máximo por render |
| `maxConcurrent` | `2` | Renders simultáneos |
| `maxQueue` | `32` | Cola de espera |
| `keepAliveTimeoutMs` | `5000` | Keep-alive HTTP |

## Ejemplos

```bash
node examples/basic.mjs      # ESM
node examples/frames.mjs     # GIF + frames
node examples/cjs.cjs        # CommonJS
node examples/server.mjs     # servidor HTTP
```

## Pruebas

> Esta sección aplica al repositorio Git; el tarball de fuentes de la release no incluye la carpeta `tests/`.

```bash
npm test              # 78 pruebas unitarias
npm run test:visual   # 12 fixtures contra goldens (pixelmatch)
```

La suite cubre valores CSS, cascada, layout block/flex/grid/tabla, easing e interpolación, cabeceras de formato y robustez: HTML roto, CSS inválido, imágenes faltantes, bucles JS, 5 000 nodos y `vars`. La verificación local del 17-12-2026 pasó 78/78 unitarias y 12/12 fixtures visuales (0.000 % diff); incluye regresiones para inline-block, pseudo-elementos vacíos, `vars`, fondo de `body`, márgenes colapsados, tiempos GIF y animaciones.

## Rendimiento y límites

- En Termux/Android, 5 000 divs simples tardan aproximadamente **4–5 s** tras las cachés de v1.1 (antes 8–16 s; benchmark en `tests/bench/`). Para cargas grandes, usa el servidor con `workers` y caché o divide el trabajo en varias imágenes.
- Los assets remotos están desactivados por defecto; `allowNetwork` habilita HTTP(S) directos y bloquea IPs privadas para evitar SSRF, o usa `gateway` para enrutar todo por tu pasarela.
- El sandbox JS está pensado para scripts de presentación, no para aplicaciones completas.
- Las transformaciones 3D (`rotateX`, `perspective`), `position: sticky` avanzado y `backdrop-filter` no están implementados; `backdrop-filter` emite un warning y se pinta sin desenfoque.
- Las fuentes incluidas no cubren emojis a color ni CJK. Un glifo ausente emite `font-glyph`; se puede registrar una fuente de contornos compatible, aunque las fuentes de emoji a color no se rasterizan como emoji a color.

## Fuentes

Las fuentes incluidas están en [`fonts/`](fonts) bajo SIL OFL 1.1. Si necesitas CJK, símbolos o una tipografía corporativa, registra una fuente de contornos compatible. Las fuentes de emoji a color no están soportadas:

```js
await render(html, {
  fonts: [{ name: 'MiFuente', url: 'https://ejemplo.com/fuente.woff2', weight: 400 }],
  allowNetwork: true,
});
```

## Historial de versiones y reversión

Cada versión publicada conserva su etiqueta, notas y archivos descargables en [GitHub Releases](https://github.com/farllirs/minasuki-render/releases). La versión anterior sigue disponible para volver atrás:

| Versión | Estado |
|---|---|
| [1.1.1](https://github.com/farllirs/minasuki-render/releases/tag/v1.1.1) | Correcciones de layout, CSS, GIF y APIs.
| [1.1.0](https://github.com/farllirs/minasuki-render/releases/tag/v1.1.0) | Versión anterior conservada.

Para reinstalar 1.1.0 desde su artefacto sin depender de que sea la última versión:

```bash
curl -fL -o minasuki-render-1.1.0.tgz \
  https://github.com/farllirs/minasuki-render/releases/download/v1.1.0/minasuki-render-1.1.0.tgz
npm install ./minasuki-render-1.1.0.tgz
```

Guarda el `.tgz` de la versión usada si necesitas repetir la reversión sin red.

## Licencia

Código bajo [MIT](LICENSE). Fuentes bajo [SIL OFL 1.1](fonts/LICENSE-OFL.txt).

---

<p align="center">
  Hecho con calma, WASM y bastante café.<br>
  <b>Minasuki Render</b>
</p>
