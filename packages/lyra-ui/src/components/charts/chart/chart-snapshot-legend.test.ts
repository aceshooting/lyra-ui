import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-bar-chart.js';
import '../../lr-box-plot.js';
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
