import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLength, parseLength, parseColor, expandFour, splitTopLevel } from '../../src/css/values.js';

test('calc resuelve porcentaje y píxeles', () => {
  assert.equal(resolveLength('calc(100% - 20px)', {}, 400), 380);
  assert.equal(resolveLength('calc(50% + 2em)', { fontSize: 10 }, 200), 120);
});

test('min/max/clamp', () => {
  assert.equal(resolveLength('clamp(10px, 5vw, 40px)', { vw: 800 }), 40);
  assert.equal(resolveLength('clamp(10px, 2vw, 40px)', { vw: 800 }), 16);
  assert.equal(resolveLength('min(30px, 2em)', { fontSize: 20 }), 30);
  assert.equal(resolveLength('max(10px, 3em)', { fontSize: 8 }), 24);
});

test('unidades relativas', () => {
  assert.equal(resolveLength('2em', { fontSize: 18 }), 36);
  assert.equal(resolveLength('1.5rem', { rootFontSize: 20 }), 30);
  assert.equal(resolveLength('50vh', { vh: 300 }), 150);
  assert.equal(resolveLength('10%', {}, 250), 25);
});

test('cero sin unidad y auto', () => {
  const z = parseLength('0');
  assert.equal(z.px, 0);
  assert.deepEqual(parseLength('auto'), { auto: true });
  assert.equal(resolveLength('auto'), 'auto');
});

test('colores', () => {
  assert.equal(parseColor('#abc'), 'rgba(170,187,204,1)');
  assert.equal(parseColor('#ff000080'), 'rgba(255,0,0,0.502)');
  assert.equal(parseColor('transparent'), 'rgba(0,0,0,0)');
  assert.equal(parseColor('hsl(0, 100%, 50%)'), 'rgba(255,0,0,1)');
  assert.equal(parseColor('currentcolor', 'rgba(1,2,3,1)'), 'rgba(1,2,3,1)');
});

test('shorthands de cuatro lados y splitTopLevel', () => {
  assert.deepEqual(expandFour('1px'), ['1px', '1px', '1px', '1px']);
  assert.deepEqual(expandFour('1px 2px'), ['1px', '2px', '1px', '2px']);
  assert.deepEqual(expandFour('1px 2px 3px'), ['1px', '2px', '3px', '2px']);
  assert.deepEqual(expandFour('1px 2px 3px 4px'), ['1px', '2px', '3px', '4px']);
  assert.deepEqual(splitTopLevel('rgb(1, 2, 3), url("a,b")'), ['rgb(1, 2, 3)', 'url("a,b")']);
});
