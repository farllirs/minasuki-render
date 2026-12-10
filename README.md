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

## Qué es

Minasuki Render convierte HTML y CSS en imágenes desde Node. Hace layout real con Yoga, resuelve la cascada, convierte el texto a paths y rasteriza con WASM; no descarga Chromium ni compila módulos nativos.

Sirve para tarjetas sociales, previews, banners, certificados, niveles de Discord o cualquier imagen que hoy generarías abriendo un navegador.

## Salidas reales

<p align="center">
  <img src="assets/readme/showcase.png" alt="Tres plantillas de Minasuki Render: bienvenida, subida de nivel y perfil" width="100%">
</p>

Las tres se renderizaron con el propio motor desde HTML, sin capturas ni retoques. El código está en [`examples/templates/`](examples/templates) y se regenera con:

```bash
node examples/render-templates.mjs
```

## Primer render

```bash
npm install minasuki-render
```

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
```

> **Termux:** el comando `minasuki-render` es un lanzador `/bin/sh` que localiza Node aunque Termux no tenga `/usr/bin/env`, así que funciona sin `termux-fix-shebang` ni rutas manuales.
> **Windows:** usa `minasuki-render-node`, el alias con shebang estándar de Node (npm instala ambos comandos).

## Cómo funciona

1. **DOM y CSS:** parse5 construye el árbol, css-tree recoge las hojas y la cascada calcula cada propiedad.
2. **Cajas y layout:** el árbol de cajas se traduce a Yoga; block, flex, grid, tablas, inline y absolutos comparten el mismo sistema de coordenadas.
3. **Texto:** cada línea se mide y se convierte a paths de OpenType, así que el SVG no necesita fuentes del sistema.
4. **Pintado:** fondos, bordes, sombras, gradientes, filtros, `clip-path` y transforms se serializan a SVG.
5. **Rasterizado:** resvg (WASM) produce los píxeles y los codificadores generan PNG, JPEG, WebP, GIF o APNG.

## Cobertura

- **Layout:** block, inline, inline-block, flex, grid con `auto-fill`/`auto-fit` y `minmax`, tablas con `thead`/`tbody`, listas, `position`, `z-index`, `overflow`, `box-sizing` y colapso de márgenes.
- **CSS:** especificidad, `!important`, herencia, pseudo-clases, `::before`/`::after`, `var()`, `calc()`, `min()`, `max()`, `clamp()` y `@media`.
- **Pintado:** múltiples fondos, gradientes linear/radial/repeating, imágenes, bordes por lado, `border-radius`, `outline`, `box-shadow` (incluye `inset`), `text-shadow`, `transform`, `opacity`, `filter`, `clip-path` y `mix-blend-mode`.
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
| JPEG | `.jpg` / `.jpeg` | `quality` 1–100 |
| WebP | `.webp` | WASM, `quality` 1–100 |
| SVG | `.svg` | Estático o animado con `svg.animated` |
| GIF | `.gif` | Requiere `animate`; paleta y dithering |
| APNG | `.apng` | Animación con canal alfa |
| raw | — | `{ data, width, height }` RGBA para tu encoder |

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

Cada frame reconstruye el árbol de cajas y el layout, así que animar `width`, `padding` o `transform` no rompe la composición.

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
| `vars` | `Record<string, string>` | — | Variables `--nombre` inyectadas |
| `fonts` | `FontSpec[]` | — | Fuentes locales, en buffer o URL |
| `baseDir` | `string` | `process.cwd()` | Base para rutas e imágenes |
| `allowNetwork` | `boolean` | `false` | Permite recursos HTTP(S) |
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

## Servidor HTTP

```bash
curl -X POST 'http://127.0.0.1:3000/render' \
  -H 'Authorization: Bearer secreto' \
  -H 'Content-Type: text/html' \
  --data '<h1 style="font-family:Inter">Hola</h1>' \
  -o out.png
```

`POST /render` acepta JSON (`{ html, ...opciones }`) o `text/html` con opciones por query. Con `?json=1` devuelve `{ format, width, height, data }` en base64. También existen `GET /health` y `GET /formats`.

### `serve(options)`

| Opción | Default | Descripción |
|---|---|---|
| `port` | `3000` | Puerto (`0` elige uno libre) |
| `host` | `'127.0.0.1'` | Interfaz de escucha |
| `token` | — | Bearer token obligatorio si se define |
| `allowNetwork` | `false` | Habilita red y bloquea IPs privadas |
| `baseDir` | — | Restringe rutas de archivos |
| `maxBodyBytes` | `2 MB` | Tamaño máximo de payload |
| `maxPixels` | `4096²` | Límite de viewport × escala |
| `maxFrames` | `300` | Frames máximos por animación |
| `timeoutMs` | `30000` | Tiempo máximo por render |
| `maxConcurrent` | `2` | Renders simultáneos |
| `maxQueue` | `32` | Cola de espera |

## Ejemplos

```bash
node examples/basic.mjs      # ESM
node examples/frames.mjs     # GIF + frames
node examples/cjs.cjs        # CommonJS
node examples/server.mjs     # servidor HTTP
```

## Pruebas

```bash
npm test              # 36 pruebas unitarias
npm run test:visual   # 12 fixtures contra goldens (pixelmatch)
```

La suite cubre valores CSS, cascada, layout block/flex/grid/tabla, easing e interpolación, cabeceras de formato y robustez: HTML roto, CSS inválido, imágenes faltantes, bucles JS, 5 000 nodos y `vars`.

## Rendimiento y límites

- En Termux/Android, 5 000 divs simples tardan aproximadamente **8–16 s**. Para cargas grandes, usa el servidor con cola y límites o divide el trabajo en varias imágenes.
- Los assets remotos están desactivados por defecto; `allowNetwork` habilita HTTP(S) y bloquea IPs privadas para evitar SSRF.
- El sandbox JS está pensado para scripts de presentación, no para aplicaciones completas.
- Las transformaciones 3D (`rotateX`, `perspective`), `position: sticky` avanzado y `backdrop-filter` no están implementados; se ignoran con warning cuando corresponde.

## Fuentes

Las fuentes incluidas están en [`fonts/`](fonts) bajo SIL OFL 1.1. Si necesitas CJK, emojis o una tipografía corporativa, regístrala tú:

```js
await render(html, {
  fonts: [{ name: 'MiFuente', url: 'https://ejemplo.com/fuente.woff2', weight: 400 }],
  allowNetwork: true,
});
```

## Licencia

Código bajo [MIT](LICENSE). Fuentes bajo [SIL OFL 1.1](fonts/LICENSE-OFL.txt).

---

<p align="center">
  Hecho con calma, WASM y bastante café.<br>
  <b>Minasuki Render</b>
</p>
