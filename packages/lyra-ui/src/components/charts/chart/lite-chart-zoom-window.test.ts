import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { forcedColorsMatchMedia } from '../../../../test/chart-forced-colors-media.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart, LyraLiteChartZoomDetail } from './lite-chart.class.js';

const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon 2', 'Tue 2', 'Wed 2'];
const datasets = [{ label: 'Intake', data: [4, 6, 3, 9, 30, 7, 5, 6, 4, 2] }];

const root = (chart: LyraLiteChart): ShadowRoot => chart.shadowRoot!;
const pointIndexes = (chart: LyraLiteChart): number[] =>
  [...new Set([...root(chart).querySelectorAll('[part="point"]')].map(node => Number(node.getAttribute('data-index'))))];
const part = (chart: LyraLiteChart, name: string): HTMLElement | null => root(chart).querySelector<HTMLElement>(`[part~="${name}"]`);
const range = (chart: LyraLiteChart) => chart.xRange ? { startIndex: chart.xRange.startIndex, endIndex: chart.xRange.endIndex } : null;

function centerOfIndex(chart: LyraLiteChart, index: number): [number, number] {
  const point = root(chart).querySelector(`[part="point"][data-dataset-index="0"][data-index="${index}"]`)!;
  const rect = point.getBoundingClientRect();
  return [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)];
}

