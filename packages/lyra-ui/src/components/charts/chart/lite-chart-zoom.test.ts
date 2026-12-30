import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { centerOf } from '../../../../test/geometry.js';
import { countCalls } from '../../../../test/scale-budgets.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { forcedColorsMatchMedia } from '../../../../test/chart-forced-colors-media.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart, LyraLiteChartZoomDetail } from './lite-chart.class.js';

const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon 2', 'Tue 2', 'Wed 2'];
const datasets = [
  { label: 'Intake', data: [4, 6, 3, 9, 30, 7, 5, 6, 4, 2] },
  { label: 'Resolved', data: [3, 5, 4, 7, 12, 8, 6, 5, 3, 2] },
];

function root(chart: LyraLiteChart): ShadowRoot {
  return chart.shadowRoot!;
}

function pointIndexes(chart: LyraLiteChart): number[] {
  return [...new Set([...root(chart).querySelectorAll('[part="point"]')].map(node => Number(node.getAttribute('data-index'))))];
}

function centerOfIndex(chart: LyraLiteChart, index: number): [number, number] {
  const point = root(chart).querySelector(`[part="point"][data-dataset-index="0"][data-index="${index}"]`)!;
  const rect = point.getBoundingClientRect();
  return [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)];
}

function tableRowLabels(chart: LyraLiteChart): string[] {
  return [...root(chart).querySelectorAll('[part="table"] tbody tr')].map(row => row.querySelector('th, td')?.textContent?.trim() ?? '');
}

async function drag(chart: LyraLiteChart, from: number, to: number): Promise<void> {
  const [x0, y] = centerOfIndex(chart, from);
  const [x1] = centerOfIndex(chart, to);
  try {
    await sendMouse({ type: 'move', position: [x0, y] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [Math.round((x0 + x1) / 2), y] });
    await sendMouse({ type: 'move', position: [x1, y] });
    await sendMouse({ type: 'up' });
  } finally {
    await resetMouse();
  }
}

