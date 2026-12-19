# Errores comunes

| Código o síntoma | Causa probable | Acción |
|---|---|---|
| `font-fallback` | Familia no encontrada | Revisa el nombre y el [manifiesto](../fonts/manifest.json) |
| `font-parse` / `font-woff2` | Fuente inválida o conversión fallida | Comprueba el archivo y formato; WOFF2 debe descomprimirse a OpenType válido |
| `image` / `net` | Recurso inaccesible o red desactivada | Revisa URL, `baseDir`, `allowNetwork` y `gateway` |
| `invalid-svg` | SVG incompleto | Cierra los elementos SVG y revisa atributos |
| `svg-reference` | Referencia local ausente, por ejemplo `url(#id)` | Añade el elemento referenciado o corrige el id |
| `STRICT_RENDER_WARNINGS` | `strict: true` encontró warnings | Lee el arreglo `error.warnings` y corrige o maneja cada causa |
| Límite de frames/píxeles | Trabajo supera `maxFrames` o `maxPixels` | Reduce resolución, duración o FPS, o ajusta el límite deliberadamente |
