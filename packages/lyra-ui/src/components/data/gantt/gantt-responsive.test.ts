import { expect, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { TASKS, mountGantt, root } from '../../../../test/gantt-fixtures.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';

const shown = (element: Element | null) => Boolean(element && element.getClientRects().length && getComputedStyle(element).display !== 'none');
const overflow = (el: Element) => el.getBoundingClientRect().width - (el.parentElement?.getBoundingClientRect().width ?? 0);
const tasks = (width: string) => mountGantt(html`<lr-gantt time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
  .tasks=${[...TASKS, { id: 'long', title: 'A very long translated task title that keeps going well past the column', start: '2026-03-03', end: '2026-03-04' }]}
  .columns=${[{ field: 'title' }, { field: 'start' }, { field: 'progress' }]}></lr-gantt>`, width);

describe('<lr-gantt> responsive', () => {
  it('shows every column at a wide allocation', async () => {
    const el = await tasks('60rem');
    expect([...root(el).querySelectorAll('[part="column-header"]')].filter(shown)).to.have.length(3);
    expect(shown(root(el).querySelector('[part="splitter"]'))).to.equal(true);
  });

  it('keeps only the title column below 40rem and hides the splitter below 30rem', async () => {
    const el = await tasks('35rem');
    expect([...root(el).querySelectorAll('[part="column-header"]')].filter(shown)).to.have.length(1);
    const narrow = await tasks('25rem');
    expect(shown(root(narrow).querySelector('[part="splitter"]'))).to.equal(false);
  });

  it('fits 320px and hides the table visually below 20rem while keeping row headers', async () => {
    const fits = await tasks('320px');
    expect(overflow(fits)).to.be.at.most(0.5);
    await expect(fits).to.be.accessible();
    const el = await tasks('300px');
    const header = root(el).querySelector('[role="rowheader"]')!;
    expect(root(el).querySelector('[part="table"]')!.getBoundingClientRect().width).to.be.at.most(1);
    expect(header.textContent!.trim()).to.equal('Plan');
    expect(overflow(el)).to.be.at.most(0.5);
    expect(root(el).querySelector('[part="today-button"] .label')!.getClientRects()).to.have.length(0);
    await expect(el).to.be.accessible();
  });

  it('compacts with an enlarged root font and shrinks to fit', async () => {
    const original = document.documentElement.style.fontSize;
    const base = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const width = `${45 * base}px`;
    const normal = await tasks(width);
    expect([...root(normal).querySelectorAll('[part="column-header"]')].filter(shown)).to.have.length(3);
    document.documentElement.style.fontSize = `${base * 1.5}px`;
    try {
      const el = await tasks(width);
      expect([...root(el).querySelectorAll('[part="column-header"]')].filter(shown)).to.have.length(1);
    } finally {
      document.documentElement.style.fontSize = original;
    }
    const el = await mountGantt(html`<div style="display: grid; place-items: center; inline-size: 30rem"><lr-gantt .tasks=${TASKS}></lr-gantt></div>`);
    expect(el.getBoundingClientRect().width).to.be.greaterThan(100);
  });

  it('scrolls without smooth motion under reduced motion and smoothly otherwise', async () => {
    const el = await tasks('30rem');
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    const calls: (ScrollBehavior | undefined)[] = [];
    const original = body.scrollTo.bind(body);
    body.scrollTo = ((options: ScrollToOptions) => { calls.push(options.behavior); original(options); }) as typeof body.scrollTo;
    try {
      await setReducedMotion('reduce');
      el.scrollToDate('2026-03-10');
      expect(calls).to.deep.equal(['instant']);
      await setReducedMotion('no-preference');
      el.scrollToDate('2026-03-12');
      expect(calls).to.deep.equal(['instant', 'smooth']);
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('keeps bars bordered, progress readable, and conflict arrows in CanvasText under forced colors', async () => {
    await setForcedColors('active');
    try {
      const el = await mountGantt(html`<lr-gantt time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
        .tasks=${TASKS} .dependencies=${[{ from: 'review', to: 'spec' }]}></lr-gantt>`, '60rem');
      const spec = root(el).querySelector<HTMLElement>('[data-bar="spec"]')!;
      const progress = spec.querySelector<HTMLElement>('[part="progress"]')!;
      const arrow = root(el).querySelector<SVGPathElement>('.arrow path')!;
      const conflictArrow = root(el).querySelector<SVGPathElement>('.arrow.conflict path')!;
      expect(getComputedStyle(spec).borderTopStyle).to.equal('solid');
      // Progress renders as a thin bottom accent strip rather than filling behind the label.
      expect(progress.getBoundingClientRect().height).to.be.at.most(4);
      expect(getComputedStyle(conflictArrow).fill).to.equal(getComputedStyle(arrow).fill);
    } finally {
      await setForcedColors('none');
    }
  });

  it('synchronizes aria-colcount, roving tabindex, and keyboard navigation across responsive widths', async () => {
    const el = await tasks('60rem');
    const wrapper = el.parentElement!;
    const grid = () => root(el).querySelector('[data-grid]')!;
    expect(grid().getAttribute('aria-colcount')).to.equal('4');
    // Focus column 1 (Start) at wide width.
    const startCell = root(el).querySelector<HTMLElement>('[data-row="0"] [data-col="1"]')!;
    await focusByKeyboard(root(el).querySelector<HTMLElement>('[data-grid] [tabindex="0"]')!);
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect((root(el).activeElement as HTMLElement | null)?.dataset['col']).to.equal('1');
    expect(startCell.dataset['col']).to.equal('1');

    // Shrink below 40rem: non-title columns hide, aria-colcount drops to 2, focus repairs to a visible stop.
    wrapper.style.inlineSize = '35rem';
    await waitUntil(() => grid().getAttribute('aria-colcount') === '2');
    await el.updateComplete;
    const stopAt35 = root(el).querySelector<HTMLElement>('[data-grid] [tabindex="0"]')!;
    expect(shown(stopAt35)).to.equal(true);
    expect(root(el).activeElement !== null).to.equal(true);
    // Home -> title col 0; ArrowRight from leaf title goes directly to timeline bar (not hidden col 1).
    await sendKeys({ press: 'Home' });
    await el.updateComplete;
    expect((root(el).activeElement as HTMLElement | null)?.dataset['col']).to.equal('0');
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect((root(el).activeElement as HTMLElement | null)?.dataset['bar']).to.equal('spec');

    // Shrink below 20rem: table hides visually (matching withoutTable), tabindex="0" stays on the bar.
    wrapper.style.inlineSize = '300px';
    await waitUntil(() => root(el).querySelector('[data-row="0"] [part="row-header"]')!.getAttribute('tabindex') === null);
    await el.updateComplete;
    expect(grid().getAttribute('aria-colcount')).to.equal('2');
    const stopAt300 = root(el).querySelector<HTMLElement>('[data-grid] [tabindex="0"]')!;
    expect(stopAt300.dataset['bar']).to.equal('spec');
  });

  for (const [name, style] of [
    ['padding', 'display: block; box-sizing: border-box; inline-size: 41rem; padding-inline: 1rem'],
    ['a border', 'display: block; box-sizing: content-box; inline-size: 39rem; border-inline: 1rem solid'],
    ['a transform', 'display: block; inline-size: 35rem; transform: scale(1.2); transform-origin: 0 0'],
  ] as const) {
    it(`keeps keyboard columns in step with the shown columns after a scale change on a host with ${name}`, async () => {
      const el = await mountGantt(html`<lr-gantt style=${style} time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
        .tasks=${TASKS} .columns=${[{ field: 'title' }, { field: 'start' }, { field: 'progress' }]}></lr-gantt>`);
      const grid = root(el).querySelector('[data-grid]')!;
      await waitUntil(() => grid.getAttribute('aria-colcount') === '2');
      el.scale = 'week';
      await el.updateComplete;
      await new Promise(resolve => setTimeout(resolve, 0));
      await el.updateComplete;
      expect([...root(el).querySelectorAll('[part="column-header"]')].filter(shown)).to.have.length(1);
      expect(grid.getAttribute('aria-colcount')).to.equal('2');
      await focusByKeyboard(root(el).querySelector<HTMLElement>('[data-grid] [tabindex="0"]')!);
      await sendKeys({ press: 'ArrowDown' });
      await sendKeys({ press: 'ArrowRight' });
      await el.updateComplete;
      const focused = root(el).activeElement as HTMLElement | null;
      expect(focused?.dataset['bar']).to.equal('spec');
      expect(shown(focused)).to.equal(true);
    });
  }

  it('follows root font-size changes while the host keeps its size', async () => {
    const rootStyle = document.documentElement.style;
    const original = rootStyle.fontSize;
    const base = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const el = await tasks(`${base * 50}px`);
    // A fixed height too: otherwise the taller rows resize the host and hide a stale type size.
    el.style.blockSize = '400px';
    await new Promise(resolve => setTimeout(resolve, 50));
    const count = () => root(el).querySelector('[data-grid]')!.getAttribute('aria-colcount');
    const headers = () => [...root(el).querySelectorAll('[part="column-header"]')].filter(shown).length;
    expect([count(), headers()]).to.deep.equal(['4', 3]);
    try {
      rootStyle.fontSize = `${base * 1.5}px`;
      await waitUntil(() => count() === '2', 'columns follow the larger type');
      expect(headers()).to.equal(1);
      rootStyle.fontSize = `${base}px`;
      await waitUntil(() => count() === '4', 'columns return with the smaller type');
      expect(headers()).to.equal(3);
    } finally {
      rootStyle.fontSize = original;
    }
  });
});
