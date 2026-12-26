import { expect, fixture, html } from '@open-wc/testing';
import { forcedColorsMatchMedia } from '../../../../test/chart-forced-colors-media.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import '../../lr-bar-chart.js';
import '../../lr-box-plot.js';
import '../../lr-chart.js';
import type { LyraChart } from './chart.class.js';
import type { LyraBoxPlot } from './box-plot.class.js';

async function bitmap(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const context = canvas.getContext('2d')!;
  context.drawImage(img, 0, 0);
  return { canvas, context };
}

it('adds the visible formatted legend below the plot and reflows it to the requested width', async () => {
  const el = await fixture<LyraChart>(html`<lr-bar-chart without-animation legend-display="value" legend-position="bottom"
    style="--lr-chart-legend-color:rgb(18, 83, 171); --lr-chart-legend-swatch-size:12px"
    .labels=${['Q1']} .datasets=${[
      { label: 'First', color: '#f01e3c', data: [4] },
      { label: 'A very long translated category label', color: '#22b658', data: [7] },
    ]} .hiddenDatasets=${[1]} .formatter=${({ value, surface }: { value: number; surface: string }) =>
      surface === 'legend' ? `${value} units` : undefined}></lr-bar-chart>`);
  const options = { width: 350, height: 100, includeLegend: true };
  const full = await bitmap(await el.snapshotPng(options));
  expect(full.canvas.width).to.equal(350);
  expect(full.canvas.height).to.be.greaterThan(100);
  const pixels = full.context.getImageData(0, 100, 350, full.canvas.height - 100).data;
  for (const [red, green, blue] of [[240, 30, 60], [34, 182, 88], [18, 83, 171]]) {
    expect(pixels.some((v, i) => i % 4 === 0 && v === red && pixels[i + 1] === green && pixels[i + 2] === blue && pixels[i + 3] === 255)).to.equal(true);
  }
  const compact = await bitmap(await el.snapshotPng({ ...options, width: 95 }));
  expect(compact.canvas.height).to.be.greaterThan(full.canvas.height);
  el.withoutLegend = true;
  const none = await bitmap(await el.snapshotPng(options));
  expect(none.canvas.height).to.equal(100);
});

it('includes the box plot key on request and keeps a plot-only snapshot at its requested size', async () => {
  const el = await fixture<LyraBoxPlot>(html`<lr-box-plot with-legend .labels=${['West']}
    .datasets=${[{ label: 'Local samples', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }]}></lr-box-plot>`);
  const plain = await bitmap(await el.snapshotPng({ width: 180, height: 90 }));
  const withKey = await bitmap(await el.snapshotPng({ width: 180, height: 90, includeLegend: true }));
  expect(plain.canvas.height).to.equal(90);
  expect(withKey.canvas.height).to.be.greaterThan(90);
});

it('paints formatted dataset labels and strikes only hidden labels, with the first swatch at inline start', async () => {
  const el = await fixture<LyraChart>(html`<lr-bar-chart dir="rtl" legend-display="value"
    style="--lr-chart-legend-color:rgb(18, 83, 171); --lr-chart-legend-swatch-size:12px"
    .labels=${['Q1']} .datasets=${[
      { label: 'الركاب', color: '#f01e3c', data: [4] }, { label: 'الشحن', color: '#22b658', data: [7] },
    ]} .hiddenDatasets=${[1]} .formatter=${({ value, surface }: { value: number; surface: string }) =>
      surface === 'legend' ? `${value} km` : undefined}></lr-bar-chart>`);
  const proto = CanvasRenderingContext2D.prototype;
  const text = proto.fillText;
  const rect = proto.fillRect;
  const painted: string[] = [];
  const strikes: number[] = [];
  try {
    proto.fillText = function (...args) {
      if (this.canvas.height > 100 && this.canvas.width === 400 && !this.canvas.isConnected && this.fillStyle === '#1253ab') {
        painted.push(args[0]);
      }
      text.apply(this, args);
    };
    proto.fillRect = function (...args) {
      if (this.canvas.height > 100 && this.canvas.width === 400 && !this.canvas.isConnected && this.fillStyle === '#1253ab') strikes.push(args[0]);
      rect.apply(this, args);
    };
    const { context, canvas } = await bitmap(await el.snapshotPng({ width: 400, height: 100, includeLegend: true }));
    const expected = [...el.shadowRoot!.querySelectorAll('[part~="legend-item"]')].map(item => item.lastElementChild!.textContent!.trim());
    expect(painted.map(text => text.replace(/[\u202a\u202b\u202c]/g, ''))).to.deep.equal(expected);
    expect(painted[0]).to.include('\u202a4 km\u202c');
    expect(strikes).to.have.length(1);
    const rgba = context.getImageData(0, 100, 400, canvas.height - 100).data;
    const swatchX = (red: number, green: number) => (rgba.findIndex((v, i) => i % 4 === 0 && v === red && rgba[i + 1] === green && rgba[i + 3] === 255) / 4) % 400;
    const first = swatchX(240, 30), second = swatchX(34, 182);
    expect(first).to.be.greaterThan(second);
    expect(second).to.be.greaterThan(strikes[0]!);
  } finally { proto.fillText = text; proto.fillRect = rect; }
});

