# Minasuki Render 1.1.1

Versión de mantenimiento con correcciones de renderizado, animación y coherencia entre módulos.

## Cambios

- **Layout:** `inline-block` envuelve al alcanzar el ancho disponible y toma en cuenta márgenes horizontales y verticales. Se conservan márgenes exteriores del primer y último hijo; el alto automático vacío tiene un mínimo válido.
- **Pseudo-elementos y variables:** `::before`/`::after` con `content: ""` se crean para decoraciones. La opción `vars` inyecta propiedades personalizadas CSS (`--nombre`) además de permitir sustituciones de plantilla existentes.
- **Fondo:** el color sólido de `body` se extiende al lienzo cuando `html` no define otro fondo; los frames animados mantienen ese color.
- **Animación:** el intervalo GIF se entrega en milisegundos al codificador; las abreviaturas de fondo en `@keyframes` se expanden antes de interpolar. La animación de `left` se verificó en el entorno local.
- **API y CLI:** CommonJS incluye `renderDocument`, `FontManager`, `createRenderPool` y `defaultPoolSize`; el registro de fuentes espera la carga del motor y propaga el fallo. Los tipos ESM y CJS se resuelven por condición. `-h` sin argumento abre ayuda; con argumento sigue configurando `height`.
- **Mensajes:** la advertencia sobre glifos faltantes aclara que pueden aparecer como tofu o quedar en blanco.

## Pruebas y entornos

- **Termux / Android arm64:** Node.js 26.13.1. `npm test`: 78/78; `npm run test:visual`: 12/12, 0.000 % de diferencia. También se verificaron importación ESM, exports CJS y ayuda CLI. En esta instalación Node debe iniciarse con `LD_LIBRARY_PATH` heredado removido porque ese valor apunta a una biblioteca C++ incompatible.
- **Linux x86_64, Ubuntu 24.04.5:** Node.js 22.23.5, 1 vCPU y aproximadamente 4 GB RAM. La ejecución del motor sobre el paquete completo logró el primer PNG de 600×119 en 302 ms, CLI y CJS correctos, servidor con respuestas esperadas, y 5 000 nodos en aproximadamente 4.1 s. Se observaron fallos reproducibles de fondo, pseudo-elementos vacíos, `inline-block`, variables CSS y demora GIF; quedaron corregidos y cubiertos por regresiones locales.

Los resultados dependen del equipo y no representan una promesa de rendimiento. En Linux no se verificaron Termux/ARM, Windows/macOS ni la pasarela externa. La pasarela y sus rutas HTTP no recibieron cambios en esta versión.

## Compatibilidad y distribución

- Paquete principal: Node.js 18 o superior. La pasarela independiente conserva su requisito de Node.js 20 o superior.
- Se mantienen formatos, rutas y opciones existentes: renderizado PNG/JPEG/WebP/SVG/GIF/APNG/raw; CLI; API HTTP (`/render`, `/health`, `/formats`, `/search`); token, límites y configuración de red.
- Esta versión no cambia el contrato de la pasarela ni requiere cambios de API en el sitio.
- El archivo de fuentes limpio excluye `node_modules/` y `tests/`, y conserva `examples/` y sus renders de muestra. El repositorio de desarrollo conserva las pruebas unitarias y visuales.

## Límites conocidos

No se añaden glifos CJK ni emoji a color. Las transformaciones 3D, `backdrop-filter` y ciertos casos avanzados de `sticky` siguen fuera de cobertura; se describen en el README.

## Reversión

La release `v1.1.0` y sus artefactos permanecen disponibles. Para volver a ese paquete: `curl -fL -o minasuki-render-1.1.0.tgz https://github.com/farllirs/minasuki-render/releases/download/v1.1.0/minasuki-render-1.1.0.tgz && npm install ./minasuki-render-1.1.0.tgz`. Conserva el artefacto descargado si necesitas una reversión sin conexión.
