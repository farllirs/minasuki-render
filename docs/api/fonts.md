# Fuentes

Las familias incluidas se cargan bajo demanda. El catálogo de familias, variantes y licencias está en [`fonts/manifest.json`](../../fonts/manifest.json); las licencias individuales se guardan en [`fonts/licenses/`](../../fonts/licenses/).

```js
const png = await render(html, {
  fonts: [{ name: 'BebasNeue', path: './fonts/BebasNeue-Regular.ttf', weight: 400, required: true }],
});
```

`required: true` convierte un fallo de carga en un error de renderizado. Se admiten fuentes locales TTF y WOFF2; WOFF y TTC no se cargan directamente. WOFF2 se descomprime antes de registrarse.

Las fuentes remotas requieren `allowNetwork: true` o una `gateway`. Mantén la red desactivada si el documento no necesita descargar recursos. Los eventos `font-loaded`, `font-fallback`, `font-parse` y `font-woff2` permiten revisar el resultado.
