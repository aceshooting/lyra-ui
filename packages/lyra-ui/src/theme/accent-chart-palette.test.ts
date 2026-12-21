import { expect, fixture, html, waitUntil } from '@open-wc/testing';

import { enterForcedColors, setForcedColors } from '../../test/wtr-media.js';
import type { LyraChart } from '../components/charts/chart/chart.class.js';
import type { LyraLiteChart } from '../components/lr-lite-chart.js';
import { GEMSTONE_KEYS } from './gemstones-data.js';
import { getLyraChartPaletteTokens, LYRA_CHART_PALETTES } from './options/charts.js';
import { applyLyraStyleScope } from './theme.js';

type Mode = 'light' | 'dark';
const MODES: readonly Mode[] = ['light', 'dark'];
const SERIES = [1, 2, 3, 4, 5, 6, 7, 8] as const;
/** The style runtime writes this accent without a choice, so it does not seed the chart series. */
const DEFAULT_ACCENT = 'emerald';
const SEEDING_ACCENTS = GEMSTONE_KEYS.filter(key => key !== DEFAULT_ACCENT);
const links: HTMLLinkElement[] = [];

async function link(path: string): Promise<void> {
  const element = document.createElement('link');
  element.rel = 'stylesheet';
  element.href = new URL(`../${path}`, import.meta.url).href;
  await new Promise<void>((resolve, reject) => {
    element.addEventListener('load', () => resolve(), { once: true });
    element.addEventListener('error', () => reject(new Error(`${path} failed to load`)), { once: true });
    document.head.append(element);
  });
  links.push(element);
}

before(async () => {
  await link('theme.css');
  await link('accents.css');
  // Register after the stylesheets apply, so the runtime adopts no layer copy of its own.
  await import('../components/lr-lite-chart.js');
  await import('../components/lr-chart.js');
});

after(() => {
  for (const element of links) element.remove();
});

