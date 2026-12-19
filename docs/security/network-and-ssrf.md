# Seguridad de red y SSRF

Mantén la red desactivada cuando el HTML no necesite recursos remotos. Al activarla, el renderer bloquea direcciones privadas y vuelve a validar redirecciones para reducir riesgos de SSRF.

- Usa `baseDir` para limitar la raíz de recursos locales.
- Usa `allowInternal` solo en entornos controlados.
- Configura `networkTimeoutMs`, límites del servidor y tokens cuando expongas `serve()`.
- No entregues HTML/CSS no confiable sin límites de tamaño, tiempo y memoria.

La ruta de red, validaciones y opciones del servidor se detallan en [guía de red](../api/network.md).
