<p align="center">
  <img src="https://raw.githubusercontent.com/farllirs/minasuki-render/v1.2.0/assets/readme/hero.svg" alt="Minasuki Render: motor Node.js que transforma HTML y CSS en imágenes, con el icono original y una paleta miel y crema" width="100%">
</p>

<p align="center">
  <a href="https://github.com/farllirs/minasuki-render/releases/latest"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/farllirs/minasuki-render?color=C77800&label=release"></a>
  <img alt="Node.js 18 o superior" src="https://img.shields.io/badge/Node.js-%E2%89%A518-C77800">
  <img alt="Siete formatos de salida" src="https://img.shields.io/badge/formatos-7-FFD60A">
  <a href="LICENSE"><img alt="Licencia MIT" src="https://img.shields.io/badge/licencia-MIT-C77800"></a>
</p>

<p align="center"><strong>Renderizado HTML y CSS para Node.js, sin Chromium ni binarios nativos.</strong></p>

Minasuki Render compone documentos, tarjetas, gráficos y animaciones mediante su propio motor de layout, tipografía y rasterizado. La salida puede ser raster, vectorial o una secuencia animada.

## Inicio rápido

Descarga el tarball de la [release 1.2.0](https://github.com/farllirs/minasuki-render/releases/tag/v1.2.0) e instálalo en tu proyecto:

```sh
curl -fL -o minasuki-render-1.2.0.tgz \
  https://github.com/farllirs/minasuki-render/releases/download/v1.2.0/minasuki-render-1.2.0.tgz
npm install ./minasuki-render-1.2.0.tgz
```

```js
import { render } from 'minasuki-render';
import { writeFile } from 'node:fs/promises';

const image = await render('<main><h1>Hola, mundo</h1></main>', {
  width: 1200,
  height: 'auto',
  format: 'png',
});

await writeFile('salida.png', image);
```

## Formatos

| Formato | Resultado | Uso habitual |
|---|---|---|
| PNG | Buffer | Texto, gráficos y transparencia |
| JPEG | Buffer | Imágenes rasterizadas con compresión |
| WebP | Buffer | Imágenes raster compactas |
| SVG | Texto SVG | Salida vectorial |
| GIF | Buffer animado | Animaciones con paleta limitada |
| APNG | Buffer animado | Animaciones con transparencia |
| raw | Datos RGBA y dimensiones | Integración con otros codificadores |

`renderAnimation()` produce GIF, APNG o SVG animado. `renderDetailed()` devuelve dimensiones, fuentes, recursos, advertencias y tiempos de perfil; `strict: true` permite rechazar resultados con advertencias.

## Muestras

<p align="center">
  <img src="https://raw.githubusercontent.com/farllirs/minasuki-render/v1.2.0/assets/showcase/2026-minimal/02-tea-product.png" alt="Composición PNG de un envase de té en tonos miel y crema" width="48%">
  <img src="https://raw.githubusercontent.com/farllirs/minasuki-render/v1.2.0/assets/showcase/2026-minimal/03-engine-dashboard.webp" alt="Panel WebP con capacidades del motor" width="48%">
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/farllirs/minasuki-render/v1.2.0/assets/showcase/2026-minimal/05-render-pipeline.svg">Diagrama SVG</a> ·
  <a href="https://raw.githubusercontent.com/farllirs/minasuki-render/v1.2.0/assets/showcase/2026-minimal/06-logo-orbit.gif">Animación GIF</a> ·
  <a href="https://raw.githubusercontent.com/farllirs/minasuki-render/v1.2.0/assets/showcase/2026-minimal/07-honey-waves.apng">Animación APNG</a>
</p>

Las fuentes HTML de estas muestras y el generador que las produce están en [`examples/brand-showcase/`](examples/brand-showcase/).

## Compatibilidad y documentación

- Node.js 18 o superior; módulos ESM y CommonJS, tipos TypeScript y CLI.
- La red está desactivada por defecto. Los recursos remotos requieren `allowNetwork: true` o una pasarela configurada.
- El motor no implementa Chromium ni ejecuta JavaScript de página.

Consulta las [guías de uso](https://github.com/farllirs/minasuki-render/tree/v1.2.0/docs), la [API](https://github.com/farllirs/minasuki-render/tree/v1.2.0/docs/api), los [cambios por versión](https://github.com/farllirs/minasuki-render/tree/v1.2.0/changes) y la [página del proyecto](https://minasuki.farllirs.com).

## Licencia

[MIT](LICENSE).
