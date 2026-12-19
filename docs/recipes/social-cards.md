# Receta: tarjeta social

Una tarjeta social es una composición fija con título, resumen y marca. Mantén el HTML acotado y define dimensiones explícitas para el formato de destino.

```js
const html = `<main class="card"><p>Producto</p><h1>${title}</h1><span>${summary}</span></main>`;
const png = await render(html, { width: 1200, height: 630, format: 'png' });
```

Usa CSS inline o una hoja incluida en el HTML; los recursos remotos necesitan habilitar red o una pasarela.
