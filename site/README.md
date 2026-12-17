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

- **Proyecto Vercel:** `minasuki-render-web` (`nixs-projects-b00f1865`).
- **URL de producción actual:** `https://minasuki-render-web.vercel.app` y dominio propio **`https://minasuki.farllirs.com`** (activo, TLS Let's Encrypt, verificado).

### Opción A — desde la CLI (despliegue actual)

```bash
cd site
vercel --prod
```

El proyecto ya está linkeado en `site/.vercel` (ignorado por git) y el despliegue se hace desde `site/`. La primera vez `vercel link --yes --project minasuki-render-web` crea el enlace.

> Nota: el intento de `vercel git connect` en Termux falló porque la cuenta de Vercel aún no tiene una *Login Connection* de GitHub; el despliegue por CLI funciona sin ese vínculo. Si más adelante se conecta GitHub en Vercel, configurar **Root Directory = `site`**, producción en rama `web`.

### Opción B — desde GitHub (recomendado para automatizar cuando se conecte)

1. En Vercel: **Add New → Project → Import Git Repository** `farllirs/minasuki-render`.
2. Rama de producción: **`web`**.
3. **Root Directory:** `site`.
4. Framework Preset: **Other** (sin build command; Output Directory vacío o `.`).
5. Deploy.

Cada push a `web` que toque `site/` vuelve a desplegar la página; los cambios en `main` no afectan la web (y viceversa). Los cambios de `main` pueden integrarse a `web` cuando se quiera actualizar el contenido.

## Vincular dominio con Cloudflare

Dominio y subdominio acordados: **`minasuki.farllirs.com`** (zona `farllirs.com` en Cloudflare).

1. En Vercel, dentro del proyecto `minasuki-render-web`: **Settings → Domains → Add**, escriba `minasuki.farllirs.com`.
2. Vercel mostrará el destino DNS. Normalmente es un `CNAME`:
   - **Tipo:** `CNAME`
   - **Nombre:** `minasuki`
   - **Destino:** `cname.vercel-dns.com`
   - **Proxy de Cloudflare:** **DNS only** (nube gris) para la configuración más simple; o **Proxied** (nube naranja) con SSL/TLS **Full (strict)** si desea que Cloudflare quede al frente.
3. Cree o actualice el registro en Cloudflare → `farllirs.com` → **DNS → Records**.
4. Espere la verificación de Vercel y compruebe:
   ```bash
   curl -I https://minasuki.farllirs.com/
   ```

### Metadatos actualizados

`site/index.html` ya incluye las URLs absolutas para `https://minasuki.farllirs.com/` (`canonical`, `og:url`, `og:image`, `twitter:image`).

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

## Estado del despliegue (2026-12-17)

- **Rama:** `web` · **Directorio:** `site/` · **Proyecto Vercel:** `minasuki-render-web` (`nixs-projects-b00f1865`).
- **URL Vercel:** `https://minasuki-render-web.vercel.app` (HTTP 200).
- **Dominio:** `https://minasuki.farllirs.com` — CNAME `minasuki → cname.vercel-dns.com` (DNS only) y TXT `_vercel.farllirs.com` de verificación en Cloudflare; verificado en Vercel, TLS Let's Encrypt válido.
- **Comprobado en vivo:** home 200 con `canonical`, `og:url`, `og:image`, `twitter:image` absolutos; CSS, JS, imágenes, fuente, marcador y `robots.txt` 200; cabeceras de seguridad y caché inmutable de `/assets/*`.
