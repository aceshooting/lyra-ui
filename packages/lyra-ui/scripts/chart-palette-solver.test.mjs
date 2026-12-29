import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkAdjacentLightChartSeries } from './chart-palette-contract.mjs';
import { CVD_MIN_DISTANCE, NON_TEXT_CONTRAST, worstSeparation } from './chart-palette-solver.mjs';
import { contrastRatio as contrast } from './palette-canonical.mjs';
import { contrastSurfaces, readStyleModel } from './style-axes-model.mjs';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const model = readStyleModel(packageDir);
const surfaces = contrastSurfaces(model);
const accents = readFileSync(new URL('../src/accents.css', import.meta.url), 'utf8');
const toHex = rgb => '#' + rgb.match(/\d+/g).map(value => Number(value).toString(16).padStart(2, '0')).join('');

const rules = [...accents.matchAll(/\[data-lr-accent='(\w+)'\](:not\([^{]*\))? \{([^}]*)\}/g)];
const bodies = charts => new Map(rules.filter(rule => Boolean(rule[2]) === charts).map(rule => [rule[1], rule[3]]));

test('every named accent except the default ships a qualified chart ramp seeded by its loud brand fill', () => {
  const brands = bodies(false);
  const charts = bodies(true);
  assert.ok(brands.size >= 9);
  assert.deepEqual([...charts.keys()], [...brands.keys()].filter(id => id !== model.defaults.accent));
  for (const [id, body] of charts) {
    for (const [key, mode] of [['l', 'light'], ['d', 'dark']]) {
      const brand = toHex(brands.get(id).match(new RegExp(`--_lr-a${key}-color-brand-fill-loud: (rgb\\([^)]*\\))`))[1]);
      assert.equal(body.match(new RegExp(`--_lr-l${key}-color-chart-1: ([^;]+);`))?.[1], `var(--_lr-a${key}-color-brand-fill-loud)`, `${id} ${mode}: series 1 is the brand fill`);
      const ramp = [brand, ...[2, 3, 4, 5, 6, 7, 8].map(index => body.match(new RegExp(`--_lr-l${key}-color-chart-${index}: (#[0-9a-f]{6});`))?.[1])];
      assert.ok(ramp.every(Boolean), `${id} ${mode}: eight series`);
      assert.equal(new Set(ramp).size, 8, `${id} ${mode}: distinct`);
      for (const surface of surfaces[mode]) for (const hex of ramp) assert.ok(contrast(hex, surface) >= NON_TEXT_CONTRAST, `${id} ${mode}: ${hex} on ${surface}`);
      assert.ok(worstSeparation(ramp) >= CVD_MIN_DISTANCE, `${id} ${mode}: colour-vision separation`);
      if (mode === 'light') assert.deepEqual(checkAdjacentLightChartSeries(ramp), [], `${id}: adjacent tones`);
    }
  }
});

test('the default accent, written by the style runtime without a choice, leaves the chart series alone', () => {
  const theme = readFileSync(new URL('../src/theme.css', import.meta.url), 'utf8');
  for (const selector of [':root:not([data-lr-accent])', `[data-lr-accent='${model.defaults.accent}']`]) {
    const body = theme.split(`\n  ${selector} {`)[1]?.split('}')[0];
    assert.match(body, /color-brand-fill-loud/, selector);
    assert.doesNotMatch(body, /color-chart/, selector);
  }
  assert.doesNotMatch(readFileSync(new URL('../src/theme-core.css', import.meta.url), 'utf8'), /data-lr-accent='/);
});
