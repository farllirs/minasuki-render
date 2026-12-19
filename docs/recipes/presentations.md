# Receta: diapositiva de presentación

Define el viewport con la proporción de la presentación y usa `renderFrames` o `renderAnimation` cuando necesites movimiento.

```js
const slide = await render(html, { width: 1920, height: 1080, format: 'png', scale: 1 });
```

Para una secuencia, mantén las dimensiones y fuentes constantes entre slides. Si la salida es animada, limita frames y duración con `maxFrames`, `duration` y `timeoutMs`.
