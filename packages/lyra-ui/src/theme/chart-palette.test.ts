import { expect, fixture, html } from '@open-wc/testing';
import { getLyraChartPaletteTokens, getLyraChartSeriesCue, LYRA_CHART_PALETTES } from './options/charts.js';
import { resolveLyraChartPalette, sampleLyraChartScale } from './chart-palette.js';
import { applyLyraStyleScope } from './theme.js';
import { enterForcedColors, setForcedColors } from '../../test/wtr-media.js';
import { seriesPalette } from '../components/charts/chart/chart-colors.js';

describe('optional chart palettes', () => {
  let theme: CSSStyleSheet;
  let previous: CSSStyleSheet[];
  before(async () => {
    const response = await fetch(new URL('../theme.css', import.meta.url));
    if (!response.ok) throw new Error('Missing chart palette resolver fixture');
    theme = new CSSStyleSheet();
    theme.replaceSync(await response.text());
  });
  beforeEach(() => { previous = document.adoptedStyleSheets; document.adoptedStyleSheets = [...previous, theme]; });
  afterEach(() => { document.adoptedStyleSheets = previous; });

  it('keeps all built-in modes and ramps immutable and composes mode-paired overrides', () => {
    for (const name of ['lyra', 'shadcn', 'material'] as const) {
      const palette = LYRA_CHART_PALETTES[name];
      const tokens = getLyraChartPaletteTokens(name);
      expect(Object.isFrozen(palette)).to.equal(true);
      for (const mode of ['light', 'dark'] as const) {
        expect(Object.isFrozen(palette[mode].sequential)).to.equal(true);
        expect(palette[mode].categorical.length).to.equal(8);
        expect(tokens['--lr-theme-color-chart-1']).to.have.property(mode, palette[mode].categorical[0]);
        expect(tokens['--lr-theme-color-chart-diverging-2']).to.have.property(mode, palette[mode].diverging[1]);
      }
    }
  });

  it('uses identical concrete colors for canvas and SVG, following scoped mode changes', async () => {
    const scope = await fixture<HTMLElement>(html`<section><svg><rect width="10" height="10"></rect></svg></section>`);
    const rect = scope.querySelector('rect')!;
    const context = document.createElement('canvas').getContext('2d')!;
    try {
      for (const mode of ['light', 'dark'] as const) {
        applyLyraStyleScope(scope, { mode, overrides: getLyraChartPaletteTokens('material') });
        const palette = resolveLyraChartPalette(scope, { mode, palette: 'material' });
        expect(palette.categorical).to.deep.equal(seriesPalette(scope));
        const color = sampleLyraChartScale(scope, palette.sequential, 0.25);
        rect.style.fill = color;
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        const bytes = context.getImageData(0, 0, 1, 1).data;
        const stops = LYRA_CHART_PALETTES.material[mode].sequential;
        [1, 3, 5].forEach((offset, channel) => {
          const expected = Math.round((Number.parseInt(stops[0].slice(offset, offset + 2), 16)
            + Number.parseInt(stops[1].slice(offset, offset + 2), 16)) / 2);
          expect(bytes[channel]!).to.be.closeTo(expected, 1);
        });
        expect(bytes[3]).to.equal(255);
        const comparison = document.createElement('canvas').getContext('2d')!;
        comparison.fillStyle = getComputedStyle(rect).fill;
        comparison.fillRect(0, 0, 1, 1);
        expect([...bytes]).to.deep.equal([...comparison.getImageData(0, 0, 1, 1).data]);
      }
    } finally { applyLyraStyleScope(scope, null); }
  });

  it('samples a resolved scale per point without a style recalculation', async () => {
    const scope = await fixture<HTMLElement>(html`<section></section>`);
    const palette = resolveLyraChartPalette(scope, { mode: 'light', palette: 'shadcn' });
    const original = window.getComputedStyle;
    let reads = 0;
    window.getComputedStyle = ((...args: Parameters<typeof original>) => { reads++; return original(...args); }) as typeof original;
    try {
      const samples = Array.from({ length: 50 }, (_, point) => sampleLyraChartScale(scope, palette.sequential, (point + 0.5) / 50));
      expect(new Set(samples).size).to.be.greaterThan(10);
      for (const scale of [palette.sequential, ['#112233', '#445566', '#778899'] as const]) {
        expect(sampleLyraChartScale(scope, scale, 0)).to.equal(scale[0]);
        expect(sampleLyraChartScale(scope, scale, 0.5)).to.equal(scale[1]);
        expect(sampleLyraChartScale(scope, scale, 1)).to.equal(scale[2]);
        expect(sampleLyraChartScale(scope, scale, -1)).to.equal(scale[0]);
        expect(sampleLyraChartScale(scope, scale, 2)).to.equal(scale[2]);
        expect(sampleLyraChartScale(scope, scale, NaN)).to.equal(scale[0]);
      }
    } finally {
      window.getComputedStyle = original;
    }
    expect(reads).to.equal(0);
  });

  it('resolves nested CSS expressions and rejects invalid custom colors', async () => {
    const scope = await fixture<HTMLElement>(html`<section style="--sample: rgb(12, 34, 56); --lr-theme-color-chart-1: var(--sample); --lr-theme-color-chart-sequential-2: nonsense"></section>`);
    const palette = resolveLyraChartPalette(scope, { mode: 'dark' });
    expect(palette.categorical[0]).to.equal('rgb(12, 34, 56)');
    expect(palette.sequential[1]).to.equal(LYRA_CHART_PALETTES.lyra.dark.sequential[1]);
  });

  it('keeps fixed-look ordered scales in the island mode under an opposite-mode ancestor', async () => {
    const response = await fetch(new URL('../looks/shadcn.css', import.meta.url));
    if (!response.ok) throw new Error('Missing fixed chart palette fixture');
    const fixed = new CSSStyleSheet();
    fixed.replaceSync(await response.text());
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, fixed];
    const scope = await fixture<HTMLElement>(html`<section data-lr-look="shadcn"><div></div></section>`);
    const island = scope.querySelector('div')!;
    const context = document.createElement('canvas').getContext('2d')!;
    const normalize = (color: string) => { context.fillStyle = color; return context.fillStyle; };
    for (const mode of ['light', 'dark'] as const) {
      const oppositeMode = mode === 'light' ? 'dark' : 'light';
      scope.setAttribute('data-lr-mode', oppositeMode);
      island.setAttribute('data-lr-mode', mode);
      const ancestorPalette = resolveLyraChartPalette(scope, { mode: oppositeMode });
      const palette = resolveLyraChartPalette(island, { mode });
      expect(ancestorPalette.sequential.map(normalize)).to.deep.equal(LYRA_CHART_PALETTES.shadcn[oppositeMode].sequential.map(normalize));
      expect(ancestorPalette.diverging.map(normalize)).to.deep.equal(LYRA_CHART_PALETTES.shadcn[oppositeMode].diverging.map(normalize));
      expect(palette.sequential.map(normalize)).to.deep.equal(LYRA_CHART_PALETTES.shadcn[mode].sequential.map(normalize));
      expect(palette.diverging.map(normalize)).to.deep.equal(LYRA_CHART_PALETTES.shadcn[mode].diverging.map(normalize));
    }
  });

  it('uses the closest of the theme input and the chart output', async () => {
    const outer = await fixture<HTMLElement>(html`<section><div><i></i></div></section>`);
    const middle = outer.querySelector('div')!;
    const scope = outer.querySelector('i')!;
    const first = () => resolveLyraChartPalette(scope, { mode: 'light' }).categorical[0];
    outer.style.setProperty('--lr-theme-color-chart-1', 'rgb(1, 2, 3)');
    expect(first()).to.equal('rgb(1, 2, 3)');
    middle.style.setProperty('--lr-color-chart-1', 'rgb(4, 5, 6)');
    expect(first()).to.equal('rgb(4, 5, 6)');
    scope.style.setProperty('--lr-theme-color-chart-1', 'rgb(7, 8, 9)');
    expect(first()).to.equal('rgb(7, 8, 9)');
  });

  it('returns the system colors in forced-colors mode', async function () {
    if (!(await enterForcedColors())) this.skip();
    try {
      const scope = await fixture<HTMLElement>(html`<section></section>`);
      const palette = resolveLyraChartPalette(scope, { mode: 'light' });
      expect(palette.categorical).to.deep.equal(seriesPalette(scope));
      expect(palette.categorical[0]).to.not.equal(LYRA_CHART_PALETTES.lyra.light.categorical[0]);
    } finally { await setForcedColors('none'); }
  });

  it('preserves the existing categorical defaults when no chart preset is selected', () => {
    expect(resolveLyraChartPalette(null, { mode: 'light' }).categorical).to.deep.equal(seriesPalette(null));
  });

  it('provides deterministic DOM-free fallbacks and bounded sampling', () => {
    const palette = resolveLyraChartPalette(null, { mode: 'dark', palette: 'shadcn' });
    expect(palette.sequential).to.deep.equal(LYRA_CHART_PALETTES.shadcn.dark.sequential);
    const scale = ['#000000', '#808080', '#ffffff'] as const;
    expect(sampleLyraChartScale(null, scale, 0.25)).to.equal('rgb(64, 64, 64)');
    expect(sampleLyraChartScale(null, scale, 0.5)).to.equal('#808080');
    expect(sampleLyraChartScale(null, scale, -1)).to.equal('#000000');
    expect(sampleLyraChartScale(null, scale, 2)).to.equal('#ffffff');
    expect(sampleLyraChartScale(null, scale, NaN)).to.equal('#000000');
  });

  it('orders sequential magnitude in luminance in both modes', () => {
    const luminance = (color: string) => {
      const [r, g, b] = [1, 3, 5].map(offset => {
        const channel = Number.parseInt(color.slice(offset, offset + 2), 16) / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    for (const palette of Object.values(LYRA_CHART_PALETTES)) {
      for (const mode of ['light', 'dark'] as const) {
        const [low, middle, high] = palette[mode].sequential.map(luminance);
        if (mode === 'light') {
          expect(low!).to.be.greaterThan(middle!);
          expect(middle!).to.be.greaterThan(high!);
        } else {
          expect(low!).to.be.lessThan(middle!);
          expect(middle!).to.be.lessThan(high!);
        }
      }
    }
  });

  it('provides eight distinct reusable noncolor cues with bounded indexing', () => {
    const cues = Array.from({ length: 8 }, (_, index) => getLyraChartSeriesCue(index));
    expect(new Set(cues.map(cue => JSON.stringify(cue))).size).to.equal(8);
    expect(getLyraChartSeriesCue(8)).to.deep.equal(cues[0]);
    expect(getLyraChartSeriesCue(Infinity)).to.deep.equal(cues[0]);
    expect(getLyraChartSeriesCue(-1)).to.deep.equal(cues[0]);
    expect(Object.isFrozen(cues[0]!.dash)).to.equal(true);
  });
});

describe('chart palette resolution without a token layer or with non-concrete stops', () => {
  const computedColor = (scope: Element, css: string): string => {
    const probe = document.createElement('span');
    probe.style.color = css;
    scope.append(probe);
    try {
      return getComputedStyle(probe).color;
    } finally {
      probe.remove();
    }
  };

  it('uses the requested built-in palette for every token the scope does not define', async () => {
    // A fresh browsing context has no adopted token layer, whatever the page under test installed.
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const frameDocument = frame.contentDocument!;
    const scope = frameDocument.body.appendChild(frameDocument.createElement('section'));
    expect(frame.contentWindow!.getComputedStyle(scope).getPropertyValue('--lr-color-chart-1').trim(), 'precondition: no chart token layer').to.equal('');
    expect(frame.contentWindow!.getComputedStyle(scope).getPropertyValue('--lr-theme-color-chart-sequential-1').trim()).to.equal('');
    const palette = resolveLyraChartPalette(scope, { mode: 'dark', palette: 'material' });
    expect(palette.categorical).to.deep.equal(LYRA_CHART_PALETTES.material.dark.categorical);
    expect(palette.sequential).to.deep.equal(LYRA_CHART_PALETTES.material.dark.sequential);
    expect(palette.diverging).to.deep.equal(LYRA_CHART_PALETTES.material.dark.diverging);
    scope.style.setProperty('--lr-color-chart-2', 'rgb(7, 8, 9)');
    const mixed = resolveLyraChartPalette(scope, { mode: 'dark', palette: 'material' });
    expect(mixed.categorical[1], 'a defined token still wins').to.equal('rgb(7, 8, 9)');
    expect(mixed.categorical[0], 'its undefined neighbour keeps the built-in color').to.equal(LYRA_CHART_PALETTES.material.dark.categorical[0]);
  });

  it('returns the nearest stop of a scale of named colors when no live scope can mix them', () => {
    const scale = ['red', 'lime', 'blue'] as const;
    expect(sampleLyraChartScale(null, scale, 0.2)).to.equal('red');
    expect(sampleLyraChartScale(null, scale, 0.4)).to.equal('lime');
    expect(sampleLyraChartScale(null, scale, 0.6)).to.equal('lime');
    expect(sampleLyraChartScale(null, scale, 0.9)).to.equal('blue');
    expect(sampleLyraChartScale(null, ['#000000', '#808080', '#ffffff'] as const, 0.25), 'concrete stops still interpolate').to.equal('rgb(64, 64, 64)');
  });

  it('mixes named-color stops in the live scope exactly as the browser mixes them', async () => {
    const scope = await fixture<HTMLElement>(html`<section></section>`);
    const scale = ['red', 'lime', 'blue'] as const;
    expect(sampleLyraChartScale(scope, scale, 0.25)).to.equal(computedColor(scope, 'color-mix(in srgb, red 50%, lime)'));
    expect(sampleLyraChartScale(scope, scale, 0.75)).to.equal(computedColor(scope, 'color-mix(in srgb, lime 50%, blue)'));
  });

  it('resolves an exact stop in the live scope instead of returning its authored text', async () => {
    const scope = await fixture<HTMLElement>(html`<section style="--stop: rgb(10, 20, 30)"></section>`);
    const scale = ['var(--stop)', 'lime', 'blue'] as const;
    expect(sampleLyraChartScale(scope, scale, 0)).to.equal('rgb(10, 20, 30)');
    expect(sampleLyraChartScale(scope, scale, 0.5)).to.equal(computedColor(scope, 'lime'));
    expect(sampleLyraChartScale(scope, scale, 1)).to.equal(computedColor(scope, 'blue'));
    expect(sampleLyraChartScale(null, scale, 0), 'without a scope the authored stop is returned verbatim').to.equal('var(--stop)');
  });

  it('rejects out-of-range rgb() channels from the concrete fast path', async () => {
    const scope = await fixture<HTMLElement>(html`<section></section>`);
    const scale = ['rgb(300, 0, 0)', '#000000', 'rgb(256 0 0)'] as const;
    expect(sampleLyraChartScale(scope, scale, 0)).to.equal('rgb(255, 0, 0)');
    expect(sampleLyraChartScale(scope, scale, 1)).to.equal('rgb(255, 0, 0)');
    expect(sampleLyraChartScale(scope, scale, 0.25)).to.equal(computedColor(scope, 'color-mix(in srgb, rgb(300, 0, 0) 50%, #000000)'));
    expect(sampleLyraChartScale(null, scale, 0.25)).to.equal('rgb(300, 0, 0)');
  });
});