it('rejects a legend taller than the bitmap limit before allocating the composite', async () => {
  const el = await fixture<LyraChart>(html`<lr-bar-chart legend-display="label" .labels=${['Q1']}
    .datasets=${[{ label: 'Annual revenue', data: [3] }]}></lr-bar-chart>`);
  let error: unknown;
  try { await el.snapshotPng({ width: 180, height: 16_384, includeLegend: true }); }
  catch (caught) { error = caught; }
  expect(error).to.be.instanceOf(RangeError);
});

it('wraps a long embedded legend value as independently readable RTL canvas lines', async () => {
  const segment = 'W\u0301';
  const unit = segment.repeat(14);
  const el = await fixture<LyraChart>(html`<lr-bar-chart without-animation dir="rtl" legend-display="value"
    style="--lr-chart-legend-color:rgb(18, 83, 171); --lr-chart-legend-swatch-size:12px"
    .labels=${['Q1']} .datasets=${[{ label: 'الركاب', data: [4] }]}
    .formatter=${({ value, surface }: { value: number; surface: string }) => surface === 'legend' ? `${value} ${unit}` : undefined}
    ></lr-bar-chart>`);
  const proto = CanvasRenderingContext2D.prototype;
  const fillText = proto.fillText;
  const painted: { text: string; y: number; direction: CanvasDirection }[] = [];
  try {
    proto.fillText = function (...args) {
      if (this.canvas.height > 100 && this.canvas.width === 94 && !this.canvas.isConnected && this.fillStyle === '#1253ab') {
        painted.push({ text: args[0], y: args[2], direction: this.direction });
      }
      fillText.apply(this, args);
    };
    await el.snapshotPng({ width: 94, height: 100, includeLegend: true });
  } finally {
    proto.fillText = fillText;
  }
  expect(painted.length).to.be.greaterThan(2);
  expect(painted.every(line => line.direction === 'rtl')).to.equal(true);
  expect(painted.every((line, index) => !index || line.y > painted[index - 1]!.y)).to.equal(true);
  const valueLines = painted.filter(line => line.text.includes('W'));
  expect(valueLines.length).to.be.greaterThan(1);
  expect(valueLines.slice(1).every(line => /^\u202a(?:W\u0301)+\u202c$/u.test(line.text))).to.equal(true);
  const rebuilt = valueLines.map(line => line.text.match(/W\u0301/gu)?.join('') ?? '').join('');
  expect(rebuilt).to.equal(unit);
});

