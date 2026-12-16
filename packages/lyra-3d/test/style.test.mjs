import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { parseCssColor, resolveLyra3dStyle, snapshotLyra3dStyle } from '../dist/core/style.js';

test('style resolution preserves ltr/rtl direction and defaults invalid values to ltr', () => {
  assert.equal(resolveLyra3dStyle().direction, 'ltr');
  assert.equal(resolveLyra3dStyle({ direction: 'rtl' }).direction, 'rtl');
  assert.equal(resolveLyra3dStyle({ direction: 'ltr' }).direction, 'ltr');
  assert.equal(resolveLyra3dStyle({ direction: 'auto' }).direction, 'ltr');
});

test('parses signed, fractional, exponential and percentage color channels', () => {
  for (const input of [
    'rgb(+255. -0 .5e2 / +.25)',
    'rgba(2.55e2, -0, 5e1, 25%)',
    'color(  srgb 1. -0 .5e0 / 2.5e1%)',
    'COLOR(\tsRGB\n1 -0 50% / .25)',
  ]) {
    const parsed = parseCssColor(input);
    assert.ok(parsed, input);
    assert.equal(parsed.r, 1, input);
    assert.equal(parsed.g, 0, input);
    assert.equal(parsed.b, input.startsWith('rgb') ? 50 / 255 : 0.5, input);
    assert.equal(parsed.a, 0.25, input);
  }
  assert.deepEqual(parseCssColor('color(srgb none none none / none)'), { r: 0, g: 0, b: 0, a: 0 });
  for (const input of [
    'rgb(1e 0 0)', 'rgb(1e+ 0 0)', 'rgb(. 0 0)', 'rgb(+ 0 0)', 'rgb(1.2.3 0 0)',
    'rgb(1e999 0 0)', 'rgb(0x10 0 0)', 'color(srgb1 0 0)', 'color(srgb 1 0 0',
  ]) {
    assert.equal(parseCssColor(input), null, input);
  }
});

const parserProbeScript = `
  import assert from 'node:assert/strict';
  const { parseCssColor } = await import(process.argv[1]);
  const input = process.argv[2] === 'numeric channels'
    ? 'rgb(' + '0'.repeat(200_000) + '! 0 0)'
    : 'color(srgb ' + ' '.repeat(200_000) + '!';
  assert.equal(parseCssColor(input), null);
`;

for (const name of ['numeric channels', 'sRGB whitespace']) {
  test(`rejects long malformed ${name} without blocking`, () => {
    // Isolate the parser so a regression cannot block the entire test runner.
    execFileSync(process.execPath, [
      '--input-type=module', '-e', parserProbeScript,
      new URL('../dist/core/style.js', import.meta.url).href, name,
    ], { timeout: 5000 });
  });
}

test('palette resolution reads only own data elements and never runs species, getters or inherited slots', () => {
  let ran = 0;
  class Hostile extends Array { static get [Symbol.species]() { ran++; return Array; } }
  const palette = Hostile.from(['#ff0000', '#00ff00']);
  Object.defineProperty(palette, 2, { enumerable: true, get() { ran++; return '#0000ff'; } });
  palette.length = 5;
  Array.prototype[3] = '#ffffff';
  try {
    const resolved = resolveLyra3dStyle({ palette });
    assert.equal(ran, 0);
    assert.deepEqual(resolved.palette.map(({ r, g, b }) => [r, g, b]), [[1, 0, 0], [0, 1, 0]]);
    assert.ok(Object.isFrozen(resolved.palette));
  } finally { delete Array.prototype[3]; }
  const many = Array.from({ length: 1000 }, () => '#123456');
  assert.equal(resolveLyra3dStyle({ palette: many }).palette.length, 256);
  assert.equal(resolveLyra3dStyle({}).palette, resolveLyra3dStyle({ palette: [] }).palette, 'the default palette is shared and frozen');
  assert.ok(Object.isFrozen(resolveLyra3dStyle({}).palette[0]));
});

test('an overlong font family falls back to the default', () => {
  assert.equal(resolveLyra3dStyle({ fontFamily: 'a'.repeat(1025) }).fontFamily, 'system-ui, sans-serif');
  assert.equal(resolveLyra3dStyle({ fontFamily: `  ${'b'.repeat(1000)} ` }).fontFamily, 'b'.repeat(1000));
});

test('a style snapshot keeps no caller object by reference and resolves like its source', () => {
  const nested = { toString: () => '#ff0000' }, font = ['a'];
  const source = { accent: nested, fontFamily: font, focus: () => '#fff', lineWidth: 3, palette: ['#00ff00', nested, '#0000ff'] };
  const copy = snapshotLyra3dStyle(source);
  assert.deepEqual({ ...copy }, { lineWidth: 3, palette: ['#00ff00', undefined, '#0000ff'] });
  assert.ok(Object.isFrozen(copy) && Object.isFrozen(copy.palette));
  assert.deepEqual(resolveLyra3dStyle(copy), resolveLyra3dStyle(source));
});
