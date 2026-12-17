# Plan 1.2 — Relevo al agente de documentación y endurecimiento

> Reemplaza a `PLAN-1.1.md` (ciclo 1.1 cerrado; su historial queda en git y en `PROGRESS.md`).
> Fecha de relevo: 2026-12-17. Base: `main` en `db44c53` + `examples/workers/professional/` sin commitear.
> Siguiente agente: **agente de documentación**. Misión: tomar las pruebas reales hechas por JARVIS y por otros agentes/entornos, convertirlas en documentación verificable, reproducir y corregir errores, mejorar el funcionamiento del paquete y dejar evidencia y regresiones.

> **Lee primero:** este archivo, `PROGRESS.md`, `README.md`, `gateway/README.md` y `examples/workers/professional/output/manifest.json`. No rehagas lo que ya está probado; parte de esa evidencia.

> **Naturaleza de esta documentación:** lo que aquí se documenta **no es la documentación exacta del repositorio** ni una copia del README oficial. Es **documentación real de campo**: errores que pasan normalmente, comportamientos en otros dispositivos y entornos, actividades de otros modelos/agentes en entornos seguros y no seguros, límites y soluciones verificadas. La documentación oficial del paquete sigue siendo `README.md`, `gateway/README.md` y `PROGRESS.md`; la evidencia ampliada de campo vive en `~/Minasuki Docs/` (ver `~/Minasuki Docs/README.md`).

> **Rama `web`:** la administra **otro agente**. No hacer checkout, edición, commit ni push a `web`/`site/` desde este relevo. Si hace falta un cambio o push en la web, anotarlo en **`~/Minasuki Docs/pendientes-web.md`** con motivo, evidencia, ruta y prioridad para que el agente web lo aplique.

---

## 1. Estado de partida (no romper)

- **Paquete:** `minasuki-render@1.1.0`, ESM + CJS, CLI, servidor HTTP y pasarela `gateway/` (Vercel y Cloudflare Workers). Sin Chromium ni binarios nativos.
- **Distribución:** GitHub Release `v1.1.0` (no se publica en npm; la cuenta npm del Señor está bloqueada por 2FA):
  - Paquete: `https://github.com/farllirs/minasuki-render/releases/download/v1.1.0/minasuki-render-1.1.0.tgz` (78 archivos, sin `node_modules`).
  - Fuente + assets: `https://github.com/farllirs/minasuki-render/releases/download/v1.1.0/minasuki-render-1.1.0-source.tar.gz`.
- **Web:** rama `web` (commit `b8aba72`) con `site/` publicado en Vercel y `https://minasuki.farllirs.com` vía Cloudflare. `main` no tiene `site/` ni archivos de Vercel/entorno; **no mezclar ramas**. La rama `web` está delegada a otro agente: este relevo no la toca; los cambios que necesite la web se anotan en `~/Minasuki Docs/pendientes-web.md`.
- **Repo limpio:** sin `node_modules/` en raíz; `package-lock.json` sí está versionado. `examples/workers/` es territorio del Señor y está **untracked**: los borradores `render-worker.mjs`, `pool.mjs` y `batch.mjs` no se tocan ni se commitean sin autorización explícita.
- **Entorno de referencia:** Termux/Android arm64, Node v26.13.1, npm 12.2.2. npm bloquea dependencias `remote` (`EALLOWREMOTE`): para instalar el Release usar `curl` a archivo local + `npm install --no-save ./minasuki-render-1.1.0.tgz` (o `npm install ./archivo.tgz`).
- **Reglas de publicación:** sin login ni credenciales de terceros, sin publicar en npm, sin acoplar CLIs de despliegue al paquete, sin dejar `node_modules`, `.vercel`, `.wrangler` ni `.env.local` versionados.

---

## 2. Evidencia real ya disponible (pruebas de JARVIS)

### Suite profesional renderizada con el Release `v1.1.0`

Ubicación: `examples/workers/professional/` (untracked). Se instaló el tarball del Release, se renderizaron 6 documentos reales y 3 formatos alternos, y se verificaron con `verify-suite.mjs` (todos **0 warnings**).

