# Red y recursos

La red está desactivada por defecto. `allowNetwork: true` permite cargar hojas CSS, imágenes y fuentes HTTP(S), con bloqueo de destinos privados. Una pasarela configurada mediante `gateway` puede intermediar los recursos.

```js
const png = await render(html, {
  allowNetwork: true,
  networkTimeoutMs: 8000,
  warnings: warning => console.warn(warning.code, warning.message),
});
```

Para contenido remoto obligatorio, trata warnings como `image`, `net`, `font-src` o `font-fallback` como errores de tu flujo de trabajo. Consulta [seguridad de red](../security/network-and-ssrf.md).
