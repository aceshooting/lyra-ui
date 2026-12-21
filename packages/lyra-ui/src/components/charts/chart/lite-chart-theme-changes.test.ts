import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraPreparedSeriesData } from '../../../utilities/data-preparation.js';
import type { LyraLiteChart } from './lite-chart.class.js';

const labels = ['January report', 'February report', 'March report', 'April report', 'May report',
  'June report', 'July report', 'August report', 'September report', 'October report'];
const datasets = [{ label: 'Intake', data: [4, 6, 3, 9, 30, 7, 5, 6, 4, 2] }];
const styles = document.createElement('style');
styles.textContent = `
  .lite-large { --lr-chart-tick-font-size: 24px; }
  .lite-spaced { letter-spacing: 6px; }
  .lite-part lr-lite-chart::part(axis-label) { font-size: 20px; }
  .lite-off { display: none; }
`;
const theme = document.createElement('link');

before(async () => {
  document.head.append(styles);
  theme.rel = 'stylesheet';
  theme.href = new URL('../../../theme.css', import.meta.url).href;
  await new Promise((resolve, reject) => {
    theme.addEventListener('load', resolve, { once: true });
    theme.addEventListener('error', reject, { once: true });
    document.head.append(theme);
  });
  // Register after the stylesheet applies, so the runtime adopts no token layer of its own.
  await import('../../lr-lite-chart.js');
});
after(() => { styles.remove(); theme.remove(); });

const root = (chart: LyraLiteChart): ShadowRoot => chart.shadowRoot!;
const parts = (chart: LyraLiteChart, name: string): Element[] => [...root(chart).querySelectorAll(`[part~="${name}"]`)];
const shown = (chart: LyraLiteChart): (number | undefined)[] => [chart.xRange?.startIndex, chart.xRange?.endIndex];

/** Long enough for a style write to reach the chart, and for an update it asks for. */
async function settle(chart: LyraLiteChart): Promise<void> {
  await new Promise(resolve => setTimeout(resolve));
  await chart.updateComplete;
}

async function mount(page: HTMLElement, options: Partial<LyraLiteChart> = {}): Promise<LyraLiteChart> {
  const chart = document.createElement('lr-lite-chart');
  Object.assign(chart, { type: 'bar', height: '16rem', labels, datasets, zoomable: true, withOverview: true, ...options });
  page.append(chart);
  await waitUntil(() => parts(chart, 'bar').length > 0 || parts(chart, 'point').length > 0);
  await settle(chart);
  return chart;
}
const scope = (): Promise<HTMLElement> => fixture<HTMLElement>(html`<div style="width:600px"></div>`);

const signal = (getPoint: LyraPreparedSeriesData['getPoint']): LyraPreparedSeriesData => ({ kind: 'series', revision: 'first', getPoint,
  series: [{ id: 's', label: 'Signal', counts: { sourceCount: 1000, validCount: 1000, invalidCount: 0 },
    xDomain: { min: 0, max: 999_000 }, yDomain: { min: 0, max: 9 },
    samples: [0, 999].map((index, ordinal) => ({ x: index * 1000, y: ordinal * 9, sourceIndex: index, breakBefore: ordinal === 0 })) }] });

/** Where the marks and tick labels are, and what each label shows of its text. */
const layout = (chart: LyraLiteChart): string[] => [...parts(chart, 'axis-label'), ...parts(chart, 'bar')].map(node =>
  [...['x', 'y', 'height', 'data-label-extent'].map(name => node.getAttribute(name)), node.textContent!.trim()].join(' '));

/** Presses, moves and releases one pointer over the plot or the overview strip. */
function pointer(target: Element, init: PointerEventInit = {}): (type: string, clientX: number) => void {
  const box = target.getBoundingClientRect();
  return (type, clientX) => target.dispatchEvent(new PointerEvent(`pointer${type}`, { bubbles: true, composed: true, cancelable: true,
    pointerId: 5, pointerType: 'mouse', isPrimary: true, button: 0, clientY: box.top + box.height / 2, clientX, ...init }));
}
const centerOf = (chart: LyraLiteChart, index: number): number => {
  const box = root(chart).querySelector(`[part~="bar"][data-index="${index}"]`)!.getBoundingClientRect();
  return box.left + box.width / 2;
};

