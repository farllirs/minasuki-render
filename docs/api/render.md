# API de renderizado

`render(input, options)` acepta HTML como texto o como `{ html }`. Devuelve un `Buffer` para PNG, JPEG, WebP, GIF y APNG; una cadena para SVG; y `{ data, width, height }` para `raw`.

```js
const png = await render(html, {
  width: 1200,
  height: 'auto',
  format: 'png',
  quality: 'high',
});
```

## Dimensiones y calidad

`width` y `height` definen el viewport lógico. `outputWidth` y `outputHeight` fijan las dimensiones raster de salida conservando la proporción; `scale` y `devicePixelRatio` controlan la escala.

Los presets de dimensiones son `social-card` (1200×630), `presentation` (1920×1080), `avatar` (512×512), `banner` (1500×500) y `document` (1240×1754).

`quality` acepta un valor numérico o los perfiles `draft`, `standard`, `high` y `print`. Los perfiles sugieren escala y compresión; una escala o tamaño de salida explícitos tienen prioridad.

| Perfil | Escala predeterminada | Calidad JPEG/WebP | Compresión PNG |
|---|---:|---:|---:|
| `draft` | 1 | 70 | 1 |
| `standard` | 1 | 85 | 6 |
| `high` | 2 | 92 | 7 |
| `print` | 3 | 95 | 9 |

`maxPixels`, `maxFrames` y `timeoutMs` limitan el trabajo. `signal` cancela una operación en curso. Las opciones específicas de cada codificador están bajo `png`, `webp`, `gif` y `apng`.

## Diagnósticos

`renderDetailed()` envuelve el resultado y añade dimensiones, formato, advertencias, fuentes, frames, recursos y tiempos de perfil:

```js
const result = await renderDetailed(html, { format: 'png', profile: true });
console.log(result.width, result.warnings, result.resources, result.timings);
```

Con `strict: true`, un render con advertencias de bloqueo lanza `STRICT_RENDER_WARNINGS` e incluye la lista `warnings` en el error. También puedes recibir avisos con `warnings: event => console.warn(event.code, event.message)`.

## Crear un renderer reutilizable

`createRenderer(defaults)` crea una instancia que conserva valores predeterminados para llamadas posteriores. Usa `renderDetailed()` cuando la aplicación necesite revisar recursos y advertencias antes de guardar o entregar la imagen.
