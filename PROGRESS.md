# PROGRESS — Minasuki Render

> Estado del motor HTML/CSS → imagen. Última actualización: 2026-12-10.
> Checklist del plan: **100 % completada**. Listo para publicar.
> `npm test` 36/36 en verde · 12/12 goldens visuales sin diferencias · paquete instalado y probado en limpio.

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

## Pruebas

- Unitarias (`node --test tests/unit/`): **36/36 verdes** (última corrida 2026-12-10).
- Visuales (`node tests/visual.test.js`): **12/12 fixtures, 0.000 % diff** contra goldens.
- Cobertura: valores CSS, cascada, layout 1–7, easing/interpolación/frames, cabeceras de formato y robustez (HTML roto, CSS inválido, imagen faltante, bucle JS, 5 000 nodos, `vars`).
- Paquete limpio: PNG ESM, PNG CJS, SVG, `renderFrames`, CLI por stdin, instalación global con lanzador `/bin/sh`, `serve` con auth 401/200 y JSON con dimensiones.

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

1. **Rendimiento**: 5 000 divs simples tardan ~8–16 s en Termux/Android; la meta del plan era <3 s. Documentado en README.
2. **CLI y shebang**: resuelto con `bin/minasuki-render`, un lanzador `/bin/sh` que resuelve el enlace de npm y localiza Node sin depender de `/usr/bin/env` (inexistente en Termux). En Windows se usa el alias `minasuki-render-node`.
3. **Assets del README**: `assets/` y `examples/` no forman parte del paquete npm (solo del repositorio); `files` incluye `src`, `bin`, `cjs`, `fonts`, `types` y `README.md`.
4. **CJK/emoji**: las fuentes incluidas son latinas; para CJK hay que registrar una fuente propia.
5. **CSS no soportado**: transformaciones 3D (`rotateX`, `perspective`), `position: sticky` avanzado, `backdrop-filter`; se ignoran con warning cuando aplica.
6. **Red**: desactivada por defecto; `allowNetwork` bloquea IPs privadas (anti-SSRF).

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