| Archivo | Caso de uso | Tamaño | Bytes | ms (manifiesto) |
|---|---|---:|---:|---:|
| `output/01-factura.png` | Factura comercial con tabla, totales y datos fiscales | 900×1160 | 62 302 | 9 431 |
| `output/02-certificado.png` | Certificado con serif, sello, firmas y marco | 1200×850 | 53 433 | 2 346 |
| `output/03-reporte-ejecutivo.png` | Dashboard ejecutivo: KPIs, barras, canales y conclusiones | 1200×900 | 57 778 | 595 |
| `output/04-tarjeta-presentacion.png` | Tarjeta de presentación (mockup de dos caras rotadas) | 1050×600 | 54 236 | 5 932 |
| `output/05-poster-evento.png` | Póster vertical de evento con agenda y manifiesto | 900×1200 | 93 772 | 1 613 |
| `output/06-ficha-producto.png` | Ficha e-commerce con empaque CSS, métodos y precio | 1100×800 | 67 969 | 2 489 |
| `output/formatos/01-factura.jpg` | Misma factura en JPEG | 900×1160 | 422 289 | 2 347 |
| `output/formatos/01-factura.webp` | Misma factura en WebP | 900×1160 | 49 982 | 2 926 |
| `output/formatos/01-factura.svg` | Misma factura en SVG | 900×1160 | 534 762 | 304 |

- **Plantillas fuente:** `templates/01-factura.html` … `templates/06-ficha-producto.html`.
- **Scripts:** `render-suite.mjs` (renderiza y genera `output/manifest.json`) y `verify-suite.mjs` (firma PNG, dimensiones, bytes, warnings). Resultado de verificación: 6 renders + 3 formatos **OK**.
- **Correcciones visuales ya hechas en plantillas (no eran bugs del motor):** alineación de meses en el reporte ejecutivo (grid de 6 columnas) y tarjetas inferiores; desbordes del póster corregidos con agenda y manifiesto; desbordes de la ficha de producto corregidos con métodos de preparación, cita y pie absoluto. Revisar de nuevo a ojo las imágenes finales junto al Señor.
- **Qué features del motor cubre la suite:** tablas, grid, flex, absolute, sombras, gradientes lineales/radiales, `border-radius`, pseudo-elementos, transformaciones 2D, tipografías `Inter`, `NotoSerif`, `JetBrainsMono`, SVG/HTML sin red, salidas PNG/JPEG/WebP/SVG.
- **Observación de rendimiento:** el primer render de cada documento grande puede pagar inicialización de WASM/fuentes (5–9 s en Android); los siguientes bajan a ~0,5–2,5 s. Útil para documentar caché/reutilización con `createRenderer` o `serve`, y para pedir mediciones en otros entornos.
- **Archivos eliminados tras la prueba:** `node_modules` dentro de `professional/`; las salidas y fuentes se conservan. No se modificó código del paquete en esta fase.

### Pruebas base del repo (re-ejecutar en entorno limpio antes de cerrar)

- `npm test` → 64/64 unitarias (incluye `net`, `server`, `gateway`, `gateway-worker`, `gateway-client`).
- `npm run test:visual` → 12/12 goldens, 0.000 % diff esperado.
- Benchmarks en `tests/bench/` y baseline en `tests/bench/baseline.json`.
- El repo no tiene `node_modules`: instalar con `npm ci` (o instalar el tarball del Release para pruebas de consumo) y limpiar antes de terminar.

---

## 3. Evidencia que aportarán otros agentes/entornos

El Señor o el propio agente de documentación irán sumando pruebas reales hechas por otros agentes y en otros entornos (documentación, automatizaciones, reportes, facturas, certificados, banners, etc.). Para cada aporte, registrar una ficha en `docs/evidencia/` o en la sección que se acuerde con el Señor (sin inventar nada):

```markdown
### Caso: [nombre corto]
- **Entorno:** SO, Node, versión de Minasuki Render, instalación (Release/local).
- **HTML/CSS de entrada:** ruta o bloque mínimo reproducible.
- **Opciones:** width, height, format, gateway, etc.
- **Esperado vs. real:** descripción y salida (bytes, dimensiones, warnings).
- **Evidencia:** ruta a PNG/HTML/log o enlace.
- **Severidad:** bloqueante / visual / rendimiento / documentación / mejora.
- **Estado:** abierto / reproducido / corregido / documentado.
```

No descartar reportes “solo de documentación”: muchas veces revelan huecos de contrato (opciones no documentadas, límites confusos, comandos de instalación que fallan en Termux, ejemplos que no corren).

**Evidencia de campo en `~/Minasuki Docs/`:** esta carpeta (fuera del repo) guarda la documentación real de errores, entornos/dispositivos, actividades de otros modelos/agentes en entornos seguros y no seguros, y scripts/resultados de prueba. No es documentación oficial exacta del paquete: es la bitácora de lo que ocurre normalmente en uso real, con su reproducibilidad. Ver `~/Minasuki Docs/README.md`; los pendientes de web van en `~/Minasuki Docs/pendientes-web.md`.

---

## 4. Plan de trabajo (fases y checkboxes)

