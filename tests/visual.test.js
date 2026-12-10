import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import { render } from '../src/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixturesDir = path.join(here, 'fixtures');
const goldenDir = path.join(here, 'golden');
const update = process.env.UPDATE_GOLDEN === '1';
const WIDTH = Number(process.env.WIDTH || 720);

async function main() {
  await mkdir(goldenDir, { recursive: true });
  const files = (await readdir(fixturesDir)).filter(f => f.endsWith('.html')).sort();
  let failed = 0;
  let updated = 0;
  for (const file of files) {
    const html = await readFile(path.join(fixturesDir, file), 'utf8');
    const warnings = [];
    let png;
    try {
      png = await render(html, { width: WIDTH, height: 'auto', warnings: w => warnings.push(w) });
    } catch (e) {
      failed++;
      console.error(`✖ ${file}: ${e.message}`);
      continue;
    }
    if (warnings.length) console.log(`  avisos ${file}: ${warnings.map(w => w.code).join(', ')}`);
    const goldenPath = path.join(goldenDir, file.replace(/\.html$/, '.png'));
    if (update || !existsSync(goldenPath)) {
      await writeFile(goldenPath, png);
      updated++;
      console.log(`✔ golden ${file} (${png.length} bytes)`);
      continue;
    }
    const expected = PNG.sync.read(await readFile(goldenPath));
    const actual = PNG.sync.read(png);
    if (expected.width !== actual.width || expected.height !== actual.height) {
      failed++;
      console.error(`✖ ${file}: tamaño ${actual.width}x${actual.height} != ${expected.width}x${expected.height}`);
      continue;
    }
    const diff = new PNG({ width: actual.width, height: actual.height });
    const bad = pixelmatch(expected.data, actual.data, diff.data, actual.width, actual.height, { threshold: 0.1 });
    const ratio = bad / (actual.width * actual.height);
    if (ratio > 0.01) {
      failed++;
      await writeFile(path.join(goldenDir, file.replace(/\.html$/, '.diff.png')), PNG.sync.write(diff));
      console.error(`✖ ${file}: ${(ratio * 100).toFixed(2)}% píxeles distintos (${bad})`);
    } else {
      console.log(`✔ ${file}: ${(ratio * 100).toFixed(3)}% diff`);
    }
  }
  console.log(`\n${files.length} fixtures · ${updated} golden actualizados · ${failed} fallos`);
  if (failed) process.exit(1);
}

main().catch(e => { console.error(e); process.exit(1); });