it('places the snapshot key at inline end and excludes CSS-hidden legend entries', async () => {
  const el = await fixture<LyraChart>(html`<lr-bar-chart without-animation legend-display="label"
    style="--lr-chart-legend-swatch-size:12px"
    .labels=${['Q1']} .datasets=${[{ label: 'First', color: '#f01e3c', data: [4] },
      { label: 'Second', color: '#22b658', data: [7] }]}></lr-bar-chart>`);
  const options = { width: 240, height: 100, includeLegend: true };
  const swatchX = async (red: number, green: number) => {
    const { canvas, context } = await bitmap(await el.snapshotPng(options));
    const pixels = context.getImageData(0, 100, 240, canvas.height - 100).data;
    const match = pixels.findIndex((value, i) => i % 4 === 0 && value === red && pixels[i + 1] === green && pixels[i + 3] === 255);
    return match < 0 ? -1 : (match / 4) % 240;
  };
  const firstAtStart = await swatchX(240, 30);
  const secondAtStart = await swatchX(34, 182);
  expect(firstAtStart).to.be.at.least(0);
  expect(secondAtStart).to.be.greaterThan(firstAtStart);
  const items = el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="legend-item"]');
  expect(items).to.have.length(2);
  items[1]!.style.visibility = 'hidden';
  el.style.setProperty('--lr-chart-legend-justify', 'center');
  const firstAtCenter = await swatchX(240, 30);
  expect(firstAtCenter).to.be.greaterThan(firstAtStart);
  el.style.setProperty('--lr-chart-legend-justify', 'end');
  const firstAtEnd = await swatchX(240, 30);
  expect(firstAtEnd - firstAtCenter).to.be.closeTo(firstAtCenter - firstAtStart, 2);
  expect(await swatchX(34, 182)).to.equal(-1);
  items[0]!.style.display = 'none';
  const { canvas } = await bitmap(await el.snapshotPng(options));
  expect(canvas.height).to.equal(100);
});

it('rejects a snapshot legend whose swatch leaves no label space and allows a smaller swatch on retry', async () => {
  const el = await fixture<LyraChart>(html`<lr-bar-chart without-animation legend-display="label"
    .labels=${['Q1']} .datasets=${[{ label: 'Annual revenue', data: [3] }]}></lr-bar-chart>`);
  el.style.setProperty('--lr-chart-legend-swatch-size', '140px');
  const options = { width: 120, height: 100, includeLegend: true };
  let error: unknown;
  try {
    await el.snapshotPng(options);
  } catch (caught) {
    error = caught;
  }
  expect(error).to.be.instanceOf(RangeError);
  const plot = await bitmap(await el.snapshotPng({ ...options, includeLegend: false }));
  expect([plot.canvas.width, plot.canvas.height]).to.deep.equal([120, 100]);
  el.style.setProperty('--lr-chart-legend-swatch-size', '12px');
  const withKey = await bitmap(await el.snapshotPng(options));
  expect(withKey.canvas.width).to.equal(120);
  expect(withKey.canvas.height).to.be.greaterThan(100);
});

it('centers a range-band legend and preserves its swatch outline in the PNG', async () => {
  const width = 300;
  const height = 120;
  const el = await fixture<LyraChart>(html`<lr-chart type="line" without-animation legend-display="label"
    style="--lr-chart-legend-justify:center; --lr-chart-legend-swatch-size:22px; --lr-border-width-thin:2px"
    .labels=${['A', 'B']} .datasets=${[{ label: 'Range', type: 'band', lower: [2, 4], upper: [8, 10], color: '#b441d9' }]}>
    </lr-chart>`);
  const { canvas, context } = await bitmap(await el.snapshotPng({ width, height, includeLegend: true }));
  expect(canvas.height).to.be.greaterThan(height);
  const bytes = context.getImageData(0, height, width, canvas.height - height).data;
  const outline = [];
  for (let index = 0; index < bytes.length; index += 4) {
    if (bytes[index] === 180 && bytes[index + 1] === 65 && bytes[index + 2] === 217 && bytes[index + 3] === 255) {
      outline.push(index / 4);
    }
  }
  expect(outline.length).to.be.greaterThan(30);
  const xs = outline.map(offset => offset % width);
  expect(Math.min(...xs)).to.be.within(85, 145);
  expect(Math.max(...xs) - Math.min(...xs)).to.be.within(18, 30);
});