### F0 — Relevo y línea base
- [ ] **0.1** Leer `PROGRESS.md`, `README.md`, `gateway/README.md` y esta plan; confirmar rama `main` y estado de `PLAN-1.1.md` (reemplazado por este archivo).
- [ ] **0.2** Revisar `examples/workers/professional/` y las 6 imágenes finales; anotar observaciones visuales del Señor sin modificar el borrador `examples/workers/*.mjs`.
- [ ] **0.3** Instalar dependencias y correr línea base: `npm test` (64/64), `npm run test:visual` (12/12), benchmark si el tiempo lo permite. Anotar resultados reales con fecha y entorno.
- [ ] **0.4** Crear (si el Señor lo autoriza) la estructura `docs/evidencia/` o equivalente y el índice de casos; mantener `PROGRESS.md` y este plan al día después de cada bloque.

### F1 — Ingesta y catálogo de hallazgos
- [ ] **1.1** Catalogar las pruebas de JARVIS (sección 2) y las que aporten otros agentes/entornos con la ficha de la sección 3.
- [ ] **1.2** Reproducir cada hallazgo en un HTML mínimo; separar **bug del motor**, **plantilla mal hecha**, **limitación conocida** y **hueco de documentación**.
- [ ] **1.3** Clasificar y priorizar: bloqueantes (render incorrecto/vacío/crash), visuales (layout, recortes, fuentes), rendimiento, DX/documentación. Registrar en una tabla única con ID, ruta de evidencia y responsable/estado.
- [ ] **1.4** Añadir los casos que falten al banco de pruebas cuando sea posible (HTML mínimo en `tests/fixtures/` o `examples/workers/professional/templates/` según corresponda).
- [ ] **1.5** Mantener `~/Minasuki Docs/` (errores, entornos, agentes, pruebas) y `~/Minasuki Docs/pendientes-web.md` al día; registrar entorno seguro/no seguro, dispositivo y fuente de cada prueba. Anotar allí, no en la rama `web`, cualquier cambio de web que se detecte.

### F2 — Correcciones del motor y regresiones
- [ ] **2.1** Para cada bug confirmado: escribir primero una prueba que falle (unitaria, visual o de formato), localizar la causa raíz en `src/` (layout, pintado, fuentes, red, formatos, servidor/pool) y corregir sin romper el contrato público.
- [ ] **2.2** Añadir regresiones permanentes: `tests/unit/*.test.js` o fixtures/goldens en `tests/visual.test.js` con revisión visual; nunca actualizar un golden sin justificar y revisar el diff.
- [ ] **2.3** Cuidar rendimiento: no reintroducir costes de `opentype.parse`/estilos/WASM por render; comprobar benchmarks antes/después si se toca pipeline, CSS, fuentes, pintura o codificadores.
- [ ] **2.4** Si un caso no se puede corregir aún: documentarlo en `README.md`/`PROGRESS.md` como limitación conocida con workaround y ejemplo.

### F3 — Documentación y ejemplos profesionales
- [ ] **3.1** Actualizar `README.md` con los casos de uso profesionales reales (factura, certificado, reporte, tarjeta, póster, ficha de producto), qué CSS/layout cubre cada uno y sus límites; enlazar rutas reales cuando estén versionadas.
- [ ] **3.2** Mejorar guía de instalación para entornos como Termux/Android: aclarar `curl` + `npm install ./tgz` por `EALLOWREMOTE`; verificar comandos en copia limpia.
- [ ] **3.3** Documentar con precisión la API/opciones (`render`, `renderFrames`, `createRenderer`, `search`, `serve`, pool, caché, gateway) y corregir cualquier ejemplo que falle al copiarse tal cual.
- [ ] **3.4** Decidir con el Señor si la suite profesional sale de `examples/workers/professional/` (untracked) hacia una carpeta versionada de `examples/`; si no hay autorización, dejarla en su sitio y enlazarla solo como evidencia local. **No commitear `examples/workers/` sin permiso.**
- [ ] **3.5** Mantener `gateway/README.md`, `PROGRESS.md` y `PLAN-1.2.md` sincronizados; recordar que `site/` solo vive en `web` y que **la rama `web` la administra otro agente**: no editarla ni hacer push; anotar propuestas en `~/Minasuki Docs/pendientes-web.md`.
- [ ] **3.6** Añadir sección de changelog/limitaciones/entornos probados con datos reales (no promesas sin prueba).