/** The writes an application makes on an ancestor while its own state changes. */
async function restyle(page: HTMLElement, chart: LyraLiteChart): Promise<void> {
  page.classList.toggle('lite-busy');
  page.style.setProperty('--app-progress', String(Math.random()));
  await settle(chart);
}

describe('lr-lite-chart while an ancestor is restyled', () => {
  it('renders again only for a style it reads', async () => {
    const page = await scope();
    let formatted = 0;
    const chart = await mount(page, { formatter: ({ value }) => { formatted++; return String(value); } });
    const unrelated = document.createElement('style');
    unrelated.textContent = '.lite-unrelated { color: red; }';
    try {
      formatted = 0;
      await restyle(page, chart);
      document.head.append(unrelated);
      await settle(chart);
      expect(formatted, 'after unrelated writes').to.equal(0);
      page.classList.add('lite-large');
      await settle(chart);
      expect(formatted, 'after a new tick size').to.be.greaterThan(0);
    } finally { unrelated.remove(); }
  });

  it('keeps a drag of the overview window going, also when the listener for its own event restyles the page', async () => {
    const page = await scope();
    const chart = await mount(page, { xRange: { startIndex: 1, endIndex: 3 } });
    chart.addEventListener('lr-zoom', () => page.classList.toggle('lite-zooming'));
    const strip = parts(chart, 'overview')[0]!.getBoundingClientRect();
    const step = strip.width / labels.length;
    const send = pointer(parts(chart, 'overview-window')[0]!);
    const start = strip.left + step * 2.5;
    send('down', start);
    const windows: unknown[] = [];
    for (const moved of [1, 2, 3]) {
      send('move', start + step * moved);
      await restyle(page, chart);
      windows.push(shown(chart));
    }
    send('up', start + step * 3);
    expect(windows).to.deep.equal([[2, 4], [3, 5], [4, 6]]);
  });

  it('keeps a Shift drag panning the plot', async () => {
    const page = await scope();
    const chart = await mount(page, { xRange: { startIndex: 4, endIndex: 7 } });
    const send = pointer(root(chart).querySelector('svg')!, { shiftKey: true });
    const start = centerOf(chart, 5);
    const pitch = centerOf(chart, 6) - start;
    send('down', start);
    const windows: unknown[] = [];
    for (const moved of [1, 2, 3]) {
      send('move', start + pitch * moved);
      await restyle(page, chart);
      windows.push(shown(chart));
    }
    send('up', start + pitch * 3);
    expect(windows).to.deep.equal([[3, 6], [2, 5], [1, 4]]);
  });

  it('keeps a dragged and a keyboard range selection until it is applied', async () => {
    const page = await scope();
    const chart = await mount(page);
    const send = pointer(root(chart).querySelector('svg')!);
    send('down', centerOf(chart, 2));
    send('move', centerOf(chart, 4));
    await restyle(page, chart);
    expect(parts(chart, 'zoom-selection').length, 'dragged selection').to.equal(1);
    send('move', centerOf(chart, 6));
    await restyle(page, chart);
    send('up', centerOf(chart, 6));
    await settle(chart);
    expect(shown(chart)).to.deep.equal([2, 6]);

    chart.resetZoom();
    await settle(chart);
    await focusByKeyboard(root(chart).querySelector<SVGElement>('[data-mark-index][tabindex="0"]')! as unknown as HTMLElement);
    await sendKeys({ press: 'Home' });
    await sendKeys({ press: 'Shift+ArrowRight' });
    await sendKeys({ press: 'Shift+ArrowRight' });
    await restyle(page, chart);
    expect(parts(chart, 'zoom-selection').length, 'keyboard selection').to.equal(1);
    await sendKeys({ press: 'Enter' });
    await settle(chart);
    expect(shown(chart)).to.deep.equal([0, 2]);
  });

  it('completes a pending reveal of a source point', async () => {
    const page = await scope();
    let resolve!: (point: { x: number; y: number }) => void;
    const chart = await mount(page, { type: 'line', preparedData: signal(() => new Promise(done => { resolve = done; })) });
    const revealed = chart.revealSourcePoint({ seriesId: 's', sourceIndex: 500 });
    await settle(chart);
    await restyle(page, chart);
    resolve({ x: 500_000, y: 5 });
    expect(await revealed).to.equal(true);
  });

  it('writes its table and point list again for a new language or new strings', async () => {
    const page = await scope();
    page.lang = 'en';
    const values = labels.map((_, index) => index + 1_234_567.5);
    const chart = await mount(page, { datasets: [{ label: 'Intake', data: values }, { label: 'Backlog', data: values }] });
    const points = await mount(page, { type: 'line', preparedData: signal(() => null) });
    const table = () => parts(chart, 'table')[0]!.textContent;
    const list = () => parts(points, 'data-list')[0]!.textContent;
    expect(table()).to.include('1,234,567.5');
    expect(list()).to.include('999,000');
    // Indian English groups the digits differently.
    page.lang = 'en-IN';
    await settle(chart);
    await settle(points);
    expect(table()).to.include('12,34,567.5');
    expect(list()).to.include('9,99,000');
    points.strings = { chartPointCoordinates: 'at {x} and {y}' };
    await points.updateComplete;
    expect(list()).to.include('at 9,99,000 and 9');
  });

  it('repaints at once when the color mode switches, without ending a drag', async () => {
    const page = await scope();
    page.setAttribute('data-lr-mode', 'light');
    const chart = await mount(page);
    const paint = (from: LyraLiteChart): string[] => ['bar', 'axis-label'].map(name => getComputedStyle(parts(from, name)[0]!).fill);
    const light = paint(chart);
    const send = pointer(root(chart).querySelector('svg')!);
    send('down', centerOf(chart, 2));
    send('move', centerOf(chart, 4));
    page.setAttribute('data-lr-mode', 'dark');
    const dark = paint(chart);
    expect(dark[0]).to.not.equal(light[0]);
    expect(dark[1]).to.not.equal(light[1]);
    await settle(chart);
    expect(paint(chart)).to.deep.equal(dark);
    expect(parts(chart, 'zoom-selection').length).to.equal(1);
    send('up', centerOf(chart, 4));
    expect(paint(await mount(page)), 'a chart that started in dark mode').to.deep.equal(dark);
  });

  for (const [change, name] of [['tick size', 'lite-large'], ['inherited letter spacing', 'lite-spaced'], ['part style', 'lite-part']] as const) {
    it(`lays the plot and its labels out again for a new ${change}`, async () => {
      const page = await scope();
      const chart = await mount(page);
      const before = layout(chart);
      page.classList.add(name);
      await settle(chart);
      expect(layout(chart)).to.not.deep.equal(before);
      expect(layout(chart)).to.deep.equal(layout(await mount(page)));
      page.classList.remove(name);
      await settle(chart);
      expect(layout(chart)).to.deep.equal(before);
    });
  }

  it('fits its labels to a font that arrives together with a new selection', async () => {
    const page = await scope();
    const chart = await mount(page);
    page.classList.add('lite-part');
    chart.selectedIndices = [1];
    await settle(chart);
    expect(layout(chart)).to.deep.equal(layout(await mount(page, { selectedIndices: [1] })));
  });

  it('fits labels that changed while an ancestor kept the chart hidden', async () => {
    const page = await scope();
    const chart = await mount(page);
    page.classList.add('lite-off');
    chart.labels = labels.map(label => `${label} of the northern region`);
    await chart.updateComplete;
    page.classList.remove('lite-off');
    await settle(chart);
    expect(layout(chart)).to.deep.equal(layout(await mount(page, { labels: [...chart.labels] })));
  });
});