it('stops wrapping a label that cannot fit above the snapshot height limit', async () => {
  const el = await fixture<LyraChart>(html`<lr-bar-chart without-animation legend-display="label"
    .labels=${['A']} .datasets=${[{ label: 'Long observations '.repeat(24), data: [6] }]}></lr-bar-chart>`);
  let error: unknown;
  try {
    await el.snapshotPng({ width: 110, height: 16_310, includeLegend: true });
  } catch (caught) {
    error = caught;
  }
  expect(error).to.be.instanceOf(RangeError);
  expect((error as Error).message).to.include('wrapped legend');
  const recovered = await bitmap(await el.snapshotPng({ width: 110, height: 100, includeLegend: true }));
  expect(recovered.canvas.height).to.be.greaterThan(100);
});

it('preserves distinct forced-color textures for same-color swatches in exported PNG pixels', async () => {
  const matchMedia = window.matchMedia;
  const roundRect = CanvasRenderingContext2D.prototype.roundRect;
  const swatches: Array<{ x: number; y: number; w: number; h: number }> = [];
  window.matchMedia = forcedColorsMatchMedia(matchMedia);
  try {
    const el = await fixture<LyraChart>(html`<lr-bar-chart data-lr-theme-scope without-animation legend-display="label"
      style="--lr-chart-legend-swatch-size:32px; --lr-color-surface:rgb(255,255,255)"
      .labels=${['A']} .datasets=${[{ label: 'East', color: '#14365a', data: [4] },
        { label: 'West', color: '#14365a', data: [5] }]}></lr-bar-chart>`);
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, radii) {
      if (!this.canvas.isConnected && this.canvas.width === 320 && this.canvas.height > 100 && y >= 100) {
        swatches.push({ x, y, w, h });
      }
      roundRect.call(this, x, y, w, h, radii);
    };
    const { context } = await bitmap(await el.snapshotPng({ width: 320, height: 100, includeLegend: true }));
    expect(swatches).to.have.length(2);
    const colors = swatches.map(({ x, y, w, h }) => {
      const area = context.getImageData(Math.ceil(x) + 5, Math.ceil(y) + 5, Math.floor(w) - 10, Math.floor(h) - 10).data;
      const seen = new Set<string>();
      for (let index = 0; index < area.length; index += 4) {
        if (area[index + 3] === 255) seen.add(Array.from(area.slice(index, index + 3)).join(','));
      }
      return seen.size;
    });
    expect(colors[0]).to.equal(1);
    expect(colors[1]).to.be.greaterThan(1);
  } finally {
    CanvasRenderingContext2D.prototype.roundRect = roundRect;
    window.matchMedia = matchMedia;
  }
});

it('uses effectiveLocale rather than only host.lang when segmenting wrapped snapshot legend labels', async () => {
  const original = Object.getOwnPropertyDescriptor(Intl, 'Segmenter');
  const OriginalSegmenter = Intl.Segmenter;
  const locales: string[] = [];
  Object.defineProperty(Intl, 'Segmenter', {
    configurable: true,
    writable: true,
    value: class extends OriginalSegmenter {
      constructor(locale?: Intl.LocalesArgument, options?: Intl.SegmenterOptions) {
        if (typeof locale === 'string') locales.push(locale);
        super(locale, options);
      }
    },
  });
  // The fixture only needs a non-English locale tag to reach the segmenter; it keeps English text.
  expectLocaleFallback('de-DE', [
    'chart', 'chartCategory', 'chartData', 'chartLegend', 'chartPointLabel', 'chartSummary', 'chartSummaryEmpty',
    'chartSummarySeparator', 'chartSummaryWithData', 'chartTrendFlat', 'chartTrendIncreasing', 'chartTypeBar', 'loading',
  ]);
  try {
    const el = await fixture<LyraChart>(html`<lr-bar-chart without-animation locale="de-DE" legend-display="label"
      .labels=${['Q1']} .datasets=${[{ label: 'Supercalifragilisticexpialidocious', data: [4] }]}></lr-bar-chart>`);
    await el.snapshotPng({ width: 95, height: 100, includeLegend: true });
    expect(locales).to.include('de-DE');
  } finally {
    if (original) Object.defineProperty(Intl, 'Segmenter', original);
  }
});