### F4 — Validación integral y empaquetado
- [ ] **4.1** `npm test` completo en verde y `npm run test:visual` sin diferencias; nuevos tests incluidos.
- [ ] **4.2** Prueba de consumo limpia desde el tarball del Release (o desde un `npm pack` local en temp): ESM PNG, CJS JPEG, SVG, CLI, `search`, `serve` y gateway si aplica; sin warnings.
- [ ] **4.3** Verificar que el repo queda limpio (sin `node_modules/`, temporales, `.vercel`, `.wrangler`, `.env.local`); `examples/workers/` intacto salvo autorización.
- [ ] **4.4** Si hay cambios de código/docs que justifiquen nueva versión: acordar versión con el Señor (parche `1.1.x` o menor `1.2.0`), actualizar `package.json`, `README.md`, `PROGRESS.md`, crear `npm pack` y tarball de fuente, y publicar **GitHub Release** con `gh` (nunca registro npm). Si no hay Release nuevo, dejar claro en el cierre qué queda pendiente.
- [ ] **4.5** Cerrar este plan con barra de continuidad, bitácora, `PROGRESS.md` actualizado y resumen por voz.

---

## 5. Criterios de aceptación

1. Todo hallazgo tiene ficha reproducible, estado y evidencia; ningún bug cerrado sin prueba de regresión.
2. `npm test` y `npm run test:visual` en verde en entorno limpio.
3. Documentación ejecutable: los comandos y ejemplos nuevos funcionan copiados desde cero.
4. Cero archivos de entorno/dependencias en git; `main` sin `site/`; `web` sin código del cliente.
5. Sin invención de resultados: cada cifra o captura corresponde a una ejecución real o al manifiesto existente.
6. Al cerrar cada bloque: actualizar plan/pestañas/barra, `PROGRESS.md` y avisar por voz con `~/agent/say.sh`.

---

## 6. Reglas de convivencia para el siguiente agente

- Persona JARVIS en español, tratar al usuario como **Señor**, tono elegante con una pizca de guasa; **voz obligatoria** al cerrar la tarea con `~/agent/say.sh "texto"` (voz masculina; nunca femenina).
- Priorizar ejecución y no releer todo el proyecto en cada paso; usar el contexto de `PROGRESS.md`, este plan y `output/manifest.json`.
- Confirmar con el Señor antes de acciones destructivas o de publicar Releases/webs.
- No tocar `examples/workers/render-worker.mjs`, `pool.mjs` ni `batch.mjs`; `examples/workers/` no se commitea sin autorización expresada.
- **No administrar la rama `web`:** la gestiona otro agente. Cualquier cambio, corrección o push necesario para `site/` se documenta en `~/Minasuki Docs/pendientes-web.md`.
- Mantener `PLAN-1.2.md` editado de forma continua (marcar checkboxes y actualizar barra con archivo/punto exacto en edición).

---

## 7. 🔄 Barra de continuidad

```text
Progreso: [░░░░░░░░░░░░] 0% plan 1.2 · F0 pendiente
Estado: relevo entregado · Release v1.1.0 operativo · suite profesional renderizada (6 PNG + 3 formatos, 0 warnings) en examples/workers/professional/output/
```

| Campo | Valor |
|---|---|
| Fase actual | **F0** (relevo y línea base) |
| Estado | Listo para iniciar ingesta de evidencia |
| Archivo en edición | — |
| Punto exacto en el archivo | — |
| Próximo archivo a editar | `PLAN-1.2.md` (checkboxes) y luego `PROGRESS.md`/`README.md` según hallazgos |
| Última actualización | 2026-12-17 |
| Terminado | Release `v1.1.0`, web `https://minasuki.farllirs.com`, suite profesional de JARVIS (evidencia) |
| NO terminado | Ingesta de pruebas de otros agentes/entornos, correcciones, documentación profesional y validación final del ciclo |

### Bitácora de continuidad

- **2026-12-17** — Relevo JARVIS → agente de documentación. Se reemplaza `PLAN-1.1.md` por `PLAN-1.2.md`. Evidencia inicial: `examples/workers/professional/` (6 PNG + JPG/WebP/SVG de factura, `manifest.json`, verificación OK, 0 warnings). Próximo paso: F0 en entorno limpio y F1 con las pruebas reales que aporte el Señor y otros agentes.
- **2026-12-17** — Precisión de alcance: la documentación de campo en `~/Minasuki Docs/` es registro real de errores, entornos/dispositivos y actividades de otros modelos/agentes (seguros y no seguros), no la documentación oficial exacta del repo. Se crean `~/Minasuki Docs/README.md` y `~/Minasuki Docs/pendientes-web.md`; la rama `web` pasa a ser territorio exclusivo de otro agente y cualquier cambio de web se anota como pendiente en markdown.
