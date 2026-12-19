# Inicio rápido

Minasuki Render requiere Node.js 18 o superior. Se distribuye desde [GitHub Releases](https://github.com/farllirs/minasuki-render/releases), no desde npm.

## Instalar

Descarga el archivo `.tgz` de la versión elegida y añádelo al proyecto:

```sh
npm install ./minasuki-render-1.2.0.tgz
```

## Renderizar HTML a PNG

```js
import { render } from 'minasuki-render';
import { writeFile } from 'node:fs/promises';

const png = await render('<main><h1>Hola, mundo</h1></main>', {
  width: 1200,
  height: 'auto',
  format: 'png',
});

await writeFile('salida.png', png);
```

`render()` devuelve un `Buffer` para formatos raster, texto para SVG y un objeto RGBA para `raw`. La misma API está disponible en CommonJS; los detalles están en [renderizado y diagnósticos](api/render.md).

## Línea de comandos

```sh
minasuki-render entrada.html salida.png --width 1200 --height auto
```

Consulta `minasuki-render --help` para las opciones CLI. Para animación, fuentes o recursos remotos, continúa con las guías de [animación](api/animation.md), [fuentes](api/fonts.md) y [red](api/network.md).