async function lineChart(template = html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
  .labels=${labels} .datasets=${datasets}></lr-lite-chart>`): Promise<LyraLiteChart> {
  const chart = await fixture<LyraLiteChart>(template);
  await waitUntil(() => pointIndexes(chart).length === labels.length);
  return chart;
}

describe('lr-lite-chart x zoom', () => {
  it('leaves drags inert and renders no zoom chrome while zoomable is unset', async () => {
    const events: Event[] = [];
    const chart = await lineChart(html`<lr-lite-chart type="line" style="width:600px" height="16rem"
      .labels=${labels} .datasets=${datasets} @lr-zoom=${(event: Event) => events.push(event)}></lr-lite-chart>`);
    await drag(chart, 2, 5);
    expect(events.length).to.equal(0);
    expect(chart.xRange).to.equal(null);
    expect(pointIndexes(chart).length).to.equal(labels.length);
    expect(root(chart).querySelector('[part="reset-zoom-button"]') === null).to.equal(true);
    expect(root(chart).querySelector('[part="zoom-selection"]') === null).to.equal(true);
    expect(root(chart).querySelector('[part="zoom-range"]') === null).to.equal(true);
  });

  it('zooms the category window to a pointer drag and restores it on double-click', async () => {
    const details: LyraLiteChartZoomDetail[] = [];
    const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
      .labels=${labels} .datasets=${datasets} @lr-zoom=${(event: CustomEvent<LyraLiteChartZoomDetail>) => details.push(event.detail)}></lr-lite-chart>`);
    const activations: Event[] = [];
    chart.addEventListener('lr-datum-activate', event => activations.push(event));
    await drag(chart, 2, 5);
    await waitUntil(() => details.length === 1);
    expect(details[0]).to.deep.equal({ zoomed: true, range: { startIndex: 2, endIndex: 5 } });
    expect(chart.xRange).to.deep.equal({ startIndex: 2, endIndex: 5 });
    await chart.updateComplete;
    expect(pointIndexes(chart)).to.deep.equal([2, 3, 4, 5]);
    // The drag ended on a mark, but the gesture is a selection and never activates that mark.
    expect(activations.length).to.equal(0);
    // The zoomed window spans the whole plot instead of a quarter of it.
    const left = centerOfIndex(chart, 2)[0];
    const right = centerOfIndex(chart, 5)[0];
    expect(right - left).to.be.greaterThan(400);
    expect(tableRowLabels(chart)).to.deep.equal(['Wed', 'Thu', 'Fri', 'Sat']);
    expect(root(chart).querySelector('[part="zoom-range"]')?.textContent?.trim()).to.equal('Showing Wed to Sat');
    expect(root(chart).querySelector('[part="reset-zoom-button"]')?.textContent?.trim()).to.equal('Reset zoom');
    await waitUntil(() => sinkTexts().includes('Showing Wed to Sat'));
    await expect(chart).to.be.accessible();

    const [x, y] = centerOfIndex(chart, 3);
    try {
      await sendMouse({ type: 'move', position: [x + 20, y - 30] });
      await sendMouse({ type: 'click', position: [x + 20, y - 30] });
      await sendMouse({ type: 'click', position: [x + 20, y - 30] });
    } finally {
      await resetMouse();
    }
    // Two clicks are not a double-click unless the browser fires one, so dispatch it directly too.
    if (details.length === 1) root(chart).querySelector('svg')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }));
    await waitUntil(() => details.length === 2);
    expect(details[1]).to.deep.equal({ zoomed: false });
    expect(chart.xRange).to.equal(null);
    await chart.updateComplete;
    expect(pointIndexes(chart).length).to.equal(labels.length);
    expect(root(chart).querySelector('[part="reset-zoom-button"]') === null).to.equal(true);
    await waitUntil(() => sinkTexts().includes('Showing all data'));
  });

  it('restores the full range from the reset control and Escape, keeping focus in the chart', async () => {
    const chart = await lineChart();
    chart.xRange = { startIndex: 1, endIndex: 4 };
    await chart.updateComplete;
    const button = root(chart).querySelector<HTMLButtonElement>('[part="reset-zoom-button"]')!;
    const rect = button.getBoundingClientRect();
    expect(rect.width).to.be.at.least(24);
    expect(rect.height).to.be.at.least(24);
    await focusByKeyboard(button);
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => chart.xRange === null);
    await chart.updateComplete;
    expect(root(chart).activeElement?.getAttribute('part')).to.equal('point');

    chart.xRange = { startIndex: 3, endIndex: 6 };
    await chart.updateComplete;
    const point = root(chart).querySelector<SVGElement>('[part="point"][tabindex="0"]')!;
    await focusByKeyboard(point);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => chart.xRange === null);
    expect(pointIndexes(chart).length).to.equal(labels.length);
  });

  it('selects with Shift+arrows from the focused mark, applies on Enter and cancels on Escape', async () => {
    const details: LyraLiteChartZoomDetail[] = [];
    const activations: Event[] = [];
    const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
      .labels=${labels} .datasets=${datasets} @lr-datum-activate=${(event: Event) => activations.push(event)}
      @lr-zoom=${(event: CustomEvent<LyraLiteChartZoomDetail>) => details.push(event.detail)}></lr-lite-chart>`);
    const start = root(chart).querySelector<SVGElement>('[part="point"][data-dataset-index="0"][data-index="1"]')!;
    await focusByKeyboard(start);
    await sendKeys({ down: 'Shift' });
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ up: 'Shift' });
    await chart.updateComplete;
    expect(root(chart).querySelector('[part="zoom-selection"]') === null).to.equal(false);
    await waitUntil(() => sinkTexts().some(text => text.startsWith('Selected Tue to Thu')));
    await sendKeys({ press: 'Escape' });
    await chart.updateComplete;
    expect(root(chart).querySelector('[part="zoom-selection"]') === null).to.equal(true);
    expect(details.length).to.equal(0);

    await sendKeys({ down: 'Shift' });
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ up: 'Shift' });
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => details.length === 1);
    expect(details[0]).to.deep.equal({ zoomed: true, range: { startIndex: 1, endIndex: 3 } });
    expect(activations.length).to.equal(0);
    await chart.updateComplete;
    expect(pointIndexes(chart)).to.deep.equal([1, 2, 3]);
    expect(root(chart).activeElement?.getAttribute('part')).to.equal('point');
    expect(root(chart).querySelector('[part="zoom-selection"]') === null).to.equal(true);
    // Plain Enter still activates the focused mark once no selection is pending.
    await sendKeys({ press: 'Enter' });
    expect(activations.length).to.equal(1);
  });

  it('keeps visual arrow order and pointer ranges under RTL, where category plots do not mirror', async () => {
    const details: LyraLiteChartZoomDetail[] = [];
    const chart = await lineChart(html`<lr-lite-chart dir="rtl" zoomable type="line" style="width:600px" height="16rem"
      .labels=${labels} .datasets=${datasets} @lr-zoom=${(event: CustomEvent<LyraLiteChartZoomDetail>) => details.push(event.detail)}></lr-lite-chart>`);
    expect(centerOfIndex(chart, 0)[0]).to.be.lessThan(centerOfIndex(chart, 9)[0]);
    await drag(chart, 6, 3);
    await waitUntil(() => details.length === 1);
    expect(details[0]!.range).to.deep.equal({ startIndex: 3, endIndex: 6 });
    const point = root(chart).querySelector<SVGElement>('[part="point"][data-dataset-index="0"][data-index="4"]')!;
    await focusByKeyboard(point);
    await sendKeys({ down: 'Shift' });
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ up: 'Shift' });
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => details.length === 2);
    expect(details[1]!.range).to.deep.equal({ startIndex: 4, endIndex: 5 });
  });

  it('asks before the window changes and reports the applied window once', async () => {
    const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
      .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
    const seen: unknown[] = [];
    for (const name of ['lr-zoom-request', 'lr-zoom'] as const) {
      chart.addEventListener(name, (event) => {
        seen.push([event.type, event.cancelable, event.detail, chart.xRange]);
        if (name === 'lr-zoom') event.preventDefault();
      });
    }
    await drag(chart, 2, 5);
    await waitUntil(() => seen.length === 2);
    const range = { startIndex: 2, endIndex: 5 };
    expect(seen).to.deep.equal([
      ['lr-zoom-request', true, { zoomed: true, range }, null],
      ['lr-zoom', false, { zoomed: true, range }, range],
    ]);
    expect(chart.xRange).to.deep.equal(range);
  });

  it('lets a host veto the zoom and control xRange silently', async () => {
    const details: LyraLiteChartZoomDetail[] = [];
    const applied: Event[] = [];
    const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
      .labels=${labels} .datasets=${datasets}
      @lr-zoom=${(event: Event) => applied.push(event)}
      @lr-zoom-request=${(event: CustomEvent<LyraLiteChartZoomDetail>) => { details.push(event.detail); event.preventDefault(); }}></lr-lite-chart>`);
    await drag(chart, 2, 5);
    await waitUntil(() => details.length === 1);
    await chart.updateComplete;
    expect(applied.length).to.equal(0);
    expect(chart.xRange).to.equal(null);
    expect(pointIndexes(chart).length).to.equal(labels.length);
    chart.xRange = { startIndex: 7, endIndex: 30 };
    await chart.updateComplete;
    expect(pointIndexes(chart)).to.deep.equal([7, 8, 9]);
    expect(details.length).to.equal(1);
    // A window covering every category is the unzoomed view.
    chart.xRange = { startIndex: 0, endIndex: labels.length - 1 };
    await chart.updateComplete;
    expect(root(chart).querySelector('[part="reset-zoom-button"]') === null).to.equal(true);
    expect(root(chart).querySelector('[part="zoom-range"]') === null).to.equal(true);
  });

  it('drops an interrupted drag on pointercancel', async () => {
    const details: LyraLiteChartZoomDetail[] = [];
    const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
      .labels=${labels} .datasets=${datasets} @lr-zoom=${(event: CustomEvent<LyraLiteChartZoomDetail>) => details.push(event.detail)}></lr-lite-chart>`);
    const svg = root(chart).querySelector('svg')!;
    const [x0, y] = centerOfIndex(chart, 2);
    const [x1] = centerOfIndex(chart, 6);
    const init = { bubbles: true, composed: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientY: y };
    svg.dispatchEvent(new PointerEvent('pointerdown', { ...init, clientX: x0 }));
    svg.dispatchEvent(new PointerEvent('pointermove', { ...init, clientX: x1 }));
    await chart.updateComplete;
    expect(root(chart).querySelector('[part="zoom-selection"]') === null).to.equal(false);
    svg.dispatchEvent(new PointerEvent('pointercancel', { ...init, clientX: x1 }));
    svg.dispatchEvent(new PointerEvent('pointerup', { ...init, clientX: x1 }));
    await chart.updateComplete;
    expect(root(chart).querySelector('[part="zoom-selection"]') === null).to.equal(true);
    expect(details.length).to.equal(0);
    expect(getComputedStyle(svg).touchAction).to.equal('pan-y');
  });

  it('zooms only on a primary drag that starts in the plot and selects a narrower range', async () => {
    const details: LyraLiteChartZoomDetail[] = [];
    const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
      .labels=${labels} .datasets=${datasets} @lr-zoom=${(event: CustomEvent<LyraLiteChartZoomDetail>) => details.push(event.detail)}></lr-lite-chart>`);
    const svg = root(chart).querySelector('svg')!;
    const [x2, y] = centerOfIndex(chart, 2);
    const [x6] = centerOfIndex(chart, 6);
    const [x0] = centerOfIndex(chart, 0);
    const [x9] = centerOfIndex(chart, labels.length - 1);
    const above = Math.round(svg.getBoundingClientRect().top + 1);
    const gesture = async (steps: readonly [type: string, clientX: number, init?: PointerEventInit][]): Promise<void> => {
      for (const [type, clientX, init] of steps) {
        svg.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, pointerId: 7, pointerType: 'mouse',
          isPrimary: true, button: 0, clientY: y, clientX, ...init }));
      }
      await chart.updateComplete;
    };
    // A secondary button, a non-primary pointer and a press above the plot never start a selection.
    await gesture([['pointerdown', x2, { button: 2 }], ['pointermove', x6], ['pointerup', x6]]);
    await gesture([['pointerdown', x2, { isPrimary: false }], ['pointermove', x6], ['pointerup', x6]]);
    await gesture([['pointerdown', x2, { clientY: above }], ['pointermove', x6], ['pointerup', x6]]);
    // A press that jitters below the drag threshold stays a click.
    await gesture([['pointerdown', x2], ['pointermove', x2 + 2], ['pointerup', x2 + 2]]);
    // A drag that returns to its anchor selects one category, which is not a window.
    await gesture([['pointerdown', x2], ['pointermove', x6], ['pointermove', x2], ['pointerup', x2]]);
    // Selecting every category while unzoomed proposes nothing.
    await gesture([['pointerdown', x0], ['pointermove', x9], ['pointerup', x9]]);
    // A double-click with nothing to reset is left to the page.
    const dblclick = new MouseEvent('dblclick', { bubbles: true, composed: true, cancelable: true });
    svg.dispatchEvent(dblclick);
    expect(dblclick.defaultPrevented).to.equal(false);
    expect(details.length).to.equal(0);
    expect(chart.xRange).to.equal(null);
    expect(root(chart).querySelector('[part="zoom-selection"]') === null).to.equal(true);

    // Another pointer's cancel leaves the active drag alone.
    await gesture([['pointerdown', x2], ['pointermove', x6], ['pointercancel', x6, { pointerId: 8 }], ['pointerup', x6]]);
    await waitUntil(() => details.length === 1);
    expect(details[0]).to.deep.equal({ zoomed: true, range: { startIndex: 2, endIndex: 6 } });
  });

  it('extends a keyboard selection to the first and last categories with Shift+Home and Shift+End', async () => {
    const details: LyraLiteChartZoomDetail[] = [];
    const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
      .labels=${labels} .datasets=${datasets} @lr-zoom=${(event: CustomEvent<LyraLiteChartZoomDetail>) => details.push(event.detail)}></lr-lite-chart>`);
    await focusByKeyboard(root(chart).querySelector<SVGElement>('[part="point"][data-dataset-index="0"][data-index="4"]')!);
    await sendKeys({ down: 'Shift' });
    try {
      await sendKeys({ press: 'End' });
      await waitUntil(() => sinkTexts().some(text => text.startsWith('Selected Fri to Wed 2')));
      await sendKeys({ press: 'Home' });
      await waitUntil(() => sinkTexts().some(text => text.startsWith('Selected Mon to Fri')));
      await sendKeys({ press: 'ArrowRight' });
      await sendKeys({ press: 'ArrowRight' });
      await sendKeys({ press: 'ArrowLeft' });
    } finally {
      await sendKeys({ up: 'Shift' });
    }
    expect(details.length).to.equal(0);
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => details.length === 1);
    expect(details[0]).to.deep.equal({ zoomed: true, range: { startIndex: 1, endIndex: 4 } });
  });

  it('windows bars, the y domain and the data list for a single series', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart zoomable style="width:600px" height="16rem"
      .labels=${labels} .datasets=${[datasets[0]!]} .xRange=${{ startIndex: 5, endIndex: 9 }}></lr-lite-chart>`);
    await waitUntil(() => root(chart).querySelectorAll('[part="bar"]').length === 5);
    const indexes = [...root(chart).querySelectorAll('[part="bar"]')].map(bar => Number(bar.getAttribute('data-index')));
    expect(indexes).to.deep.equal([5, 6, 7, 8, 9]);
    // The value axis rescales to the window, so the 30 spike outside it no longer sets the top.
    const ticks = [...root(chart).querySelectorAll('[part="axis-label"]:not([data-axis="x"])')].map(tick => Number(tick.textContent));
    expect(Math.max(...ticks)).to.be.lessThan(30);
    expect(root(chart).querySelectorAll('[part="data-list"] li').length).to.equal(5);
    expect(root(chart).querySelector('[part="zoom-range"]')?.textContent?.trim()).to.equal('Showing Sat to Wed 2');
    await expect(chart).to.be.accessible();
  });

  it('localizes the reset control and announcements and falls back to English', async () => {
    const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
      .strings=${{ resetZoom: 'Tout afficher', liteChartZoomRange: 'Vue {start} – {end}' }}
      .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
    await drag(chart, 1, 3);
    await waitUntil(() => chart.xRange !== null);
    await chart.updateComplete;
    expect(root(chart).querySelector('[part="reset-zoom-button"]')?.textContent?.trim()).to.equal('Tout afficher');
    expect(root(chart).querySelector('[part="zoom-range"]')?.textContent?.trim()).to.equal('Vue Tue – Thu');
  });

  it('paints the selection band from its token, in system colors under forced colors, without motion', async () => {
    const chart = await lineChart(html`<lr-lite-chart zoomable type="line" style="width:600px; --lr-lite-chart-zoom-selection-fill: rgb(1, 2, 3)" height="16rem"
      .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
    const start = root(chart).querySelector<SVGElement>('[part="point"][data-dataset-index="0"][data-index="2"]')!;
    await focusByKeyboard(start);
    await sendKeys({ press: 'Shift+ArrowRight' });
    await chart.updateComplete;
    const band = root(chart).querySelector('[part="zoom-selection"]')!;
    expect(getComputedStyle(band).fill).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(band).transitionDuration).to.equal('0s');
    expect(band.getAttribute('aria-hidden')).to.equal('true');

    const original = window.matchMedia;
    try {
      window.matchMedia = forcedColorsMatchMedia(original);
      const forced = await lineChart();
      const point = root(forced).querySelector<SVGElement>('[part="point"][data-dataset-index="0"][data-index="2"]')!;
      await focusByKeyboard(point);
      await sendKeys({ press: 'Shift+ArrowRight' });
      await forced.updateComplete;
      const forcedBand = root(forced).querySelector('[part="zoom-selection"]')!;
      const probe = document.createElement('span');
      probe.style.color = 'Highlight';
      document.body.append(probe);
      const highlight = getComputedStyle(probe).color;
      probe.remove();
      expect(getComputedStyle(forcedBand).stroke).to.equal(highlight);
    } finally {
      window.matchMedia = original;
    }
  });

  it('ignores zoom on pie charts', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart zoomable type="pie" style="width:300px"
      .labels=${['A', 'B', 'C']} .datasets=${[{ label: 'Share', data: [1, 2, 3] }]} .xRange=${{ startIndex: 0, endIndex: 1 }}></lr-lite-chart>`);
    await waitUntil(() => root(chart).querySelectorAll('[part="slice"]').length === 3);
    expect(root(chart).querySelector('[part="reset-zoom-button"]') === null).to.equal(true);
  });

  it('keeps valid ARIA slider bounds, prevents out-of-range zoom and does not widen 1-category windows on +', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart zoomable with-overview type="line" style="width:420px"
      .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 0, endIndex: 0 }}></lr-lite-chart>`);
    await waitUntil(() => root(chart).querySelector('[part~="overview-handle-start"]') !== null);
    const events: LyraLiteChartZoomDetail[] = [];
    chart.addEventListener('lr-zoom', (event) => events.push(event.detail));

    const checkSliderBounds = () => {
      for (const partName of ['overview-handle-start', 'overview-window', 'overview-handle-end']) {
        const slider = root(chart).querySelector<HTMLElement>(`[part~="${partName}"]`)!;
        const min = Number(slider.getAttribute('aria-valuemin'));
        const now = Number(slider.getAttribute('aria-valuenow'));
        const max = Number(slider.getAttribute('aria-valuemax'));
        expect(min <= now && now <= max, `${partName}: ${min} <= ${now} <= ${max}`).to.equal(true);
      }
    };

    checkSliderBounds();
    const startHandle = root(chart).querySelector<HTMLElement>('[part~="overview-handle-start"]')!;
    startHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    startHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    root(chart).querySelector('[part="base"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true }));
    expect(events.every((detail) => !detail.range || (detail.range.startIndex >= 0 && detail.range.endIndex < labels.length))).to.equal(true);
    expect(chart.xRange).to.deep.equal({ startIndex: 0, endIndex: 0 });

    chart.xRange = { startIndex: labels.length - 1, endIndex: labels.length - 1 };
    await chart.updateComplete;
    checkSliderBounds();
    chart.xRange = { startIndex: 4, endIndex: 4 };
    await chart.updateComplete;
    checkSliderBounds();
  });

  it('clears active drags when zoom disables, ignores zoom keys in slotted inputs, and respects vetoed zoom refocus', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart zoomable with-overview with-data-table type="line" style="width:420px"
      .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 2, endIndex: 5 }}>
      <div slot="data-table"><input type="text" value="" /></div>
    </lr-lite-chart>`);
    await waitUntil(() => root(chart).querySelector('[part="reset-zoom-button"]') !== null);

    const input = chart.querySelector('input')!;
    const minusEvent = new KeyboardEvent('keydown', { key: '-', bubbles: true, composed: true, cancelable: true });
    input.dispatchEvent(minusEvent);
    expect(minusEvent.defaultPrevented).to.equal(false);
    expect(chart.xRange).to.deep.equal({ startIndex: 2, endIndex: 5 });

    const resetBtn = root(chart).querySelector<HTMLButtonElement>('[part="reset-zoom-button"]')!;
    await focusByKeyboard(resetBtn);
    chart.addEventListener('lr-zoom-request', (event) => event.preventDefault(), { once: true });
    resetBtn.click();
    await chart.updateComplete;
    const external = document.createElement('button');
    document.body.append(external);
    try {
      await focusByKeyboard(external);
      chart.description = 'Unrelated refresh';
      await chart.updateComplete;
      expect(document.activeElement === external).to.equal(true);
    } finally {
      external.remove();
    }

    const svg = root(chart).querySelector('svg')!;
    const originalCtm = svg.getScreenCTM.bind(svg);
    svg.getScreenCTM = () => new DOMMatrix([0, 0, 0, 0, 0, 0]);
    try {
      svg.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, button: 0, isPrimary: true, clientX: 50, clientY: 50, bubbles: true }));
    } finally {
      svg.getScreenCTM = originalCtm;
    }

    chart.zoomable = false;
    chart.withOverview = false;
    await chart.updateComplete;
    chart.zoomable = true;
    await chart.updateComplete;
    svg.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 120, clientY: 50, bubbles: true }));
    expect(root(chart).querySelector('[part="zoom-selection"]') === null).to.equal(true);
  });

  it('ignores a press on the overview once the data shrank to one record', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart zoomable with-overview type="line" style="width:420px"
      .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
    await waitUntil(() => root(chart).querySelector('[part="overview-window"]') !== null);
    const band = root(chart).querySelector('[part="overview-window"]')!;
    let zooms = 0;
    chart.addEventListener('lr-zoom', () => { zooms++; });
    chart.labels = ['Mon'];
    chart.datasets = [{ label: 'Intake', data: [4] }];
    const press = new PointerEvent('pointerdown', { bubbles: true, composed: true, cancelable: true, isPrimary: true, clientX: band.getBoundingClientRect().left + 5 });
    band.dispatchEvent(press);
    expect(press.defaultPrevented, 'no drag starts').to.equal(false);
    await chart.updateComplete;
    expect(zooms).to.equal(0);
    expect(root(chart).querySelector('[part="overview-window"]') === null).to.equal(true);
  });

  it('mixes custom overview window fill on hover without bleeding author colors under forced colors', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart zoomable with-overview type="line"
      style="width:420px; --lr-lite-chart-overview-window-fill: rgb(40, 80, 120)"
      .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 2, endIndex: 6 }}></lr-lite-chart>`);
    await waitUntil(() => root(chart).querySelector('[part="overview-window"]') !== null);
    const band = root(chart).querySelector<HTMLElement>('[part="overview-window"]')!;
    const resting = getComputedStyle(band).backgroundColor;
    expect(resting).to.equal('rgb(40, 80, 120)');
    try {
      const rect = band.getBoundingClientRect();
      await sendMouse({ type: 'move', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
      await waitUntil(() => getComputedStyle(band).backgroundColor !== resting, 'themed overview window should change on hover');
    } finally {
      await resetMouse();
    }
  });

  it('renders finite overview sparkline path coordinates for extreme [-Number.MAX_VALUE, Number.MAX_VALUE] ranges', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart zoomable with-overview type="line" style="width:420px"
      .labels=${['Min', 'Zero', 'Max']}
      .datasets=${[{ label: 'Extreme', data: [-Number.MAX_VALUE, 0, Number.MAX_VALUE] }]}></lr-lite-chart>`);
    await waitUntil(() => root(chart).querySelector('[part="overview-line"]') !== null);
    const d = root(chart).querySelector('[part="overview-line"]')!.getAttribute('d') ?? '';
    expect(d).to.not.equal('');
    expect(d).to.not.match(/(?:NaN|Infinity)/);
    expect(d).to.contain('90');
    expect(d).to.contain('50');
    expect(d).to.contain('10');
  });

  it('reuses memoized overview paths across zoom, pan and resize, and memoizes domain across non-domain updates', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart zoomable with-overview type="line" style="width:420px"
      .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
    await waitUntil(() => root(chart).querySelector('[part="overview-line"]') !== null && pointIndexes(chart).length === labels.length);
    const internals = chart as unknown as {
      zoom: { overviewPathsMemo?: { paths: readonly string[] } };
      model: { domainMemo?: { value: { lo: number; hi: number; ticks: number[] } } };
      pendingZoom: { anchor: number; focus: number } | null;
      plotWidth: number;
    };

    const initialPaths = internals.zoom.overviewPathsMemo!.paths;
    const initialDomain = internals.model.domainMemo!.value;

    chart.selectedIndices = [2];
    await chart.updateComplete;
    expect(internals.zoom.overviewPathsMemo!.paths === initialPaths).to.equal(true);
    expect(internals.model.domainMemo!.value === initialDomain).to.equal(true);

    internals.pendingZoom = { anchor: 1, focus: 4 };
    await chart.updateComplete;
    expect(internals.zoom.overviewPathsMemo!.paths === initialPaths).to.equal(true);
    expect(internals.model.domainMemo!.value === initialDomain).to.equal(true);
    internals.pendingZoom = null;

    internals.plotWidth = 360;
    await chart.updateComplete;
    expect(internals.zoom.overviewPathsMemo!.paths === initialPaths).to.equal(true);
    expect(internals.model.domainMemo!.value === initialDomain).to.equal(true);

    chart.xRange = { startIndex: 5, endIndex: 9 };
    await chart.updateComplete;
    expect(internals.zoom.overviewPathsMemo!.paths === initialPaths).to.equal(true);
    const zoomedDomain = internals.model.domainMemo!.value;
    expect(zoomedDomain === initialDomain).to.equal(false);
    expect(zoomedDomain.hi).to.be.lessThan(30);

    chart.xRange = { startIndex: 6, endIndex: 9 };
    await chart.updateComplete;
    expect(internals.zoom.overviewPathsMemo!.paths === initialPaths).to.equal(true);

    chart.annotations = [{ value: 100, label: 'Cap' }];
    await chart.updateComplete;
    expect(internals.model.domainMemo!.value.hi).to.be.at.least(100);
    expect(internals.zoom.overviewPathsMemo!.paths === initialPaths).to.equal(true);

    chart.hiddenDatasets = [1];
    await chart.updateComplete;
    expect(internals.zoom.overviewPathsMemo!.paths === initialPaths).to.equal(false);
    expect(internals.zoom.overviewPathsMemo!.paths).to.have.length(1);
  });
});

