// Verifica los archivos generados: existencia, firma PNG, dimensiones y warnings.
// Uso: npm run verify
import { readFile } from 'node:fs/promises';

const root = new URL('.', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('output/manifest.json', root), 'utf8'));
let failures = 0;

function fail(message) {
  failures += 1;
  console.error(`✖ ${message}`);
}

function pngSize(buffer) {
  if (buffer.subarray(1, 4).toString() !== 'PNG') return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

console.log(`\nVerificando ${manifest.items.length} renders y ${manifest.formats.length} formatos\n`);
for (const item of manifest.items) {
  const buffer = await readFile(new URL(item.file, root));
  const size = pngSize(buffer);
  if (!size) fail(`${item.file}: firma PNG inválida`);
  else if (size.width !== item.width || size.height !== item.height) {
    fail(`${item.file}: ${size.width}×${size.height}, esperado ${item.width}×${item.height}`);
  } else if (buffer.length !== item.bytes) {
    fail(`${item.file}: ${buffer.length} bytes, esperado ${item.bytes}`);
  } else if (item.warnings.length) {
    fail(`${item.file}: warnings: ${item.warnings.join(' | ')}`);
  } else {
    console.log(`✔ ${item.file.padEnd(40)} ${size.width}×${size.height} · ${buffer.length} B · ${item.ms} ms`);
  }
}

for (const sample of manifest.formats) {
  const buffer = await readFile(new URL(sample.file, root));
  if (!buffer.length) fail(`${sample.file}: archivo vacío`);
  else if (buffer.length !== sample.bytes) fail(`${sample.file}: ${buffer.length} bytes, esperado ${sample.bytes}`);
  else if (sample.warnings.length) fail(`${sample.file}: warnings: ${sample.warnings.join(' | ')}`);
  else console.log(`✔ ${sample.file.padEnd(40)} ${sample.format.padEnd(4)} · ${buffer.length} B · ${sample.ms} ms`);
}

if (failures) {
  console.error(`\n${failures} fallo(s).`);
  process.exit(1);
}
console.log('\nTodo en orden: renders y formatos verificados.');
