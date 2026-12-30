import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { forcedColorsMatchMedia } from '../../../../test/chart-forced-colors-media.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import type { LyraHistogram } from './histogram.class.js';

interface Pixels { width: number; height: number; rgba: Uint8ClampedArray }

async function imagePixels(url: string): Promise<Pixels> {
  expect(url.startsWith('data:image/png;base64,')).to.equal(true);
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0);
  return { width: canvas.width, height: canvas.height, rgba: context.getImageData(0, 0, canvas.width, canvas.height).data };
}

async function failure(promise: Promise<string>): Promise<string> {
  try { await promise; }
  catch (error) { return (error as Error).name; }
  return 'fulfilled';
}

const pixel = (image: Pixels, x: number, y: number) => {
  const i = (Math.floor(y) * image.width + Math.floor(x)) * 4;
  return Array.from(image.rgba.slice(i, i + 4));
};
const contains = (image: Pixels, r: number, g: number, b: number) =>
  image.rgba.some((value, i) => i % 4 === 0 && value === r && image.rgba[i + 1] === g && image.rgba[i + 2] === b && image.rgba[i + 3] === 255);

const plotSvg = (el: LyraLiteChart) => el.shadowRoot!.querySelector<SVGSVGElement>('svg[role="group"]')!;

async function chart(template = html`<lr-lite-chart style="inline-size:320px;--lr-chart-color-1:rgb(225, 21, 64)"
  .labels=${['A', 'B']} .datasets=${[{ label: 'Revenue', data: [3, 7] }]}></lr-lite-chart>`) {
  return settled(await fixture<LyraLiteChart>(template));
}

/** Waits for the allocation-driven render that replaces the initial fit estimate. */
async function settled(el: LyraLiteChart): Promise<LyraLiteChart> {
  await waitUntil(() => {
    const plot = el as unknown as { plotWidth: number; plotHeight: number };
    return plot.plotWidth > 0 && plot.plotHeight > 0 && !!el.shadowRoot!.querySelector('[part="axis-label"]');
  });
  await el.updateComplete;
  return el;
}

type TextCall = { text: string; direction: CanvasDirection; font: string };

function recordText(): { calls: TextCall[]; restore(): void } {
  const original = CanvasRenderingContext2D.prototype.fillText;
  const calls: TextCall[] = [];
  CanvasRenderingContext2D.prototype.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth?: number) {
    calls.push({ text, direction: this.direction, font: this.font });
    return maxWidth === undefined ? original.call(this, text, x, y) : original.call(this, text, x, y, maxWidth);
  };
  return { calls, restore: () => { CanvasRenderingContext2D.prototype.fillText = original; } };
}

it('warns in development when an export is requested before its code has loaded', async () => {
  const el = document.createElement('lr-lite-chart') as LyraLiteChart;
  let png: string | undefined;
  const warnings = await captureDevWarnings(() => { png = el.exportData('png'); }, ['lyra-lite-chart-export:']);
  expect(png).to.equal('');
  expect(warnings).to.have.length(1);
  expect(warnings[0]).to.include('updateComplete');
});

