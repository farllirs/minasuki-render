// Uso: node examples/cjs.cjs  (prueba del envoltorio CommonJS)
const { writeFile } = require('node:fs/promises');
const { render, createRenderer } = require('../cjs/index.cjs');

(async () => {
  const png = await render('<h1 style="font-family:Inter">CJS funciona</h1>', { width: 480, height: 'auto' });
  const r = createRenderer({ width: 480 });
  const svg = await r.render('<p style="font-family:Inter">Hola</p>', { format: 'svg' });
  await writeFile(__dirname + '/out/cjs.png', png);
  console.log('examples/out/cjs.png', png.length, 'bytes · svg', svg.length, 'chars');
})();
