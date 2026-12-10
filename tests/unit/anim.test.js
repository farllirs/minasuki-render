import test from 'node:test';
import assert from 'node:assert/strict';
import { easingFunction, cubicBezier } from '../../src/anim/timing.js';
import { interpolateValue } from '../../src/anim/keyframes.js';
import { renderFrames } from '../../src/index.js';
import { readFile } from 'node:fs/promises';

const near = (a, b, tol = 0.002) => Math.abs(a - b) <= tol;

test('curvas de easing', () => {
  assert.ok(near(easingFunction('linear')(0.25), 0.25));
  assert.ok(near(easingFunction('ease')(0.5), 0.8024));
  assert.ok(near(easingFunction('ease-in')(0.5), 0.3154));
  assert.ok(near(easingFunction('ease-out')(0.5), 0.6846));
  assert.ok(near(easingFunction('ease-in-out')(0.5), 0.5));
  assert.ok(near(cubicBezier(0.42, 0, 0.58, 1)(0.5), 0.5));
  assert.equal(easingFunction('linear')(0), 0);
  assert.equal(easingFunction('linear')(1), 1);
});

test('interpolación de transform, color y opacity', () => {
  assert.equal(interpolateValue('transform', 'translateX(0px)', 'translateX(100px)', 0.5), 'translateX(50px)');
  assert.equal(interpolateValue('color', 'rgba(0,0,0,1)', 'rgba(255,255,255,1)', 0.5), 'rgba(128,128,128,1)');
  assert.equal(interpolateValue('opacity', '0', '1', 0.25), '0.25');
});

test('renderFrames produce frames y retardos coherentes', async () => {
  const html = await readFile(new URL('../fixtures/10-anim.html', import.meta.url), 'utf8');
  const res = await renderFrames(html, { width: 300, height: 200, animate: { fps: 10, duration: 0.4 }, warnings: () => {} });
  assert.equal(res.fps, 10);
  assert.ok(near(res.durationMs, 400, 50));
  assert.ok(res.frames.length >= 4 && res.frames.length <= 6, `frames=${res.frames.length}`);
  for (const f of res.frames) {
    assert.equal(f.width, 300);
    assert.equal(f.height, 200);
    assert.equal(f.data.length, 300 * 200 * 4);
  }
  const key = f => {
    let sum = 0;
    for (let i = 0; i < f.data.length; i += 4) sum += f.data[i] + f.data[i + 1] + f.data[i + 2];
    return sum;
  };
  assert.notEqual(key(res.frames[0]), key(res.frames[res.frames.length - 1]), 'los frames cambian');
});