async function lineChart(template = html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
  .labels=${labels} .datasets=${datasets}></lr-lite-chart>`): Promise<LyraLiteChart> {
  const chart = await fixture<LyraLiteChart>(template);
  await waitUntil(() => pointIndexes(chart).length > 0);
  await chart.updateComplete;
  return chart;
}

function recorder(chart: LyraLiteChart): LyraLiteChartZoomDetail[] {
  const details: LyraLiteChartZoomDetail[] = [];
  chart.addEventListener('lr-zoom', event => details.push((event as CustomEvent<LyraLiteChartZoomDetail>).detail));
  return details;
}

describe('lr-lite-chart zoom window', () => {
  describe('defaultWindow', () => {
    it('opens on the default window and returns to it on reset, Escape and double-click', async () => {
      const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .defaultWindow=${{ last: 3 }}></lr-lite-chart>`);
      const details = recorder(chart);
      expect(pointIndexes(chart)).to.deep.equal([7, 8, 9]);
      expect(chart.xRange).to.equal(null);
      // The default window is the resting view, so there is nothing to reset yet.
      expect(part(chart, 'reset-zoom-button') === null).to.equal(true);
      expect(part(chart, 'zoom-range')?.textContent?.trim()).to.equal('Showing Mon 2 to Wed 2');

      chart.xRange = { startIndex: 1, endIndex: 4 };
      await chart.updateComplete;
      expect(pointIndexes(chart)).to.deep.equal([1, 2, 3, 4]);
      chart.resetZoom();
      await chart.updateComplete;
      expect(details.at(-1)).to.deep.equal({ zoomed: true, range: { startIndex: 7, endIndex: 9 } });
      expect(chart.xRange).to.equal(null);
      expect(pointIndexes(chart)).to.deep.equal([7, 8, 9]);
      await waitUntil(() => sinkTexts().includes('Showing Mon 2 to Wed 2'));

      chart.xRange = { startIndex: 0, endIndex: 9 };
      await chart.updateComplete;
      // An explicit full window is a real departure from a narrower default.
      expect(pointIndexes(chart).length).to.equal(10);
      const button = part(chart, 'reset-zoom-button')!;
      await focusByKeyboard(button);
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => chart.xRange === null);
      expect(pointIndexes(chart)).to.deep.equal([7, 8, 9]);

      chart.xRange = { startIndex: 2, endIndex: 5 };
      await chart.updateComplete;
      root(chart).querySelector('svg')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }));
      await chart.updateComplete;
      expect(chart.xRange).to.equal(null);
    });

    it('accepts a fixed default range and ignores a blank or invalid one', async () => {
      const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .defaultWindow=${{ startIndex: 2, endIndex: 4 }}></lr-lite-chart>`);
      expect(pointIndexes(chart)).to.deep.equal([2, 3, 4]);
      chart.defaultWindow = { last: Number.NaN };
      await chart.updateComplete;
      expect(pointIndexes(chart).length).to.equal(10);
      chart.defaultWindow = { last: 40 };
      await chart.updateComplete;
      expect(pointIndexes(chart).length).to.equal(10);
      chart.defaultWindow = null;
      await chart.updateComplete;
      expect(pointIndexes(chart).length).to.equal(10);
    });

    it('slides a last-N default window with appended data', async () => {
      const chart = await lineChart(html`<lr-lite-chart type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .defaultWindow=${{ last: 3 }}></lr-lite-chart>`);
      chart.appendData('Thu 2', [8]);
      await chart.updateComplete;
      expect(pointIndexes(chart)).to.deep.equal([8, 9, 10]);
    });
  });

  describe('followLatest', () => {
    it('slides a window that touches the newest category and keeps others in place', async () => {
      const chart = await lineChart(html`<lr-lite-chart zoomable follow-latest type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 6, endIndex: 9 }}></lr-lite-chart>`);
      const details = recorder(chart);
      chart.appendData('Thu 2', [8]);
      await chart.updateComplete;
      expect(range(chart)).to.deep.equal({ startIndex: 7, endIndex: 10 });
      expect(pointIndexes(chart)).to.deep.equal([7, 8, 9, 10]);
      // Assigning longer arrays slides the same way as appendData().
      chart.labels = [...chart.labels, 'Fri 2', 'Sat 2'];
      chart.datasets = [{ label: 'Intake', data: [...chart.datasets[0]!.data, 1, 2] }];
      await chart.updateComplete;
      expect(range(chart)).to.deep.equal({ startIndex: 9, endIndex: 12 });
      // A following window moves silently, like a programmatic write.
      expect(details.length).to.equal(0);

      chart.xRange = { startIndex: 2, endIndex: 4 };
      await chart.updateComplete;
      chart.appendData('Sun 2', [3]);
      await chart.updateComplete;
      expect(range(chart)).to.deep.equal({ startIndex: 2, endIndex: 4 });
    });

    it('keeps a window on its categories while a rolling appendData() drops the oldest', async () => {
      const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 2, endIndex: 4 }}></lr-lite-chart>`);
      chart.appendData('Thu 2', [8], 10);
      await chart.updateComplete;
      expect(range(chart)).to.deep.equal({ startIndex: 1, endIndex: 3 });
      expect(chart.labels[1]).to.equal('Wed');
      // With follow-latest, a window at the newest category stays there as the buffer rolls.
      chart.followLatest = true;
      chart.xRange = { startIndex: 7, endIndex: 9 };
      await chart.updateComplete;
      chart.appendData('Fri 2', [1], 10);
      await chart.updateComplete;
      expect(range(chart)).to.deep.equal({ startIndex: 7, endIndex: 9 });
      expect(chart.labels[9]).to.equal('Fri 2');
    });

    it('does not slide without follow-latest', async () => {
      const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 6, endIndex: 9 }}></lr-lite-chart>`);
      chart.appendData('Thu 2', [8]);
      await chart.updateComplete;
      expect(range(chart)).to.deep.equal({ startIndex: 6, endIndex: 9 });
    });
  });

  describe('panning and stepping', () => {
    it('pans the window with Shift+drag and announces the result once', async () => {
      const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 2, endIndex: 5 }}></lr-lite-chart>`);
      const details = recorder(chart);
      const [x0, y] = centerOfIndex(chart, 4);
      const [x1] = centerOfIndex(chart, 2);
      try {
        await sendMouse({ type: 'move', position: [x0, y] });
        await sendKeys({ down: 'Shift' });
        await sendMouse({ type: 'down' });
        await sendMouse({ type: 'move', position: [Math.round((x0 + x1) / 2), y] });
        await sendMouse({ type: 'move', position: [x1, y] });
        await sendMouse({ type: 'up' });
      } finally {
        await sendKeys({ up: 'Shift' });
        await resetMouse();
      }
      await chart.updateComplete;
      // Dragging the content left by two categories reveals two later ones.
      expect(range(chart)).to.deep.equal({ startIndex: 4, endIndex: 7 });
      expect(details.at(-1)).to.deep.equal({ zoomed: true, range: { startIndex: 4, endIndex: 7 } });
      expect(root(chart).querySelector('[part="zoom-selection"]') === null).to.equal(true);
      await waitUntil(() => sinkTexts().includes('Showing Fri to Mon 2'));
    });

    it('follows the pointer and the arrows when categories are reversed', async () => {
      const chart = await lineChart(html`<lr-lite-chart zoomable reverse-categories type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 2, endIndex: 5 }}></lr-lite-chart>`);
      const [x0, y] = centerOfIndex(chart, 4);
      const [x1] = centerOfIndex(chart, 2);
      try {
        await sendMouse({ type: 'move', position: [x0, y] });
        await sendKeys({ down: 'Shift' });
        await sendMouse({ type: 'down' });
        await sendMouse({ type: 'move', position: [Math.round((x0 + x1) / 2), y] });
        await sendMouse({ type: 'move', position: [x1, y] });
        await sendMouse({ type: 'up' });
      } finally {
        await sendKeys({ up: 'Shift' });
        await resetMouse();
      }
      await waitUntil(() => range(chart)?.startIndex === 4);
      expect(range(chart)).to.deep.equal({ startIndex: 4, endIndex: 7 });
      await chart.updateComplete;
      await focusByKeyboard(root(chart).querySelector<SVGElement>('[part="point"][data-index="7"]')!);
      await sendKeys({ press: 'ArrowLeft' });
      await waitUntil(() => range(chart)?.startIndex === 5);
      expect(range(chart)).to.deep.equal({ startIndex: 5, endIndex: 8 });
      await waitUntil(() => root(chart).activeElement?.getAttribute('data-index') === '8');
      await sendKeys({ press: 'Shift+End' });
      await sendKeys({ press: 'Shift+End' });
      await sendKeys({ press: 'Shift+ArrowRight' });
      await waitUntil(() => sinkTexts().some(value => value.includes('Mon 2') && value.includes('Tue 2')));
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => range(chart)?.endIndex === 8 && range(chart)?.startIndex === 7);
    });

    it('pans past the window edge with the arrows and Home/End from a focused mark', async () => {
      const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 2, endIndex: 5 }}></lr-lite-chart>`);
      const details = recorder(chart);
      const last = root(chart).querySelector<SVGElement>('[part="point"][data-index="5"]')!;
      await focusByKeyboard(last);
      await sendKeys({ press: 'ArrowRight' });
      await waitUntil(() => range(chart)?.startIndex === 3);
      expect(range(chart)).to.deep.equal({ startIndex: 3, endIndex: 6 });
      await waitUntil(() => root(chart).activeElement?.getAttribute('data-index') === '6');
      await sendKeys({ press: 'End' });
      await waitUntil(() => range(chart)?.endIndex === 9);
      expect(range(chart)).to.deep.equal({ startIndex: 6, endIndex: 9 });
      await waitUntil(() => root(chart).activeElement?.getAttribute('data-index') === '9');
      // Home first moves to the first visible mark, then pans to the start of the data.
      await sendKeys({ press: 'Home' });
      await waitUntil(() => root(chart).activeElement?.getAttribute('data-index') === '6');
      expect(range(chart)).to.deep.equal({ startIndex: 6, endIndex: 9 });
      await sendKeys({ press: 'Home' });
      await waitUntil(() => range(chart)?.startIndex === 0);
      expect(range(chart)).to.deep.equal({ startIndex: 0, endIndex: 3 });
      await waitUntil(() => root(chart).activeElement?.getAttribute('data-index') === '0');
      await sendKeys({ press: 'ArrowLeft' });
      expect(range(chart)).to.deep.equal({ startIndex: 0, endIndex: 3 });
      expect(details.length).to.equal(3);
      await waitUntil(() => sinkTexts().includes('Showing Mon to Thu'));
    });

    it('leaves edge arrows alone while unzoomed or not zoomable', async () => {
      const chart = await lineChart(html`<lr-lite-chart type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 2, endIndex: 5 }}></lr-lite-chart>`);
      const last = root(chart).querySelector<SVGElement>('[part="point"][data-index="5"]')!;
      await focusByKeyboard(last);
      await sendKeys({ press: 'ArrowRight' });
      await sendKeys({ press: '-' });
      await chart.updateComplete;
      expect(range(chart)).to.deep.equal({ startIndex: 2, endIndex: 5 });
    });

    it('widens with minus and narrows with plus around the window or the focused mark', async () => {
      const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 3, endIndex: 4 }}></lr-lite-chart>`);
      const details = recorder(chart);
      const point = root(chart).querySelector<SVGElement>('[part="point"][data-index="3"]')!;
      await focusByKeyboard(point);
      await sendKeys({ press: '-' });
      await waitUntil(() => details.length === 1);
      expect(range(chart)).to.deep.equal({ startIndex: 2, endIndex: 5 });
      await sendKeys({ press: '-' });
      await waitUntil(() => details.length === 2);
      expect(range(chart)).to.deep.equal({ startIndex: 0, endIndex: 7 });
      await sendKeys({ press: '-' });
      await waitUntil(() => details.length === 3);
      expect(details[2]).to.deep.equal({ zoomed: false });
      expect(chart.xRange).to.equal(null);
      // Fully zoomed out, minus has nowhere to go.
      await sendKeys({ press: '-' });
      await chart.updateComplete;
      expect(details.length).to.equal(3);
      const focused = root(chart).activeElement?.getAttribute('data-index');
      await sendKeys({ press: '+' });
      await waitUntil(() => details.length === 4);
      const narrowed = range(chart)!;
      expect(narrowed.endIndex - narrowed.startIndex + 1).to.equal(5);
      expect(Number(focused)).to.be.within(narrowed.startIndex, narrowed.endIndex);
    });
  });

  describe('window resolution', () => {
    it('samples a short window from the full data while the overview buckets the whole range', async () => {
      const count = 5000;
      const many = Array.from({ length: count }, (_, i) => `C${i}`);
      const series = [
        { label: 'A', data: many.map((_, i) => Math.sin(i / 50) * 10 + (i % 7)) },
        { label: 'B', data: many.map((_, i) => Math.cos(i / 70) * 8 + (i % 5)) },
      ];
      const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart zoomable with-overview type="line" style="width:600px" height="16rem"
        .labels=${many} .datasets=${series}></lr-lite-chart>`);
      await waitUntil(() => pointIndexes(chart).length > 0);
      // The whole range is downsampled to the plot's budget.
      expect(pointIndexes(chart).length).to.be.lessThan(1000);
      chart.xRange = { startIndex: count - 100, endIndex: count - 1 };
      await chart.updateComplete;
      await waitUntil(() => pointIndexes(chart).length === 100);
      expect(pointIndexes(chart)).to.deep.equal(Array.from({ length: 100 }, (_, i) => count - 100 + i));
      await waitUntil(() => root(chart).querySelectorAll('[part="table"] tbody tr').length === 100);
      const rows = [...root(chart).querySelectorAll('[part="table"] tbody tr')].map(row => row.querySelector('th, td')?.textContent?.trim());
      expect(rows[0]).to.equal(`C${count - 100}`);
      expect(rows[99]).to.equal(`C${count - 1}`);
      // The overview still spans every category, in at most 256 min/max buckets per series.
      const track = part(chart, 'overview-track')!;
      expect(track.getAttribute('viewBox')).to.equal(`0 0 ${count} 100`);
      const lines = [...root(chart).querySelectorAll('[part="overview-line"]')];
      expect(lines.length).to.equal(2);
      for (const line of lines) {
        const xs = [...(line.getAttribute('d') ?? '').matchAll(/[ML](-?[\d.]+) /g)].map(match => Number(match[1]));
        expect(new Set(xs).size).to.be.at.most(256);
        expect(Math.min(...xs)).to.be.lessThan(count / 100);
        expect(Math.max(...xs)).to.be.greaterThan(count - count / 100);
      }
    });
  });

  describe('server-side refetch', () => {
    it('lets a host replace the data for the requested window and keep it applied', async () => {
      const coarse = { labels: ['Q1', 'Q2', 'Q3', 'Q4'], data: [10, 20, 30, 40] };
      const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
        .labels=${coarse.labels} .datasets=${[{ label: 'Load', data: coarse.data }]}></lr-lite-chart>`);
      chart.addEventListener('lr-zoom-request', (event) => {
        const detail = (event as CustomEvent<LyraLiteChartZoomDetail>).detail;
        if (!detail.range) return;
        // Splice finer months in for the requested quarters and keep the window on them.
        event.preventDefault();
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
        chart.labels = ['Q1', ...months, 'Q4'].slice(0);
        chart.datasets = [{ label: 'Load', data: [10, 5, 6, 7, 8, 9, 10, 40] }];
        chart.xRange = { startIndex: 1, endIndex: 6 };
      });
      chart.xRange = null;
      await chart.updateComplete;
      const svg = root(chart).querySelector('svg')!;
      const [x0, y] = centerOfIndex(chart, 1);
      const [x1] = centerOfIndex(chart, 2);
      const init = { bubbles: true, composed: true, pointerId: 3, pointerType: 'mouse', isPrimary: true, button: 0, clientY: y };
      svg.dispatchEvent(new PointerEvent('pointerdown', { ...init, clientX: x0 }));
      svg.dispatchEvent(new PointerEvent('pointermove', { ...init, clientX: x1 }));
      svg.dispatchEvent(new PointerEvent('pointerup', { ...init, clientX: x1 }));
      await chart.updateComplete;
      await chart.updateComplete;
      expect(pointIndexes(chart)).to.deep.equal([1, 2, 3, 4, 5, 6]);
      expect(part(chart, 'zoom-range')?.textContent?.trim()).to.equal('Showing Jan to Jun');
    });
  });

  describe('overview', () => {
    const sliders = (chart: LyraLiteChart) => [...root(chart).querySelectorAll<HTMLElement>('[part~="overview"] [role="slider"]')];

    it('renders no overview unless with-overview is set', async () => {
      const chart = await lineChart();
      expect(part(chart, 'overview') === null).to.equal(true);
    });

    it('exposes a start, window and end slider with category value text', async () => {
      const chart = await lineChart(html`<lr-lite-chart with-overview type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 2, endIndex: 5 }}></lr-lite-chart>`);
      const [start, band, end] = sliders(chart);
      expect([start, band, end].map(slider => slider!.getAttribute('aria-label'))).to.deep.equal(['Window start', 'Visible window', 'Window end']);
      expect(start!.getAttribute('aria-valuetext')).to.equal('Wed');
      expect(start!.getAttribute('aria-valuenow')).to.equal('2');
      expect(start!.getAttribute('aria-valuemax')).to.equal('4');
      expect(end!.getAttribute('aria-valuetext')).to.equal('Sat');
      expect(end!.getAttribute('aria-valuemin')).to.equal('3');
      expect(band!.getAttribute('aria-valuetext')).to.equal('Showing Wed to Sat');
      expect(band!.getAttribute('aria-valuemax')).to.equal('6');
      expect(part(chart, 'overview-line') === null).to.equal(false);
      // The window covers its share of the track, and the handles hold the hit-area floor.
      const track = part(chart, 'overview')!.getBoundingClientRect();
      const box = band!.getBoundingClientRect();
      expect((box.left - track.left) / track.width).to.be.closeTo(0.2, 0.02);
      expect(box.width / track.width).to.be.closeTo(0.4, 0.02);
      for (const handle of [start!, end!]) {
        const rect = handle.getBoundingClientRect();
        expect(rect.width).to.be.at.least(24);
        expect(rect.height).to.be.at.least(24);
      }
      await expect(chart).to.be.accessible();
    });

    it('moves the handles and pans the window from the keyboard, emitting lr-zoom', async () => {
      const chart = await lineChart(html`<lr-lite-chart with-overview type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
      const details = recorder(chart);
      const [start, band, end] = sliders(chart);
      await focusByKeyboard(start!);
      await sendKeys({ press: 'ArrowRight' });
      await waitUntil(() => details.length === 1);
      expect(details[0]).to.deep.equal({ zoomed: true, range: { startIndex: 1, endIndex: 9 } });
      await focusByKeyboard(end!);
      await sendKeys({ press: 'Home' });
      await waitUntil(() => details.length === 2);
      expect(range(chart)).to.deep.equal({ startIndex: 1, endIndex: 2 });
      await sendKeys({ press: 'PageUp' });
      await waitUntil(() => details.length === 3);
      expect(range(chart)).to.deep.equal({ startIndex: 1, endIndex: 3 });
      await focusByKeyboard(band!);
      await sendKeys({ press: 'ArrowRight' });
      await waitUntil(() => details.length === 4);
      expect(range(chart)).to.deep.equal({ startIndex: 2, endIndex: 4 });
      await sendKeys({ press: 'End' });
      await waitUntil(() => details.length === 5);
      expect(range(chart)).to.deep.equal({ startIndex: 7, endIndex: 9 });
      expect(root(chart).activeElement === band).to.equal(true);
      expect(band!.getAttribute('aria-valuetext')).to.equal('Showing Mon 2 to Wed 2');
      await sendKeys({ press: 'ArrowLeft' });
      await waitUntil(() => details.length === 6);
      expect(range(chart)).to.deep.equal({ startIndex: 6, endIndex: 8 });
      // Without zoomable the plot gestures stay off, but the strip's reset still applies.
      expect(part(chart, 'reset-zoom-button') === null).to.equal(false);
    });

    it('drags a handle and the window with the pointer', async () => {
      const chart = await lineChart(html`<lr-lite-chart with-overview type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 2, endIndex: 5 }}></lr-lite-chart>`);
      const details = recorder(chart);
      const track = part(chart, 'overview')!.getBoundingClientRect();
      const y = Math.round(track.top + track.height / 2);
      const at = (fraction: number) => Math.round(track.left + track.width * fraction);
      try {
        await sendMouse({ type: 'move', position: [at(0.6), y] });
        await sendMouse({ type: 'down' });
        await sendMouse({ type: 'move', position: [at(0.75), y] });
        await sendMouse({ type: 'move', position: [at(0.8), y] });
        await sendMouse({ type: 'up' });
      } finally {
        await resetMouse();
      }
      await waitUntil(() => range(chart)?.endIndex === 7);
      expect(range(chart)).to.deep.equal({ startIndex: 2, endIndex: 7 });
      try {
        await sendMouse({ type: 'move', position: [at(0.45), y] });
        await sendMouse({ type: 'down' });
        await sendMouse({ type: 'move', position: [at(0.5), y] });
        await sendMouse({ type: 'move', position: [at(0.65), y] });
        await sendMouse({ type: 'up' });
      } finally {
        await resetMouse();
      }
      await waitUntil(() => range(chart)?.startIndex === 4);
      expect(range(chart)).to.deep.equal({ startIndex: 4, endIndex: 9 });
      expect(details.length).to.be.at.least(2);
    });

    it('centres the window on a track press outside it and keeps its width, clamped to the data', async () => {
      const chart = await lineChart(html`<lr-lite-chart with-overview type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 2, endIndex: 5 }}></lr-lite-chart>`);
      const details = recorder(chart);
      const track = part(chart, 'overview')!.getBoundingClientRect();
      const y = Math.round(track.top + track.height / 2);
      const press = async (fraction: number): Promise<void> => {
        try {
          await sendMouse({ type: 'move', position: [Math.round(track.left + track.width * fraction), y] });
          await sendMouse({ type: 'down' });
          await sendMouse({ type: 'up' });
        } finally {
          await resetMouse();
        }
      };
      // Category 7 centres a four-category window at 6..9, the last window the data allows.
      await press(0.75);
      await waitUntil(() => details.length === 1);
      expect(details[0]).to.deep.equal({ zoomed: true, range: { startIndex: 6, endIndex: 9 } });
      expect(range(chart)).to.deep.equal({ startIndex: 6, endIndex: 9 });
      // Category 0 would centre the window before the data starts, so it clamps to 0..3.
      await press(0.05);
      await waitUntil(() => details.length === 2);
      expect(range(chart)).to.deep.equal({ startIndex: 0, endIndex: 3 });
      await chart.updateComplete;
      expect(pointIndexes(chart)).to.deep.equal([0, 1, 2, 3]);
      // Dragging the start handle moves only the start, never past the end.
      const handle = part(chart, 'overview-handle-start')!.getBoundingClientRect();
      try {
        await sendMouse({ type: 'move', position: [Math.round(handle.left + handle.width / 2), y] });
        await sendMouse({ type: 'down' });
        await sendMouse({ type: 'move', position: [Math.round(track.left + track.width * 0.1), y] });
        await sendMouse({ type: 'move', position: [Math.round(track.left + track.width * 0.9), y] });
        await sendMouse({ type: 'up' });
      } finally {
        await resetMouse();
      }
      await waitUntil(() => range(chart)?.startIndex === 2);
      expect(range(chart)).to.deep.equal({ startIndex: 2, endIndex: 3 });
    });

    it('keeps the plot order and visual arrows under RTL', async () => {
      const chart = await lineChart(html`<lr-lite-chart dir="rtl" with-overview type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 2, endIndex: 5 }}></lr-lite-chart>`);
      const [start, band, end] = sliders(chart);
      expect(start!.getBoundingClientRect().left).to.be.lessThan(end!.getBoundingClientRect().left);
      expect(band!.getBoundingClientRect().left).to.be.lessThan(end!.getBoundingClientRect().left);
      expect(centerOfIndex(chart, 2)[0]).to.be.lessThan(centerOfIndex(chart, 5)[0]);
      await focusByKeyboard(band!);
      await sendKeys({ press: 'ArrowRight' });
      await waitUntil(() => range(chart)?.startIndex === 3);
    });

    it('mirrors the strip, its pointer gestures and its arrows with reversed categories', async () => {
      const chart = await lineChart(html`<lr-lite-chart with-overview reverse-categories type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 2, endIndex: 5 }}></lr-lite-chart>`);
      const [start, band, end] = sliders(chart);
      const track = part(chart, 'overview')!.getBoundingClientRect();
      expect(start!.getBoundingClientRect().left).to.be.greaterThan(end!.getBoundingClientRect().left);
      expect((band!.getBoundingClientRect().left - track.left) / track.width).to.be.closeTo(0.4, 0.02);
      const line = root(chart).querySelector<SVGPathElement>('[part="overview-line"]')!;
      const x = (length: number) => line.getPointAtLength(length).matrixTransform(line.getCTM()!).x;
      expect(x(0)).to.be.greaterThan(x(line.getTotalLength()));
      await focusByKeyboard(band!);
      await sendKeys({ press: 'ArrowRight' });
      await waitUntil(() => range(chart)?.startIndex === 1);
      const y = Math.round(track.top + track.height / 2);
      const at = (fraction: number) => Math.round(track.left + track.width * fraction);
      try {
        // A press near the right end shows the first categories; dragging on to the left moves forward.
        await sendMouse({ type: 'move', position: [at(0.97), y] });
        await sendMouse({ type: 'down' });
        await waitUntil(() => range(chart)?.startIndex === 0);
        await sendMouse({ type: 'move', position: [at(0.87), y] });
        await sendMouse({ type: 'move', position: [at(0.77), y] });
        await sendMouse({ type: 'up' });
      } finally {
        await resetMouse();
      }
      await waitUntil(() => range(chart)?.startIndex === 2);
      expect(range(chart)).to.deep.equal({ startIndex: 2, endIndex: 5 });
    });

    it('localizes the slider names and falls back to English', async () => {
      const chart = await lineChart(html`<lr-lite-chart with-overview type="line" style="width:600px" height="16rem"
        .strings=${{ liteChartOverviewStart: 'Début', liteChartOverviewEnd: 'Fin', liteChartOverviewWindow: 'Fenêtre' }}
        .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
      expect(sliders(chart).map(slider => slider.getAttribute('aria-label'))).to.deep.equal(['Début', 'Fenêtre', 'Fin']);
      chart.strings = {};
      await chart.updateComplete;
      expect(sliders(chart).map(slider => slider.getAttribute('aria-label'))).to.deep.equal(['Window start', 'Visible window', 'Window end']);
    });

    it('never animates, paints from its tokens and uses system colors under forced colors', async () => {
      const chart = await lineChart(html`<lr-lite-chart with-overview type="line" height="16rem"
        style="width:600px; --lr-lite-chart-overview-window-fill: rgb(1, 2, 3); --lr-lite-chart-overview-line-color: rgb(4, 5, 6)"
        .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
      const band = part(chart, 'overview-window')!;
      expect(getComputedStyle(band).backgroundColor).to.equal('rgb(1, 2, 3)');
      expect(getComputedStyle(part(chart, 'overview-line')!).stroke).to.equal('rgb(4, 5, 6)');
      for (const name of ['overview-window', 'overview-handle']) {
        expect(getComputedStyle(part(chart, name)!).transitionDuration).to.equal('0s');
      }
      const original = globalThis.matchMedia;
      try {
        globalThis.matchMedia = forcedColorsMatchMedia(original);
        const forced = await lineChart(html`<lr-lite-chart with-overview type="line" style="width:600px" height="16rem"
          .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
        const probe = document.createElement('span');
        probe.style.color = 'Highlight';
        document.body.append(probe);
        const highlight = getComputedStyle(probe).color;
        probe.remove();
        expect(getComputedStyle(part(forced, 'overview-window')!).borderTopColor).to.equal(highlight);
      } finally {
        globalThis.matchMedia = original;
      }
    });

    it('stays off for pie charts', async () => {
      const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart with-overview type="pie" style="width:300px"
        .labels=${['A', 'B', 'C']} .datasets=${[{ label: 'Share', data: [1, 2, 3] }]}></lr-lite-chart>`);
      await waitUntil(() => root(chart).querySelectorAll('[part="slice"]').length === 3);
      expect(part(chart, 'overview') === null).to.equal(true);
    });
  });
});

describe('lr-lite-chart zoom requests', () => {
  const window = { startIndex: 1, endIndex: 3 };
  for (const [name, change, expected] of [
    ['another window', (chart: LyraLiteChart) => { chart.xRange = window; }, window],
    ['another type', (chart: LyraLiteChart) => { chart.type = 'pie'; }, null],
    ['shorter data', (chart: LyraLiteChart) => { chart.labels = labels.slice(0, 2); }, null],
    ['a removed chart', (chart: LyraLiteChart) => { chart.remove(); }, null],
  ] as const) {
    it(`keeps ${name} from a listener and reports no zoom`, async () => {
      const chart = await lineChart();
      const details = recorder(chart);
      chart.addEventListener('lr-zoom-request', () => change(chart));
      root(chart).querySelector('svg')!.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true }));
      expect(range(chart)).to.deep.equal(expected);
      expect(details).to.deep.equal([]);
    });
  }

  it('leaves Escape and resetZoom() alone on a scatter chart', async () => {
    const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
      .labels=${labels} .datasets=${datasets} .defaultWindow=${{ last: 5 }} .xRange=${{ startIndex: 0, endIndex: 2 }}></lr-lite-chart>`);
    chart.type = 'scatter';
    await chart.updateComplete;
    const details = recorder(chart);
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    part(chart, 'base')!.dispatchEvent(escape);
    chart.resetZoom();
    expect(escape.defaultPrevented).to.equal(false);
    expect(details).to.deep.equal([]);
  });
});
