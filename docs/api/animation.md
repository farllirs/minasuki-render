# Animación

## CSS y SVG

`renderAnimation()` muestrea animaciones CSS y animaciones SVG/SMIL para producir GIF o APNG. También puede devolver SVG animado a partir de animaciones CSS compatibles.

```js
const gif = await renderAnimation(html, {
  width: 1280,
  height: 720,
  format: 'gif',
  fps: 30,
  duration: 3,
  loop: 0,
});
```

`loop: 0` repite indefinidamente y `loop: -1` reproduce una vez; un entero positivo indica repeticiones. `maxFrames`, `maxPixels`, `timeoutMs` y `signal` permiten limitar o cancelar el trabajo.

## Secuencias RGBA

También se puede codificar una secuencia de frames RGBA ya preparada:

```js
const gif = await renderAnimation(
  [{ data: frameA, delayMs: 90 }, { data: frameB, delayMs: 110 }],
  { width: 320, height: 180, format: 'gif', loop: 0 },
);
```

Cada `data` contiene cuatro bytes por píxel en orden RGBA. Los frames pueden usar `Uint8Array`, `Uint8ClampedArray` o `ArrayBuffer`. `delayMs` fija la duración de un frame; `fps` se usa cuando no se especifica. Las secuencias RGBA admiten GIF y APNG.

## Inspeccionar frames

`renderFrames()` devuelve los datos RGBA, dimensiones, retardos y FPS para codificar o procesar frames por separado. Para una imagen estática en un instante concreto, usa `animate: { time: segundos }` con `render()`.
