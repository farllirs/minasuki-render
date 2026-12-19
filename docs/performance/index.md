# Rendimiento

El costo depende del tamaño raster, el número de frames, los filtros y el contenido de cada página.

- Reduce `width`, `height`, `scale`, duración o FPS cuando el caso lo permita.
- Usa `renderFrames` para separar la generación de frames de su codificación.
- Activa `profile: true` y lee `timings` desde `renderDetailed` para encontrar etapas lentas.
- Para lotes, considera `createRenderPool` y límites de concurrencia.

Los benchmarks comparables deberán registrar hardware, Node, formato, resolución, FPS, P50/P95, memoria y diferencias visuales. No compares mediciones de equipos distintos como una regresión directa.
