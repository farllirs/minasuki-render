import test from 'node:test';
import assert from 'node:assert/strict';
import { render } from '../../src/index.js';

test('background-clip:text pinta gradientes en los glifos', async () => {
  const svg = await render('<h1 style="font-size:40px;font-family:Inter;font-weight:700;background-image:linear-gradient(90deg,#818cf8,#e879f9,#22d3ee);background-clip:text;-webkit-background-clip:text;color:transparent">pixels in milliseconds</h1>', {
    width: 500, height: 80, format: 'svg', warnings: () => {},
  });
  assert.match(svg, /fill="url\(#lg\d+\)"/);
  assert.match(svg, /<linearGradient/);
});

test('background-clip:text admite color sólido', async () => {
  const svg = await render('<h1 style="background-color:#c4b5fd;background-clip:text;color:transparent">texto visible</h1>', {
    width: 300, height: 60, format: 'svg', warnings: () => {},
  });
  assert.match(svg, /fill="rgba\(196,181,253,1\)"/i);
});

test('backdrop-filter ignorado produce un warning claro', async () => {
  const warnings = [];
  await render('<div style="width:100px;height:60px;backdrop-filter:blur(12px)"></div>', {
    width: 120, height: 80, format: 'svg', warnings: w => warnings.push(w),
  });
  assert.ok(warnings.some(w => w.code === 'css-unsupported' && /backdrop-filter/.test(w.message)));
});

test('glifo ausente informa una advertencia en vez de fallar en silencio', async () => {
  const warnings = [];
  await render('<p style="font-family:Inter">✨</p>', {
    width: 120, height: 60, format: 'svg', warnings: w => warnings.push(w),
  });
  assert.ok(warnings.some(w => w.code === 'font-glyph' && /U\+/.test(w.message)));
});