describe('lr-lite-chart zoom gesture lifetime', () => {
  const pointer = (type: string, target: Element, clientX: number, init: PointerEventInit = {}): void => {
    target.dispatchEvent(new PointerEvent(type, { pointerId: 71, isPrimary: true, bubbles: true, composed: true, cancelable: true,
      button: type === 'pointermove' ? -1 : 0, buttons: 1, clientX, clientY: target.getBoundingClientRect().top + 20, ...init }));
  };

  it('moves the SVG brush over unchanged canvas bars and repaints them on release', async () => {
    const columns = datasets.map(series => ({ ...series, data: Float32Array.from(series.data) }));
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart zoomable type="bar" renderer="canvas" grid="x"
      style="width:600px" height="16rem" .labels=${labels} .datasets=${columns}></lr-lite-chart>`);
    const grid = () => root(chart).querySelectorAll('[part="grid-line"][data-axis="x"]');
    await waitUntil(() => grid().length === labels.length);
    const canvas = root(chart).querySelector<HTMLCanvasElement>('[part="plot-canvas"]')!;
    const context = canvas.getContext('2d')!;
    await waitUntil(() => context.getImageData(0, 0, canvas.width, canvas.height).data.some(value => value !== 0));
    await chart.updateComplete;
    const svg = root(chart).querySelector('svg')!;
    const centers = Array.from(grid(), centerOf);
    const [start, clientY] = centers[1]!;
    const pixels = canvas.toDataURL();
    const clears = countCalls(context, 'clearRect');
    try {
      pointer('pointerdown', svg, start, { clientY });
      let width = 0;
      for (const index of [3, 5, 7]) {
        pointer('pointermove', svg, centers[index]![0], { clientY });
        await chart.updateComplete;
        const band = root(chart).querySelector('[part="zoom-selection"]');
        const next = Number(band?.getAttribute('width'));
        expect(next).to.be.greaterThan(width);
        width = next;
      }
      expect(chart.xRange).to.equal(null);
      expect(canvas.toDataURL() === pixels).to.equal(true);
      const brushClears = clears.calls;

      context.clearRect(0, 0, canvas.width, canvas.height);
      canvas.dispatchEvent(new Event('contextrestored'));
      await chart.updateComplete;
      expect(canvas.toDataURL() === pixels, 'restored context').to.equal(true);
      const afterRestore = clears.calls;

      // A resized backing store loses its pixels even when the plot layout stays the same.
      const originalWidth = canvas.width;
      canvas.width = originalWidth + 1;
      pointer('pointermove', svg, centers[8]![0], { clientY });
      await chart.updateComplete;
      expect(canvas.width).to.equal(originalWidth);
      expect(canvas.toDataURL() === pixels).to.equal(true);
      expect(clears.calls).to.be.greaterThan(afterRestore);
      const restoredClears = clears.calls;
      pointer('pointerup', svg, centers[8]![0], { clientY, buttons: 0 });
      await chart.updateComplete;
      expect(chart.xRange).to.deep.equal({ startIndex: 1, endIndex: 8 });
      expect(root(chart).querySelector('[part="zoom-selection"]') === null).to.equal(true);
      expect(clears.calls).to.be.greaterThan(restoredClears);
      expect(canvas.toDataURL() === pixels).to.equal(false);
      expect(brushClears).to.equal(0);
    } finally {
      clears.restore();
    }
  });

  for (const change of ['loading', 'invalid data', 'reversed categories', 'lost capture', 'new window'] as const) {
    it(`discards a brush on ${change} and accepts another across compatible data updates`, async () => {
      const chart = await lineChart();
      const svg = () => root(chart).querySelector('svg')!;
      const band = () => root(chart).querySelector('[part="zoom-selection"]') !== null;
      const events: string[] = [];
      chart.addEventListener('lr-zoom-request', event => events.push(event.type));
      chart.addEventListener('lr-zoom', event => events.push(event.type));
      const brush = () => {
        const [from, clientY] = centerOfIndex(chart, 2);
        pointer('pointerdown', svg(), from, { clientY });
        pointer('pointermove', svg(), centerOfIndex(chart, 6)[0], { clientY });
      };
      let captured: number | undefined;
      const original = svg();
      original.setPointerCapture = id => { captured = id; };
      original.releasePointerCapture = id => { if (captured === id) captured = undefined; };
      brush();
      expect(captured).to.equal(71);
      // Change ownership before the brush preview has even rendered.
      if (change === 'loading') chart.loading = true;
      if (change === 'invalid data') chart.preparedData = {} as never;
      if (change === 'reversed categories') chart.reverseCategories = true;
      if (change === 'new window') chart.xRange = { startIndex: 1, endIndex: 8 };
      if (change === 'lost capture') {
        captured = undefined;
        pointer('lostpointercapture', original, 0);
      }
      await chart.updateComplete;
      expect(captured).to.equal(undefined);
      chart.loading = false;
      chart.preparedData = null;
      await chart.updateComplete;
      await waitUntil(() => pointIndexes(chart).includes(6));
      pointer('pointermove', svg(), centerOfIndex(chart, 5)[0], { buttons: 0 });
      await chart.updateComplete;
      expect(band()).to.equal(false);
      pointer('pointerup', svg(), centerOfIndex(chart, 5)[0], { buttons: 0 });
      expect(events).to.deep.equal([]);
      expect(chart.xRange).to.deep.equal(change === 'new window' ? { startIndex: 1, endIndex: 8 } : null);

      brush();
      await chart.updateComplete;
      chart.labels = [...labels];
      chart.datasets = [{ label: 'Updated', data: [6, 4, 3, 9, 30, 7, 5, 6, 4, 2] }, datasets[1]!];
      await chart.updateComplete;
      expect(band()).to.equal(true);
      pointer('pointerup', svg(), centerOfIndex(chart, 6)[0], { buttons: 0 });
      expect(chart.xRange).to.deep.equal({ startIndex: 2, endIndex: 6 });
      expect(events).to.deep.equal(['lr-zoom-request', 'lr-zoom']);
    });
  }

  for (const timing of ['before release', 'during the request'] as const) {
    it(`rejects a brush if prepared data becomes invalid ${timing}`, async () => {
      const chart = await lineChart();
      const svg = root(chart).querySelector('svg')!;
      const [from, clientY] = centerOfIndex(chart, 2);
      const [to] = centerOfIndex(chart, 6);
      const events: string[] = [];
      chart.addEventListener('lr-zoom-request', event => {
        events.push(event.type);
        if (timing === 'during the request') chart.preparedData = {} as never;
      });
      chart.addEventListener('lr-zoom', event => events.push(event.type));
      pointer('pointerdown', svg, from, { clientY });
      pointer('pointermove', svg, to, { clientY });
      if (timing === 'before release') chart.preparedData = {} as never;
      pointer('pointerup', svg, to, { clientY, buttons: 0 });
      expect(chart.xRange).to.equal(null);
      expect(events).to.deep.equal(timing === 'before release' ? [] : ['lr-zoom-request']);
      await chart.updateComplete;
      expect(root(chart).querySelector('[part~="error"]') !== null).to.equal(true);
    });
  }

  for (const control of ['pan', 'overview'] as const) {
    it(`keeps the ${control} drag across a delayed echo of its first window`, async () => {
      const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart zoomable with-overview type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 2, endIndex: 6 }}></lr-lite-chart>`);
      await waitUntil(() => pointIndexes(chart).length === 5);
      const overview = control === 'overview';
      const surface = root(chart).querySelector(overview ? '[part="overview"]' : 'svg')!;
      const pressed = overview ? surface.querySelector('[part~="overview-window"]')! : surface;
      const [x, clientY] = centerOfIndex(chart, 5);
      const step = overview ? surface.getBoundingClientRect().width / labels.length : centerOfIndex(chart, 4)[0] - x;
      const move = (offset: number) => pointer('pointermove', surface, x + offset * step, { clientY });
      const starts: number[] = [];
      chart.addEventListener('lr-zoom', () => starts.push(chart.xRange!.startIndex));
      pointer('pointerdown', pressed, x, { clientY, shiftKey: !overview });
      move(1);
      await chart.updateComplete;
      const first = chart.xRange;
      move(2);
      await chart.updateComplete;
      expect(chart.xRange).to.deep.equal({ startIndex: 4, endIndex: 8 });
      chart.xRange = first;
      await chart.updateComplete;
      move(3);
      pointer('pointerup', surface, x + 3 * step, { buttons: 0 });
      expect(starts).to.deep.equal([3, 4, 5]);
      expect(chart.xRange).to.deep.equal({ startIndex: 5, endIndex: 9 });
    });
  }

  it('keeps the original overview scale as a handle narrows the scrolling plot', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart with-overview type="line" layout="scroll"
      .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 2, endIndex: 6 }}></lr-lite-chart>`);
    const strip = () => root(chart).querySelector<HTMLElement>('[part="overview"]')!;
    await waitUntil(() => Boolean(strip()?.clientWidth));
    const width = strip().getBoundingClientRect().width;
    const step = width / labels.length;
    const handle = strip().querySelector('[part~="overview-handle-start"]')!;
    const start = handle.getBoundingClientRect().left;
    pointer('pointerdown', handle, start);
    pointer('pointermove', strip(), start + step);
    await chart.updateComplete;
    expect(chart.xRange).to.deep.equal({ startIndex: 3, endIndex: 6 });
    expect(strip().getBoundingClientRect().width).to.be.lessThan(width);
    pointer('pointermove', strip(), start + 2 * step);
    pointer('pointerup', strip(), start + 2 * step, { buttons: 0 });
    expect(chart.xRange).to.deep.equal({ startIndex: 4, endIndex: 6 });
  });

  for (const change of ['loading', 'reversed categories', 'lost capture', 'hidden overview'] as const) {
    it(`ends the overview gesture on ${change} without losing the last accepted window`, async () => {
      const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart with-overview type="line" style="width:600px" height="16rem"
        .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 2, endIndex: 6 }}></lr-lite-chart>`);
      const strip = () => root(chart).querySelector<HTMLElement>('[part="overview"]')!;
      const windowPart = () => strip().querySelector('[part~="overview-window"]')!;
      await waitUntil(() => Boolean(strip()?.clientWidth));
      const events: string[] = [];
      chart.addEventListener('lr-zoom-request', event => events.push(event.type));
      chart.addEventListener('lr-zoom', event => events.push(event.type));
      const original = strip();
      let captured: number | undefined;
      original.setPointerCapture = id => { captured = id; };
      original.releasePointerCapture = id => { if (captured === id) captured = undefined; };
      pointer('pointerdown', windowPart(), 200);
      expect(captured).to.equal(71);
      pointer('pointermove', strip(), 200 + original.clientWidth / 10);
      await chart.updateComplete;
      expect(chart.xRange).to.deep.equal({ startIndex: 3, endIndex: 7 });
      if (change === 'loading') chart.loading = true;
      if (change === 'reversed categories') chart.reverseCategories = true;
      if (change === 'hidden overview') chart.withOverview = false;
      if (change === 'lost capture') {
        captured = undefined;
        pointer('lostpointercapture', original, 0);
      }
      await chart.updateComplete;
      expect(captured).to.equal(undefined);
      chart.loading = false;
      chart.withOverview = true;
      await chart.updateComplete;
      await waitUntil(() => Boolean(strip()?.clientWidth));
      pointer('pointermove', strip(), 200 + strip().clientWidth / 4, { buttons: 0 });
      pointer('pointerup', strip(), 200, { buttons: 0 });
      expect(chart.xRange).to.deep.equal({ startIndex: 3, endIndex: 7 });
      expect(events).to.deep.equal(['lr-zoom-request', 'lr-zoom']);

      pointer('pointerdown', windowPart(), 200);
      chart.datasets = datasets.map(series => ({ ...series, data: [...series.data] }));
      await chart.updateComplete;
      const step = (chart.reverseCategories ? -1 : 1) * strip().clientWidth / 10;
      pointer('pointermove', strip(), 200 + step);
      await chart.updateComplete;
      pointer('pointermove', strip(), 200 + step * 2);
      pointer('pointerup', strip(), 200 + step * 2, { buttons: 0 });
      expect(chart.xRange).to.deep.equal({ startIndex: 5, endIndex: 9 });
    });
  }

  it('ignores a pan and an overview drag once one category is left', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart zoomable with-overview type="line" style="width:600px" height="16rem"
      .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 2, endIndex: 6 }}></lr-lite-chart>`);
    await waitUntil(() => root(chart).querySelector('[part~="overview-window"]') !== null, 'overview');
    const ranges: unknown[] = [];
    chart.addEventListener('lr-zoom', event => ranges.push(event.detail));
    const svg = root(chart).querySelector('[part="svg"]') ?? root(chart).querySelector('svg')!;
    const box = svg.getBoundingClientRect();
    const strip = root(chart).querySelector<HTMLElement>('[part~="overview-window"]')!.parentElement!;
    pointer('pointerdown', svg, box.left + 300, { shiftKey: true });
    pointer('pointermove', svg, box.left + 310, { shiftKey: true });
    pointer('pointerdown', strip.querySelector('[part~="overview-window"]')!, box.left + 300);
    chart.labels = ['Only'];
    chart.datasets = [{ label: 'Intake', data: [4] }];
    pointer('pointermove', svg, box.left + 200, { shiftKey: true });
    pointer('pointermove', strip, box.left + 200);
    strip.querySelector('[part~="overview-handle-start"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await chart.updateComplete;
    expect(ranges).to.deep.equal([]);
    await waitUntil(() => pointIndexes(chart).length > 0, 'the remaining category');
    expect(pointIndexes(chart)).to.deep.equal([0]);
  });

  it('shows every category for a default window that is not a range', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart zoomable type="line" style="width:600px" height="16rem"
      .labels=${labels} .datasets=${datasets} .defaultWindow=${'last' as never}></lr-lite-chart>`);
    await waitUntil(() => pointIndexes(chart).length > 0, 'points');
    expect(pointIndexes(chart)).to.have.length(labels.length);
  });
});