describe('lr-lite-chart PNG export', () => {
  it('exportData("png") rasterizes the current view at its allocation and device pixel ratio with resolved token colors', async () => {
    const el = await chart();
    const box = plotSvg(el).getBoundingClientRect();
    const image = await imagePixels(el.exportData('png'));
    const ratio = window.devicePixelRatio || 1;
    expect(image.width).to.equal(Math.floor(box.width * ratio));
    expect(image.height).to.equal(Math.floor(box.height * ratio));
    expect(contains(image, 225, 21, 64)).to.equal(true);
    // Siblings export a transparent backing store by default.
    expect(pixel(image, 0, 0)[3]).to.equal(0);
  });

  for (const type of ['bar', 'line', 'pie'] as const) {
    it(`reads the plot size itself for a ${type} PNG that comes before the first size report`, async () => {
      // No size report arrives here, however long the lazy plot parts take.
      const observer = window.ResizeObserver;
      window.ResizeObserver = class { observe(): void {} unobserve(): void {} disconnect(): void {} };
      try {
        const holder = await fixture<HTMLDivElement>(html`<div></div>`);
        const el = document.createElement('lr-lite-chart') as LyraLiteChart;
        el.type = type;
        el.labels = ['A', 'B', 'C'];
        el.datasets = [{ label: 'Revenue', data: [7, 3, 5], color: 'rgb(225, 21, 64)' }];
        el.style.inlineSize = '320px';
        holder.append(el);
        await el.updateComplete;
        expect(plotSvg(el).getBoundingClientRect().width > 0).to.equal(true);
        const immediate = await imagePixels(el.exportData('png'));
        const captured = await imagePixels(await el.snapshotPng());
        expect([contains(immediate, 225, 21, 64), contains(captured, 225, 21, 64)]).to.deep.equal([true, true]);
      } finally {
        window.ResizeObserver = observer;
      }
    });
  }

  it('measures the plot itself when a snapshot is requested before any resize observation', async () => {
    const observer = window.ResizeObserver;
    window.ResizeObserver = class { observe(): void {} unobserve(): void {} disconnect(): void {} };
    try {
      const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="bar" style="inline-size:320px"
        .labels=${['A']} .datasets=${[{ label: 'Revenue', data: [7], color: 'rgb(225, 21, 64)' }]}></lr-lite-chart>`);
      const image = await imagePixels(await el.snapshotPng());
      expect(image.width).to.equal(Math.floor(plotSvg(el).getBoundingClientRect().width * (window.devicePixelRatio || 1)));
      expect(contains(image, 225, 21, 64)).to.equal(true);
    } finally { window.ResizeObserver = observer; }
  });

  it('returns no stale PNG while an update is pending, then the new data and theme', async () => {
    const el = await chart();
    el.style.setProperty('--lr-chart-color-1', 'rgb(18, 89, 205)');
    el.datasets = [{ label: 'Revenue', data: [9, 2] }];
    expect(el.exportData('png')).to.equal('');
    const image = await imagePixels(await el.snapshotPng());
    expect(contains(image, 18, 89, 205)).to.equal(true);
    expect(contains(image, 225, 21, 64)).to.equal(false);
  });

  it('snapshotPng() matches the sibling contract: allocation size, explicit size, background and dimension errors', async () => {
    const el = await chart();
    const box = plotSvg(el).getBoundingClientRect();
    const allocated = await imagePixels(await el.snapshotPng());
    expect([allocated.width, allocated.height]).to.deep.equal([Math.round(box.width), Math.round(box.height)]);
    el.style.setProperty('--export-surface', 'rgb(10, 20, 30)');
    const sized = await imagePixels(await el.snapshotPng({ width: 240, height: 100, background: 'var(--export-surface)' }));
    expect([sized.width, sized.height]).to.deep.equal([240, 100]);
    expect(pixel(sized, 0, 0)).to.deep.equal([10, 20, 30, 255]);
    expect(pixel(sized, 239, 99)).to.deep.equal([10, 20, 30, 255]);
    expect(contains(sized, 225, 21, 64)).to.equal(true);
    expect(await failure(el.snapshotPng({ background: 'not a color' }))).to.equal('RangeError');
    expect(await failure(el.snapshotPng({ width: Infinity, height: 12 }))).to.equal('RangeError');
    expect(await failure(el.snapshotPng({ width: 16_385, height: 10 }))).to.equal('RangeError');
  });

  it('appends the rendered legend with includeLegend, like the canvas siblings', async () => {
    const el = await chart(html`<lr-lite-chart with-legend style="inline-size:320px"
      .labels=${['A', 'B']} .datasets=${[{ label: 'Revenue', data: [3, 7] }]}></lr-lite-chart>`);
    const plain = await imagePixels(await el.snapshotPng());
    const text = recordText();
    let keyed: Pixels;
    try { keyed = await imagePixels(await el.snapshotPng({ includeLegend: true })); }
    finally { text.restore(); }
    expect(keyed.width).to.equal(plain.width);
    expect(keyed.height > plain.height).to.equal(true);
    expect(text.calls.some(call => call.text.includes('Revenue'))).to.equal(true);
  });

  it('keeps the key of a dashed line in the legend', async () => {
    const el = await chart(html`<lr-lite-chart type="line" with-legend style="inline-size:320px"
      .labels=${['A', 'B']} .datasets=${[{ label: 'Plan', data: [3, 7], dash: true, color: 'rgb(225, 21, 64)' }]}></lr-lite-chart>`);
    const { height } = await imagePixels(await el.snapshotPng());
    const keyed = await imagePixels(await el.snapshotPng({ includeLegend: true }));
    const legend = { ...keyed, rgba: keyed.rgba.slice(height * keyed.width * 4) };
    expect(contains(legend, 225, 21, 64)).to.equal(true);
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`paints axis text where the ${dir} view renders it, each label in its own reading direction and font`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`<div dir=${dir}>
        <style>.probe::part(axis-label) { fill: rgb(1, 200, 3); stroke: none; }</style>
        <lr-lite-chart class="probe" style="inline-size:320px" .labels=${['2.4 MiB', 'שלום']}
          .datasets=${[{ label: 'Revenue', data: [30, 70], color: 'rgb(250, 250, 250)' }]}></lr-lite-chart></div>`);
      const el = await settled(wrapper.querySelector<LyraLiteChart>('lr-lite-chart')!);
      const svgBox = plotSvg(el).getBoundingClientRect();
      const labels = [...el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="axis-label"]')];
      expect(labels.length > 0).to.equal(true);
      const boxes = labels.map(label => label.getBoundingClientRect());
      const text = recordText();
      let image: Pixels;
      try { image = await imagePixels(await el.snapshotPng()); }
      finally { text.restore(); }
      const labelCalls = text.calls.filter(call => labels.some(label => label.textContent!.trim() === call.text));
      expect(labelCalls.length > 0).to.equal(true);
      expect(labelCalls.every(call => call.direction === (call.text === 'שלום' ? 'rtl' : 'ltr'))).to.equal(true);
      expect(labelCalls.some(call => call.direction === 'rtl')).to.equal(true);
      const fontSize = getComputedStyle(labels[0]!).fontSize;
      expect(labelCalls.every(call => call.font.includes(fontSize))).to.equal(true);
      let inside = 0;
      let outside = 0;
      for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++) {
          const [r, g, b, a] = pixel(image, x, y) as [number, number, number, number];
          if (a < 128 || g < 150 || r > 80 || b > 80) continue;
          const cx = svgBox.left + x + 0.5;
          const cy = svgBox.top + y + 0.5;
          if (boxes.some(box => cx >= box.left - 2 && cx <= box.right + 2 && cy >= box.top - 2 && cy <= box.bottom + 2)) inside++;
          else outside++;
        }
      }
      expect(inside > 20).to.equal(true);
      expect(outside <= inside / 10).to.equal(true);
    });
  }

  it('keeps the series textures of the forced-colors view', async () => {
    const original = window.matchMedia;
    window.matchMedia = forcedColorsMatchMedia(original);
    try {
      const el = await chart(html`<lr-lite-chart data-lr-theme-scope type="bar" style="inline-size:320px;--lr-color-surface:rgb(9, 250, 7)"
        .labels=${['A']} .datasets=${[{ label: 'One', data: [6], color: 'rgb(200, 10, 20)' }, { label: 'Two', data: [6], color: 'rgb(200, 10, 20)' }]}></lr-lite-chart>`);
      expect(el.shadowRoot!.querySelectorAll('pattern').length).to.equal(2);
      const image = await imagePixels(await el.snapshotPng());
      expect(contains(image, 200, 10, 20)).to.equal(true);
      expect(contains(image, 9, 250, 7)).to.equal(true);
    } finally { window.matchMedia = original; }
  });

  it('draws untrusted labels as text without injecting markup', async () => {
    const hostile = '<img src=x onerror="window.__liteChartPng=1"></text><foreignObject>x</foreignObject>';
    const el = await chart(html`<lr-lite-chart style="inline-size:420px" .labels=${[hostile, '&amp; ]]>']}
      .datasets=${[{ label: hostile, data: [3, 7] }]}></lr-lite-chart>`);
    const svg = plotSvg(el);
    const before = svg.querySelectorAll('*').length;
    const text = recordText();
    try {
      await imagePixels(await el.snapshotPng());
      await imagePixels(el.exportData('png'));
    } finally { text.restore(); }
    expect(text.calls.some(call => call.text.includes('<img') || call.text.includes('&amp;'))).to.equal(true);
    expect(svg.querySelectorAll('*').length).to.equal(before);
    expect(el.shadowRoot!.querySelector('img, foreignObject foreignObject') === null).to.equal(true);
    expect((window as unknown as { __liteChartPng?: number }).__liteChartPng).to.equal(undefined);
  });

  it('rejects with the siblings’ typed errors when rasterization is unavailable, and restores cleanly', async () => {
    const el = await chart();
    const getContext = HTMLCanvasElement.prototype.getContext;
    try {
      HTMLCanvasElement.prototype.getContext = (() => null) as typeof getContext;
      expect(await failure(el.snapshotPng())).to.equal('OperationError');
      expect(el.exportData('png')).to.equal('');
    } finally { HTMLCanvasElement.prototype.getContext = getContext; }
    const toDataURL = HTMLCanvasElement.prototype.toDataURL;
    try {
      HTMLCanvasElement.prototype.toDataURL = () => 'data:,';
      expect(await failure(el.snapshotPng())).to.equal('OperationError');
      expect(el.exportData('png')).to.equal('');
    } finally { HTMLCanvasElement.prototype.toDataURL = toDataURL; }
    const path = window.Path2D;
    try {
      (window as { Path2D?: typeof Path2D }).Path2D = undefined;
      expect(await failure(el.snapshotPng())).to.equal('NotSupportedError');
      expect(el.exportData('png')).to.equal('');
    } finally { window.Path2D = path; }
    expect(el.exportData('png').startsWith('data:image/png;base64,')).to.equal(true);
    el.style.display = 'none';
    expect(await failure(el.snapshotPng({ width: 100, height: 100 }))).to.equal('InvalidStateError');
    el.style.display = '';
    const pending = failure(el.snapshotPng());
    el.remove();
    expect(await pending).to.equal('InvalidStateError');
    expect(await failure(el.snapshotPng())).to.equal('InvalidStateError');
  });
});

describe('lr-histogram builtin renderer PNG export', () => {
  it('delegates exportData("png") and snapshotPng() to its SVG plot', async () => {
    await import('../../lr-histogram.js');
    const el = await fixture<LyraHistogram>(
      html`<lr-histogram renderer="builtin" style="inline-size:300px;--lr-chart-color-1:rgb(225, 21, 64)" .values=${[1, 2, 2, 3]}></lr-histogram>`);
    await el.updateComplete;
    const plot = el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart')!;
    await settled(plot);
    const sized = await imagePixels(await el.snapshotPng({ width: 200, height: 120 }));
    expect([sized.width, sized.height]).to.deep.equal([200, 120]);
    expect(contains(sized, 225, 21, 64)).to.equal(true);
    expect(el.exportData('png').startsWith('data:image/png;base64,')).to.equal(true);
    const pending = failure(el.snapshotPng());
    el.remove();
    expect(await pending).to.equal('InvalidStateError');
  });
});

it('rejects a blank snapshot background and exports the next image with its requested fill', async () => {
  const el = await chart();
  expect(await failure(el.snapshotPng({ background: '   ' }))).to.equal('RangeError');
  const image = await imagePixels(await el.snapshotPng({ background: '#ff00ff', width: 120, height: 60 }));
  expect(pixel(image, 0, 0)).to.deep.equal([255, 0, 255, 255]);
});

it('flushes a pending canvas stream append before compositing snapshotPng()', async () => {
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart
    type="line"
    renderer="canvas"
    style="inline-size:320px;block-size:180px"
    .labels=${['a', 'b', 'c', 'd']}
    .datasets=${[{ label: 'S', data: [100, 0, 0, 0], color: '#ff0000' }]}
  ></lr-lite-chart>`);
  await waitUntil(() => (el.shadowRoot!.querySelector('canvas')?.width ?? 0) > 0);
  const before = await el.snapshotPng();
  el.appendData('e', [100], 10);
  const after = await el.snapshotPng();
  expect(after === before).to.equal(false);
});