/** The used colour a token resolves to inside `scope`, read through a real `color` property. */
function paint(scope: Element, value: string): string {
  const probe = document.createElement('span');
  probe.style.color = value;
  scope.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

const series = (scope: Element): string[] => SERIES.map(index => paint(scope, `var(--lr-color-chart-${index})`));
const hexToRgb = (hex: string): string => `rgb(${[1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16)).join(', ')})`;
const channels = (value: string): number[] => (value.match(/\d+(?:\.\d+)?/g) ?? []).slice(0, 3).map(Number);
const distance = (a: readonly number[], b: readonly number[]): number => Math.hypot(...a.map((value, index) => value - b[index]!));

const canonical = (mode: Mode): string[] => LYRA_CHART_PALETTES.lyra[mode].categorical.map(hexToRgb);

async function scope(attributes: Record<string, string>): Promise<HTMLDivElement> {
  const element = await fixture<HTMLDivElement>(html`<div></div>`);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

/** A child region of `outer`, as a page section with its own attributes. */
function region(outer: Element, attributes: Record<string, string>): HTMLDivElement {
  const element = document.createElement('div');
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  outer.append(element);
  return element;
}

describe('named accents seed the categorical chart palette', () => {
  it('keeps the canonical ramp without an accent, and with an accent that does not seed one', async () => {
    for (const mode of MODES) {
      expect(series(await scope({ 'data-lr-mode': mode })), mode).to.deep.equal(canonical(mode));
      for (const accent of [DEFAULT_ACCENT, 'none', 'custom']) {
        expect(series(await scope({ 'data-lr-accent': accent, 'data-lr-mode': mode })), `${accent} ${mode}`).to.deep.equal(canonical(mode));
      }
    }
  });

  it('starts every seeded ramp at the loud brand fill, with eight distinct series per mode', async () => {
    for (const accent of SEEDING_ACCENTS) {
      for (const mode of MODES) {
        const element = await scope({ 'data-lr-accent': accent, 'data-lr-mode': mode });
        const colors = series(element);
        expect(colors[0], `${accent} ${mode}`).to.equal(paint(element, 'var(--lr-color-brand-fill-loud)'));
        expect(new Set(colors).size, `${accent} ${mode}`).to.equal(8);
        expect(colors, `${accent} ${mode}`).not.to.deep.equal(canonical(mode));
      }
    }
  });

  it('gives each seeding accent its own ramp, and dark differs from light', async () => {
    const light = await Promise.all(SEEDING_ACCENTS.map(async accent => series(await scope({ 'data-lr-accent': accent, 'data-lr-mode': 'light' })).join()));
    expect(new Set(light).size).to.equal(SEEDING_ACCENTS.length);
    const ruby = await scope({ 'data-lr-accent': 'ruby', 'data-lr-mode': 'light' });
    const before = series(ruby);
    ruby.setAttribute('data-lr-mode', 'dark');
    expect(series(ruby)).not.to.deep.equal(before);
  });

  it('yields to an explicit chart palette on the same element and inside the accent', async () => {
    const preset = await scope({ 'data-lr-accent': 'ruby', 'data-lr-chart-palette': 'lyra', 'data-lr-mode': 'light' });
    expect(series(preset)).to.deep.equal(canonical('light'));
    const outer = await scope({ 'data-lr-accent': 'ruby', 'data-lr-mode': 'light' });
    expect(series(region(outer, { 'data-lr-chart-palette': 'material' }))).to.deep.equal(LYRA_CHART_PALETTES.material.light.categorical.map(hexToRgb));
  });

  it('keeps a chart palette chosen for the page in the accent regions below it', async () => {
    const page = await scope({ 'data-lr-chart-palette': 'material', 'data-lr-mode': 'light' });
    const section = region(page, { 'data-lr-accent': 'ruby' });
    const ruby = await scope({ 'data-lr-accent': 'ruby', 'data-lr-mode': 'light' });
    expect(series(section)).to.deep.equal(series(page));
    expect(series(region(section, { 'data-lr-mode': 'dark' }))).to.deep.equal(LYRA_CHART_PALETTES.material.dark.categorical.map(hexToRgb));
    expect(paint(section, 'var(--lr-color-brand-fill-loud)'), 'the brand still follows the accent').to.equal(paint(ruby, 'var(--lr-color-brand-fill-loud)'));
  });

  it('yields to chart inputs written at runtime, on the element and in the accent regions below it', async () => {
    const outer = await scope({ 'data-lr-accent': 'ruby', 'data-lr-mode': 'light' });
    const inner = region(outer, {});
    const custom = region(outer, {});
    try {
      applyLyraStyleScope(inner, { overrides: getLyraChartPaletteTokens('lyra') });
      expect(series(inner)).to.deep.equal(canonical('light'));
      applyLyraStyleScope(custom, { overrides: { '--lr-theme-color-chart-2': '#5b21b6' } });
      expect(paint(custom, 'var(--lr-color-chart-2)')).to.equal(hexToRgb('#5b21b6'));
      expect(series(region(custom, { 'data-lr-accent': 'sapphire' }))).to.deep.equal(series(custom));
    } finally {
      applyLyraStyleScope(inner, null);
      applyLyraStyleScope(custom, null);
    }
  });

  it('a nested accent starts its own region over', async () => {
    const outer = await scope({ 'data-lr-accent': 'ruby', 'data-lr-mode': 'light' });
    const sapphire = await scope({ 'data-lr-accent': 'sapphire', 'data-lr-mode': 'light' });
    expect(series(region(outer, { 'data-lr-accent': 'sapphire' }))).to.deep.equal(series(sapphire));
    expect(series(region(outer, { 'data-lr-accent': 'ruby' }))).to.deep.equal(series(outer));
    for (const accent of [DEFAULT_ACCENT, 'none', 'custom']) {
      expect(series(region(outer, { 'data-lr-accent': accent })), accent).to.deep.equal(canonical('light'));
    }
  });

  it('keeps forced colours on system colours', async () => {
    const element = await scope({ 'data-lr-accent': 'amethyst' });
    if (!(await enterForcedColors())) return;
    try {
      expect(paint(element, 'var(--lr-color-chart-2)')).to.equal(paint(element, 'LinkText'));
    } finally {
      await setForcedColors('none');
    }
  });
});

describe('charts repaint when the accent changes', () => {
  it('repaints lr-chart canvas pixels', async () => {
    const host = await scope({ 'data-lr-accent': 'ruby', 'data-lr-mode': 'light' });
    host.style.inlineSize = '400px';
    const el = document.createElement('lr-chart') as LyraChart;
    Object.assign(el, { type: 'bar', withoutAnimation: true, labels: ['a', 'b'], datasets: [{ label: 'A', data: [8, 8] }] });
    host.append(el);
    await waitUntil(() => !!el.chart, 'Chart.js initializes', { timeout: 5000 });
    await el.updateComplete;
    await new Promise(resolve => requestAnimationFrame(resolve));
    const runtime = el.chart as unknown as { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; scales: Record<string, { getPixelForValue(value: number): number }> };
    const pixel = (): number[] => {
      const ratio = runtime.canvas.width / runtime.canvas.getBoundingClientRect().width;
      const x = runtime.scales['x']!.getPixelForValue(0), y = runtime.scales['y']!.getPixelForValue(4);
      return [...runtime.ctx.getImageData(Math.round(x * ratio), Math.round(y * ratio), 1, 1).data].slice(0, 3);
    };
    const rubySeries = channels(paint(host, 'var(--lr-color-chart-1)'));
    const ruby = pixel();
    host.setAttribute('data-lr-accent', 'sapphire');
    const sapphireSeries = channels(paint(host, 'var(--lr-color-chart-1)'));
    await waitUntil(() => pixel().join() !== ruby.join(), 'the canvas repaints after the accent change', { timeout: 3000 });
    const sapphire = pixel();
    expect(distance(ruby, rubySeries), 'ruby pixel follows ruby series 1').to.be.below(distance(ruby, sapphireSeries));
    expect(distance(sapphire, sapphireSeries), 'sapphire pixel follows sapphire series 1').to.be.below(distance(sapphire, rubySeries));
  });

  it('repaints lr-lite-chart marks', async () => {
    const host = await scope({ 'data-lr-accent': 'emerald', 'data-lr-mode': 'dark' });
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="bar" style="inline-size: 300px" .labels=${['a']} .datasets=${[{ label: 'A', data: [3] }]}></lr-lite-chart>`, { parentNode: host });
    const bar = (): Element => el.shadowRoot!.querySelector('[part~="bar"]')!;
    await waitUntil(() => !!el.shadowRoot!.querySelector('[part~="bar"]'), 'the bar renders', { timeout: 3000 });
    expect(getComputedStyle(bar()).fill).to.equal(paint(host, 'var(--lr-color-chart-1)'));
    host.setAttribute('data-lr-accent', 'amethyst');
    await el.updateComplete;
    expect(getComputedStyle(bar()).fill).to.equal(paint(host, 'var(--lr-color-chart-1)'));
    expect(getComputedStyle(bar()).fill).to.equal(paint(host, 'var(--lr-color-brand-fill-loud)'));
  });
});
