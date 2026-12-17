// Renderiza la suite profesional usando el paquete descargado del GitHub Release.
// Uso: npm install && npm run render
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { render } from 'minasuki-render';

const root = new URL('.', import.meta.url);
const outDir = new URL('output/', root);
const formatsDir = new URL('output/formatos/', root);
await mkdir(outDir, { recursive: true });
await mkdir(formatsDir, { recursive: true });

let version = '1.1.0';
try {
  const pkg = JSON.parse(await readFile(new URL('node_modules/minasuki-render/package.json', root), 'utf8'));
  version = pkg.version;
} catch { /* el manifest conserva la versión del Release */ }

const templates = [
  {
    id: '01-factura',
    title: 'Factura comercial',
    category: 'Documento administrativo',
    width: 900,
    height: 1160,
    detail: 'Tabla de conceptos, datos fiscales, totales y estado de pago.',
  },
  {
    id: '02-certificado',
    title: 'Certificado de finalización',
    category: 'Educación y reconocimientos',
    width: 1200,
    height: 850,
    detail: 'Composición editorial con serif, sello, firmas y marco decorativo.',
  },
  {
    id: '03-reporte-ejecutivo',
    title: 'Reporte ejecutivo',
    category: 'Business intelligence',
    width: 1200,
    height: 900,
    detail: 'KPIs, gráfico de barras, canales y conclusión en una sola vista.',
  },
  {
    id: '04-tarjeta-presentacion',
    title: 'Tarjeta de presentación',
    category: 'Marca personal',
    width: 1050,
    height: 600,
    detail: 'Mockup de dos caras con rotación, sombras y jerarquía tipográfica.',
  },
  {
    id: '05-poster-evento',
    title: 'Póster de evento',
    category: 'Marketing y cultura',
    width: 900,
    height: 1200,
    detail: 'Tipografía editorial, formas geométricas y programa en formato vertical.',
  },
  {
    id: '06-ficha-producto',
    title: 'Ficha de producto',
    category: 'E-commerce y catálogo',
    width: 1100,
    height: 800,
    detail: 'Empaque ilustrado con CSS, notas de cata, especificaciones y precio.',
  },
];

const manifest = {
  package: `minasuki-render@${version}`,
  source: 'GitHub Release v1.1.0',
  generatedAt: new Date().toISOString(),
  items: [],
  formats: [],
};

console.log(`\nMinasuki Render ${version} · suite profesional\n`);
for (const item of templates) {
  const html = await readFile(new URL(`templates/${item.id}.html`, root), 'utf8');
  const warnings = [];
  const started = performance.now();
  const png = await render(html, {
    width: item.width,
    height: item.height,
    format: 'png',
    warnings: (warning) => warnings.push(String(warning)),
  });
  const ms = Math.round(performance.now() - started);
  await writeFile(new URL(`output/${item.id}.png`, root), png);
  manifest.items.push({
    ...item,
    file: `output/${item.id}.png`,
    bytes: png.length,
    ms,
    warnings,
  });
  console.log(
    `${item.id}.png`.padEnd(30),
    `${item.width}×${item.height}`.padEnd(11),
    `${String(png.length).padStart(7)} B`,
    `${String(ms).padStart(5)} ms`,
    warnings.length ? `⚠ ${warnings.join(' | ')}` : 'sin warnings'
  );
}

// Mismo documento en otros formatos: demuestra la matriz de salida del motor.
const invoiceHtml = await readFile(new URL('templates/01-factura.html', root), 'utf8');
const samples = [
  { ext: 'jpg', format: 'jpeg', quality: 92 },
  { ext: 'webp', format: 'webp', quality: 90 },
  { ext: 'svg', format: 'svg' },
];
for (const sample of samples) {
  const warnings = [];
  const started = performance.now();
  const output = await render(invoiceHtml, {
    width: 900,
    height: 1160,
    format: sample.format,
    quality: sample.quality,
    warnings: (warning) => warnings.push(String(warning)),
  });
  const bytes = Buffer.isBuffer(output) ? output.length : Buffer.byteLength(output);
  await writeFile(new URL(`output/formatos/01-factura.${sample.ext}`, root), output);
  manifest.formats.push({
    file: `output/formatos/01-factura.${sample.ext}`,
    format: sample.format,
    bytes,
    ms: Math.round(performance.now() - started),
    warnings,
  });
  console.log(
    `01-factura.${sample.ext}`.padEnd(30),
    `${String(bytes).padStart(7)} B`,
    `${String(Math.round(performance.now() - started)).padStart(5)} ms`,
    warnings.length ? `⚠ ${warnings.join(' | ')}` : 'sin warnings'
  );
}

await writeFile(new URL('output/manifest.json', root), JSON.stringify(manifest, null, 2) + '\n');
console.log('\nManifest: output/manifest.json');
