import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { forcedColorsMatchMedia } from '../../../../test/chart-forced-colors-media.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import type { LiteChartCanvasGeometry } from './lite-chart-canvas-fast.js';

const RED = 'rgb(220, 0, 0)';
const BLUE = 'rgb(0, 0, 220)';
const LIME = 'rgb(0, 255, 0)';

async function mount(properties: Partial<LyraLiteChart>, style = ''): Promise<LyraLiteChart> {
  const host = await fixture<HTMLElement>(html`<div></div>`);
  const el = document.createElement('lr-lite-chart') as LyraLiteChart;
  el.setAttribute('style', `inline-size: 320px; block-size: 200px; ${style}`);
  Object.assign(el, properties);
  host.append(el);
  await waitUntil(() => (el as unknown as { plotWidth: number }).plotWidth > 0);
  await el.updateComplete;
  return el;
}
const svgOf = (el: LyraLiteChart) => el.shadowRoot!.querySelector('svg')!;
const canvasOf = (el: LyraLiteChart) => el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="plot-canvas"]');
const geometryOf = (el: LyraLiteChart) => (el as unknown as { canvasCtrl: { geometry: LiteChartCanvasGeometry } }).canvasCtrl.geometry;

/** Plot coordinates of every painted pixel that `match` accepts. */
async function pixels(el: LyraLiteChart, match: (r: number, g: number, b: number) => boolean): Promise<[number, number][]> {
  const read = (accept: typeof match): [number, number][] => {
    const canvas = canvasOf(el);
    if (!canvas?.width) return [];
    const { data, width } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    const scale = canvas.width / geometryOf(el).width;
    const found: [number, number][] = [];
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]! > 100 && accept(data[i]!, data[i + 1]!, data[i + 2]!)) found.push([((i / 4) % width) / scale, Math.floor(i / 4 / width) / scale]);
    }
    return found;
  };
  await waitUntil(() => read(() => true).length > 0, 'nothing was painted');
  return read(match);
}

function click(el: LyraLiteChart, x: number, y: number): [number, number] | undefined {
  let hit: [number, number] | undefined;
  el.addEventListener('lr-datum-activate', event => { hit = [event.detail.datasetIndex, event.detail.index]; }, { once: true });
  const box = svgOf(el).getBoundingClientRect();
  const { width, height } = geometryOf(el);
  svgOf(el).dispatchEvent(new MouseEvent('click', {
    bubbles: true, clientX: box.left + (x / width) * box.width, clientY: box.top + (y / height) * box.height,
  }));
  return hit;
}

