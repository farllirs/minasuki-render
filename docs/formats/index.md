# Formatos

| Formato | Tipo de resultado | Uso habitual | Observaciones |
|---|---|---|---|
| PNG | `Buffer` | Texto, diagramas y transparencia | Raster sin pérdida |
| JPEG | `Buffer` | Imágenes rasterizadas con compresión | Ajusta `quality` |
| WebP | `Buffer` | Imágenes raster compactas | Admite codificación con y sin pérdida |
| SVG | `string` | Salida vectorial | Puede incluir animación CSS |
| GIF | `Buffer` | Animaciones compatibles | Paleta limitada y transparencia de 1 bit |
| APNG | `Buffer` | Animaciones con transparencia | Conserva más colores que GIF |
| raw | `{ data, width, height }` | Otros codificadores | Buffer RGBA |

`scale` aumenta la resolución raster. PNG acepta `png.compressionLevel` (0–9). WebP acepta `webp.lossless`, `webp.method`, `webp.nearLossless` y `webp.exact`. APNG acepta `apng.colors` (0 mantiene todos los colores). GIF y APNG aceptan retardos por frame y consolidan frames consecutivos idénticos.

AVIF, PDF, MP4/WebM y Lottie no forman parte de los formatos actuales.
