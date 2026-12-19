# Minasuki Render — sitio (beta)

Sitio estático de presentación/documentación del paquete `minasuki-render`.
Stack: **HTML + CSS + JS puro** (sin framework, sin build).

## Estructura

- `/` — presentación del motor.
- `/docs/` — documentación (`#inicio`, `#alcance`, `#modelo`, `#errores`).
- `/api/` — referencia pública (`#resumen`, `#funciones`, `#compatibilidad`).
- `/renders/` — galería y descarga de renders PNG generados localmente.
- `/changelog/` — versiones (`#actual`, `#archivo`).
- `/license/` — licencia MIT.
- `styles.css` — identidad japonesa minimalista con composiciones propias para escritorio y móvil.
- `app.js` — navegación responsive, secciones por `#hash`, copiar comandos y sincronización periódica de GitHub Releases para actualizar versión, instalación y changelog.
- `assets/` — marcas e imágenes.

## Local

```bash
python3 -m http.server 4173
# abrir http://127.0.0.1:4173/
```

## Notas

- Fase **beta** / rediseño en curso. Escritorio usa barra superior; móvil usa un menú compacto desplegable.
- Identidad: motor de renderizado HTML/CSS → imagen (producto general).
- Despliegue: Vercel (ver `vercel.json`), dominio del proyecto.

## Renders

`site/assets/renders/` contiene imágenes generadas con el propio motor (`src/`) para uso de la web (no capturas externas).