describe('lr-lite-chart canvas marks', () => {
  for (const [name, properties] of [
    ['grouped', {}],
    ['reversed', { reverseCategories: true }],
    ['stacked', { stacked: true }],
    ['edge-aligned', { categoryAlignment: 'edge', maxBarWidth: 8 }],
  ] as [string, Partial<LyraLiteChart>][]) {
    it(`paints and activates ${name} bars where the SVG bars are`, async () => {
      const el = await mount({
        type: 'bar', renderer: 'svg', labels: ['A', 'B'], ...properties,
        datasets: [{ label: 'One', data: [10, 10], color: RED }, { label: 'Two', data: [10, 10], color: BLUE }],
      }, '--lr-lite-chart-plot-padding-inline: 30px');
      const bars = [...svgOf(el).querySelectorAll<SVGGraphicsElement>('[part~="bar"]')].map(bar => {
        const { x, y, width, height } = bar.getBBox();
        return { center: [x + width / 2, y + height / 2] as const, id: [Number(bar.dataset['datasetIndex']), Number(bar.dataset['index'])] };
      });
      expect(bars.length).to.equal(4);
      el.renderer = 'canvas';
      await el.updateComplete;
      const red = await pixels(el, (r, _g, b) => r > 150 && b < 60);
      const blue = await pixels(el, (r, _g, b) => b > 150 && r < 60);
      for (const { center: [x, y], id } of bars) {
        const near = (id[0] ? blue : red).some(([px, py]) => Math.abs(px - x) <= 2 && Math.abs(py - y) <= 2);
        expect(near, `bar ${id.join()} is painted at its center`).to.equal(true);
        expect(click(el, x, y)).to.deep.equal(id);
      }
    });
  }

  it('keeps category colors and the selection when a pixel column holds several bars', async () => {
    const el = await mount({
      type: 'bar', renderer: 'canvas', selectedIndices: [0], labels: Array.from({ length: 2000 }, (_, i) => String(i)),
      datasets: [{ label: 'One', data: Array<number>(2000).fill(5), color: BLUE, colors: Array<string>(2000).fill(RED) }],
    }, `--lr-lite-chart-selected-outline-color: ${LIME}`);
    expect((await pixels(el, (r, _g, b) => r > 150 && b < 60)).length).to.be.greaterThan(1000);
    expect((await pixels(el, (r, _g, b) => b > 150 && r < 60)).length).to.equal(0);
    expect((await pixels(el, (r, g) => g > 100 && g > r)).length).to.be.greaterThan(0);
  });

  it('gives dense tiny bars their minimum height away from the baseline, and zeros none', async () => {
    const el = await mount({
      type: 'bar', renderer: 'canvas', minBarHeight: 8, labels: Array.from({ length: 4000 }, (_, i) => String(i)),
      datasets: [{ label: 'One', color: RED, data: Array.from({ length: 4000 }, (_, i) => i < 1000 ? 0 : i < 2000 ? 0.01 : i < 3000 ? -0.01 : i % 2 ? 100 : -100) }],
    });
    const painted = await pixels(el, r => r > 100);
    const { plotX, plotY, plotW, plotH, lo, hi } = geometryOf(el);
    const baseline = plotY + plotH * hi / (hi - lo);
    const offsets = (quarter: number) => painted
      .filter(([x]) => x > plotX + plotW * quarter / 4 + 3 && x < plotX + plotW * (quarter + 1) / 4 - 3).map(([, y]) => y - baseline);
    expect(offsets(0).length).to.equal(0);
    expect(Math.min(...offsets(1))).to.be.closeTo(-8, 1.5);
    expect(Math.max(...offsets(1))).to.be.lessThan(1);
    expect(Math.min(...offsets(2))).to.be.greaterThan(-1.5);
    expect(Math.max(...offsets(2))).to.be.closeTo(7, 1.5);
  });

  it('tells bar series apart by texture in forced colors', async () => {
    const original = window.matchMedia;
    window.matchMedia = forcedColorsMatchMedia(original);
    try {
      const el = await mount({
        type: 'bar', renderer: 'canvas', labels: ['A'],
        datasets: [{ label: 'One', data: [10], color: RED }, { label: 'Two', data: [10], color: BLUE }],
      }, `--lr-color-surface: ${LIME}`);
      const texture = await pixels(el, (r, g, b) => g > 200 && r < 60 && b < 60);
      const { plotX, plotW } = geometryOf(el);
      expect(texture.length).to.be.greaterThan(0);
      expect(texture.every(([x]) => x > plotX + plotW / 2 - 1), 'only the second series has lines').to.equal(true);
    } finally {
      window.matchMedia = original;
    }
  });

  it('activates by key what the pointer or the arrow keys last reached, in every series', async () => {
    const el = await mount({
      type: 'line', renderer: 'canvas', labels: ['A', 'B', 'C'],
      datasets: [{ label: 'One', data: [1, 2, 3] }, { label: 'Two', data: [3, null, 1] }],
    });
    await pixels(el, () => true);
    const activated: string[] = [];
    el.addEventListener('lr-datum-activate', event => activated.push(`${event.detail.datasetIndex}:${event.detail.index}`));
    const press = (...keys: string[]) => {
      activated.length = 0;
      for (const key of keys) svgOf(el).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      return activated.join();
    };
    const { plotX, plotY, plotW, plotH, lo, hi, width, height } = geometryOf(el);
    const at = (fraction: number, value: number) => [plotX + plotW * fraction, plotY + plotH * (1 - (value - lo) / (hi - lo))] as const;
    expect(press('Home', 'ArrowDown', 'Enter')).to.equal('1:0');
    expect(press('ArrowDown', 'Enter'), 'the last series').to.equal('1:0');
    expect(press('ArrowUp', 'Enter')).to.equal('0:0');
    expect(press('ArrowDown', 'ArrowRight', 'Enter'), 'a gap leads to a series with a value').to.equal('0:1');
    expect(click(el, ...at(1, 1))).to.deep.equal([1, 2]);
    expect(press('Enter')).to.equal('1:2');
    const box = svgOf(el).getBoundingClientRect();
    const [x, y] = at(0, 3);
    svgOf(el).dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, clientX: box.left + (x / width) * box.width, clientY: box.top + (y / height) * box.height,
    }));
    expect(press('Enter')).to.equal('1:0');
  });

  for (const change of ['resize', 'fewer categories', 'new scatter coordinates']) {
    it(`keeps the crosshair over the mark Enter activates after ${change}`, async () => {
      const scatter = change === 'new scatter coordinates';
      const series = (x: number) => [{ label: 'One', data: [], points: [{ x: 0, y: 1 }, { x, y: 2 }, { x: 10, y: 3 }] }];
      const el = await mount({
        type: scatter ? 'scatter' : 'line', renderer: 'canvas',
        labels: scatter ? [] : ['A', 'B', 'C'],
        datasets: scatter ? series(2) : [{ label: 'One', data: [1, 2, 3] }],
      }, 'inline-size: 480px');
      const svg = svgOf(el);
      const hair = el.shadowRoot!.querySelector<HTMLElement>('[part="canvas-crosshair"]')!;
      const position = () => hair.getBoundingClientRect().left - svg.getBoundingClientRect().left;
      const activated: number[] = [];
      el.addEventListener('lr-datum-activate', event => activated.push(event.detail.index));
      await focusByKeyboard(svg);
      await sendKeys({ press: 'Home' });
      await sendKeys({ press: 'ArrowRight' });
      expect(hair.hidden).to.equal(false);
      const original = position();
      if (change === 'resize') {
        el.style.inlineSize = '320px';
        await waitUntil(() => svg.viewBox.baseVal.width === 320);
      } else if (scatter) {
        el.datasets = series(8);
      } else {
        el.labels = ['A', 'B'];
        el.datasets = [{ label: 'One', data: [1, 2] }];
      }
      await el.updateComplete;
      await sendKeys({ press: 'Enter' });
      expect(activated).to.deep.equal([1]);
      const updated = position();
      await sendKeys({ press: 'Home' });
      await sendKeys({ press: 'ArrowRight' });
      expect(Math.abs(position() - original)).to.be.greaterThan(30);
      expect(updated).to.be.closeTo(position(), 1);
    });
  }

  it('clears the canvas crosshair when the data is emptied', async () => {
    const el = await mount({
      type: 'line', renderer: 'canvas', labels: ['A', 'B'], datasets: [{ label: 'One', data: [1, 2] }],
    });
    const hair = () => el.shadowRoot!.querySelector<HTMLElement>('[part="canvas-crosshair"]');
    await focusByKeyboard(svgOf(el));
    await sendKeys({ press: 'End' });
    expect(hair()?.hidden).to.equal(false);
    el.labels = [];
    el.datasets = [];
    await el.updateComplete;
    expect(hair()?.hidden ?? true).to.equal(true);
  });

  it('shares the active category with the charts of its sync group', async () => {
    const labels = Array.from({ length: 1500 }, (_, i) => `c${i}`);
    const make = (renderer: 'canvas' | 'svg', order: string[]) => mount({
      type: 'line', renderer, syncGroup: 'canvas-sync', labels: order,
      datasets: [{ label: renderer, data: order.map((_, i) => i) }],
    });
    const source = await make('canvas', labels);
    const peers = [await make('canvas', [...labels].reverse()), await make('svg', labels.slice(-3))];
    await waitUntil(() => [source, ...peers].every(el => (el as unknown as { chartSync: { enabled: boolean } }).chartSync.enabled));
    await Promise.all([source, ...peers].map(el => el.updateComplete));
    await pixels(source, () => true);
    const hair = (el: LyraLiteChart) => el.shadowRoot!.querySelector<HTMLElement>('[part="sync-crosshair"]');
    const position = (el: LyraLiteChart) => hair(el)!.getBoundingClientRect().left - svgOf(el).getBoundingClientRect().left;
    svgOf(source).dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await waitUntil(() => [source, ...peers].every(el => hair(el)?.getClientRects().length), 'every chart shows the category');
    const { plotX, plotW } = geometryOf(source);
    expect(position(source)).to.be.closeTo(plotX + plotW, 2);
    expect(position(peers[0]!)).to.be.closeTo(geometryOf(peers[0]!).plotX, 2);
    expect(peers[0]!.shadowRoot!.querySelector('[part="sync-tooltip"]')!.textContent).to.contain('c1499');
    expect(source.shadowRoot!.querySelector<HTMLElement>('[part="canvas-crosshair"]')!.hidden, 'one crosshair').to.equal(true);
    svgOf(source).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await waitUntil(() => [source, ...peers].every(el => !hair(el)?.getClientRects().length), 'cleared');
  });

  it('finds a scatter point at its new place after only the labels changed', async () => {
    const el = await mount({ type: 'scatter', renderer: 'canvas', labels: ['0', '2', '8', '10'], datasets: [{ label: 'One', data: [1, 1, 1, 1] }] });
    await pixels(el, () => true);
    const at = (value: number) => {
      const { plotX, plotW, plotY, plotH, xDomain } = geometryOf(el);
      return click(el, plotX + plotW * (value - xDomain!.lo) / (xDomain!.hi - xDomain!.lo), plotY + plotH / 2);
    };
    expect(at(2)).to.deep.equal([0, 1]);
    el.labels = ['0', '8', '2', '10'];
    await el.updateComplete;
    expect(at(2)).to.deep.equal([0, 2]);
  });

  for (const type of ['scatter', 'line'] as const) {
    it(`spreads ${type} values over a domain wider than the largest number`, async () => {
      const values = [-Number.MAX_VALUE, 0, Number.MAX_VALUE];
      const el = await mount({
        type, renderer: 'canvas', withoutZeroBaseline: true, labels: ['a', 'b', 'c'],
        datasets: [{ label: 'One', color: RED, data: values, ...(type === 'scatter' ? { points: values.map(value => ({ x: value, y: value })) } : {}) }],
      });
      const painted = await pixels(el, r => r > 150);
      const { plotX, plotY, plotW, plotH } = geometryOf(el);
      for (const fraction of [0, 0.5, 1]) {
        const near = painted.some(([x, y]) => Math.abs(x - plotX - plotW * fraction) < 6 && Math.abs(y - plotY - plotH * (1 - fraction)) < 6);
        expect(near, `value at ${fraction}`).to.equal(true);
      }
    });
  }

  it('draws SVG marks when the browser gives no 2D context', async () => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      return this.getAttribute('part') === 'plot-canvas' ? null : Reflect.apply(original, this, args);
    } as typeof original;
    try {
      const el = await mount({ type: 'line', renderer: 'canvas', labels: ['a', 'b'], datasets: [{ label: 'One', data: [1, 2] }] });
      await waitUntil(() => canvasOf(el) === null && svgOf(el).querySelectorAll('[part~="point"]').length === 2, 'no SVG marks');
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
    }
  });
});
