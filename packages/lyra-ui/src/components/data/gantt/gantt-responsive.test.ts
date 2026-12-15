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
      expect(calls).to.deep.equal([]);
      await setReducedMotion('no-preference');
      el.scrollToDate('2026-03-12');
      expect(calls).to.deep.equal(['smooth']);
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
});
