# Minasuki Render — Página de presentación

Página estática de presentación del proyecto. Vive en la rama **`web`** dentro de `site/`, separada de `main`, para que el cliente y la pasarela sigan siendo un paquete limpio y profesional.

- **Sin dependencias npm ni build:** HTML, CSS y JS estáticos.
- **Fuentes locales:** Inter y JetBrains Mono (licencia OFL incluida en `assets/fonts/LICENSE-OFL.txt`).
- **Assets reales:** salidas renderizadas por el propio motor (`welcome`, `levelup`, `perfil`).
- **Accesible y responsive:** navegación con teclado, foco visible, `prefers-reduced-motion`.

## Estructura

```text
site/
  index.html      # landing completa (hero, motor, código, salidas, benchmark, pasarela)
  styles.css      # diseño responsive y fuentes locales
  app.js          # copiar código, pestañas, menú móvil y animaciones de scroll
  vercel.json     # cabeceras de caché/seguridad para Vercel
  robots.txt
  assets/         # imágenes, logo y fuentes
```

## Vista local

```bash
cd site
python3 -m http.server 4173
# abrir http://127.0.0.1:4173
```

No requiere Node para servirse, pero el proyecto completo (pruebas del motor) sigue necesitando Node ≥18.

## Publicar en Vercel

La página se publica con **Root Directory = `site`** y rama **`web`**, sin tocar `main`.

### Opción A — desde la CLI (requiere sesión de Vercel)

```bash
cd site
vercel --prod
```

Si es el primer despliegue, cree/linkee el proyecto (`vercel link`) y elija `site` como directorio raíz.

### Opción B — desde GitHub (recomendado para cambios continuos)

1. En Vercel: **Add New → Project → Import Git Repository** `farllirs/minasuki-render`.
2. Rama de producción: **`web`**.
3. **Root Directory:** `site`.
4. Framework Preset: **Other** (sin build command; Output Directory vacío o `.`).
5. Deploy.

Cada push a `web` que toque `site/` vuelve a desplegar la página; los cambios en `main` no afectan la web (y viceversa). Los cambios de `main` pueden integrarse a `web` cuando se quiera actualizar el contenido.

## Vincular dominio con Cloudflare

Supongamos que el subdominio elegido es `render.tu-dominio.com` (o el que se acuerde con el Señor). El dominio debe estar en Cloudflare.

1. En Vercel, dentro del proyecto de la web: **Settings → Domains → Add**, escriba el subdominio elegido.
2. Vercel mostrará el destino DNS. Normalmente es un `CNAME`:
   - **Tipo:** `CNAME`
   - **Nombre:** `render` (o el subdominio acordado)
   - **Destino:** `cname.vercel-dns.com`
   - **Proxy de Cloudflare:** **DNS only** (nube gris) para la configuración más simple; o **Proxied** (nube naranja) con SSL/TLS **Full (strict)** si desea que Cloudflare quede al frente.
3. Cree o actualice el registro en Cloudflare → dominio → **DNS → Records**.
4. Espere la verificación de Vercel y compruebe:
   ```bash
   curl -I https://render.tu-dominio.com/
   ```

### Actualizar metadatos al fijar dominio

En `site/index.html`, sustituir las rutas relativas de Open Graph/Twitter por URLs absolutas cuando exista dominio final:

```html
<meta property="og:url" content="https://render.tu-dominio.com/">
<meta property="og:image" content="https://render.tu-dominio.com/assets/hero.png">
<meta name="twitter:image" content="https://render.tu-dominio.com/assets/hero.png">
```

## Pasarela / API (opcional)

La pasarela (`gateway/`) se despliega como **otro proyecto** de Vercel con Root Directory = `gateway` (rama `main` o `web`), o en Cloudflare Workers con `wrangler deploy`. Luego el cliente se configura con:

```bash
MINASUKI_GATEWAY_URL=https://api.tu-dominio.com
MINASUKI_GATEWAY_TOKEN=secreto-opcional
```

La guía completa de endpoints, token y SSRF está en [`../gateway/README.md`](../gateway/README.md).

## Notas de seguridad

- Este directorio no guarda tokens ni credenciales.
- No confirmar `.env`, `.env.local`, `.dev.vars`, `.vercel/` ni `.wrangler/` (ya están ignorados en la raíz).
- El formulario de búsqueda no existe en esta página: es una presentación estática; la búsqueda real se consume desde `minasuki-render` o directamente contra la API.
