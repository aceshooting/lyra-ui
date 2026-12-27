import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { setVirtualListCompositionProfile } from '../../../internal/virtual-list-composition.js';
import '../../lr-virtual-list.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';
import { LoadMore } from './virtual-list.stories.js';

const variableHeight = (index: number): number => (index % 2 === 0 ? 44 : 84);
const tallHeight = (index: number): number => (index % 2 === 0 ? 96 : 124);

beforeEach(async () => {
  await setReducedMotion('no-preference');
});

afterEach(async () => {
  await setReducedMotion('no-preference');
});

describe('lr-virtual-list reduced-motion and CSS smooth scrolling', () => {
  it('overrides consumer ::part(base) smooth scrolling under reduced motion', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <style>
          .smooth-override::part(base) {
            scroll-behavior: smooth;
          }
        </style>
        <lr-virtual-list
          class="smooth-override"
          style="--lr-virtual-list-height:200px"
          .items=${Array.from({ length: 20 }, (_, index) => index)}
          .renderItem=${(item: unknown) => html`<div style="height:40px">${item}</div>`}
        ></lr-virtual-list>
      </div>
    `);
    const el = wrapper.querySelector<LyraVirtualList>('lr-virtual-list')!;
    await el.updateComplete;
    const base = el.scrollContainer!;
    expect(getComputedStyle(base).scrollBehavior).to.equal('smooth');

    el.setAttribute('data-lr-motion', 'reduce');
    expect(getComputedStyle(base).scrollBehavior).to.equal('auto');
    el.removeAttribute('data-lr-motion');
    expect(getComputedStyle(base).scrollBehavior).to.equal('smooth');

    await setReducedMotion('reduce');
    expect(getComputedStyle(base).scrollBehavior).to.equal('auto');
  });

  for (const mode of ['prefers-reduced-motion', 'host-attr', 'ancestor-attr', 'explicit-instant'] as const) {
    it(`settles variable-height jumps promptly under CSS smooth scrolling (${mode})`, async () => {
      if (mode === 'prefers-reduced-motion') await setReducedMotion('reduce');
      const wrapper = await fixture<HTMLElement>(html`
        <div data-lr-motion=${mode === 'ancestor-attr' ? 'reduce' : 'system'}>
          <style>
            .smooth-jump::part(base) {
              scroll-behavior: smooth;
            }
          </style>
          <lr-virtual-list
            class="smooth-jump"
            data-lr-motion=${mode === 'host-attr' ? 'reduce' : 'system'}
            style="--lr-virtual-list-height:240px"
            .items=${Array.from({ length: 300 }, (_, index) => index)}
            .keyFunction=${(item: unknown) => Number(item)}
            .renderItem=${(item: unknown) => html`<div style="height:${tallHeight(Number(item))}px">Row ${item}</div>`}
          ></lr-virtual-list>
        </div>
      `);
      const el = wrapper.querySelector<LyraVirtualList>('lr-virtual-list')!;
      if (mode === 'ancestor-attr') el.removeAttribute('data-lr-motion');
      for (let frame = 0; frame < 6; frame += 1) await nextFrame();
      await el.updateComplete;

      const base = el.scrollContainer!;
      el.scrollToIndex(240, {
        align: 'start',
        behavior: mode === 'explicit-instant' ? 'instant' : 'smooth',
      });
      for (let frame = 0; frame < 5; frame += 1) await nextFrame();
      await el.updateComplete;

      const row = el.renderedRows.find((candidate) => candidate.dataset['rowIndex'] === '240');
      expect(row === undefined, 'target row mounted within 5 frames').to.equal(false);
      const topDelta = row!.getBoundingClientRect().top - base.getBoundingClientRect().top;
      expect(topDelta, 'target row aligned without a 150ms stall').to.be.closeTo(0, 2);
    });
  }

  for (const mode of ['ancestor-attr', 'explicit-instant'] as const) {
    it(`keeps a focused tall row in view during an instant jump under CSS smooth scrolling (${mode})`, async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div data-lr-motion=${mode === 'ancestor-attr' ? 'reduce' : 'system'}>
          <style>
            .smooth-focus::part(base) {
              scroll-behavior: smooth;
            }
          </style>
          <lr-virtual-list
            class="smooth-focus"
            style="--lr-virtual-list-height:240px"
            .items=${Array.from({ length: 300 }, (_, index) => index)}
            .keyFunction=${(item: unknown) => Number(item)}
            .renderItem=${(item: unknown) =>
              html`<div style="height:140px;box-sizing:border-box"><button type="button">Row ${item}</button></div>`}
          ></lr-virtual-list>
        </div>
      `);
      const el = wrapper.querySelector<LyraVirtualList>('lr-virtual-list')!;
      for (let frame = 0; frame < 6; frame += 1) await nextFrame();
      await el.updateComplete;

      const base = el.scrollContainer!;
      el.scrollToIndex(299, {
        align: 'end',
        behavior: mode === 'explicit-instant' ? 'instant' : 'auto',
      });
      await nextFrame();
      await el.updateComplete;

      const mounted = el.renderedRows.find((candidate) => candidate.dataset['rowIndex'] === '299');
      expect(mounted === undefined, 'row 299 mounted on frame 1').to.equal(false);
      mounted!.querySelector<HTMLButtonElement>('button')!.focus();

      await waitUntil(() => {
        const row = el.renderedRows.find((candidate) => candidate.dataset['rowIndex'] === '299');
        if (!row) return false;
        const rowRect = row.getBoundingClientRect();
        const vpRect = base.getBoundingClientRect();
        return rowRect.top >= vpRect.top - 2 && rowRect.bottom <= vpRect.bottom + 2;
      }, 'focused tall row lands inside the viewport', { timeout: 2000 });
    });
  }
});

describe('lr-virtual-list page smooth scroll after an instant jump', () => {
  for (const kind of ['own', 'external'] as const) {
    for (const mode of ['instant', 'prefers-reduced-motion', 'data-lr-motion'] as const) {
      it(`preserves a smooth scroll by a page that has already moved (${kind}, ${mode})`, async () => {
        if (mode === 'prefers-reduced-motion') await setReducedMotion('reduce');
        const root = await fixture<HTMLElement>(html`
          <div
            data-lr-motion=${mode === 'data-lr-motion' ? 'reduce' : 'system'}
            style=${kind === 'external' ? 'height:240px;overflow:auto' : ''}
          >
            <lr-virtual-list
              style="--lr-virtual-list-height:240px"
              .items=${Array.from({ length: 300 }, (_, index) => index)}
              .keyFunction=${(item: unknown) => Number(item)}
              .renderItem=${(item: unknown) =>
                html`<div style="height:${variableHeight(Number(item))}px">Row ${item}</div>`}
            ></lr-virtual-list>
          </div>
        `);
        const el = root.querySelector<LyraVirtualList>('lr-virtual-list')!;
        if (kind === 'external') el.scrollElement = root;
        for (let frame = 0; frame < 6; frame += 1) await nextFrame();
        await el.updateComplete;

        const scroller = kind === 'external' ? root : el.scrollContainer!;
        // Start from an ordinary task outside the previous animation frame callback.
        await new Promise((resolve) => setTimeout(resolve, 10));
        el.scrollToIndex(80, {
          align: 'start',
          behavior: mode === 'instant' ? 'instant' : 'smooth',
        });
        // The first step of a smooth scroll comes frames later; a row measured before it would still win.
        scroller.scrollTop += 4;
        scroller.scrollTo({ top: 6500, behavior: 'smooth' });

        await waitUntil(
          () => Math.abs(scroller.scrollTop - 6500) <= 5,
          'page smooth scroll reached 6500',
          { timeout: 4000 },
        ).catch(() => {
          expect(scroller.scrollTop, 'page smooth scroll settled at target').to.be.closeTo(6500, 5);
        });
      });
    }
  }
});

describe('lr-virtual-list composed pre-first-render jump', () => {
  it('reaches the target row without triggering a Lit change-in-update warning', async () => {
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(' '));
      originalWarn.apply(console, args);
    };
    try {
      const parent = await fixture<HTMLElement>(html`<div></div>`);
      const el = document.createElement('lr-virtual-list') as LyraVirtualList;
      el.style.setProperty('--lr-virtual-list-height', '200px');
      el.rowHeight = 40;
      el.items = Array.from({ length: 400 }, (_, index) => index);
      el.keyFunction = (item: unknown) => Number(item);
      el.renderItem = (item: unknown) => html`<div style="height:40px">Row ${item}</div>`;
      setVirtualListCompositionProfile(el, { maxRows: 12 });
      parent.append(el);
      el.scrollToIndex(250, { align: 'start', behavior: 'instant' });
      expect(el.hasUpdated).to.equal(false);

      for (let frame = 0; frame < 6; frame += 1) await nextFrame();
      await el.updateComplete;

      expect(el.renderedRows.some((row) => row.dataset['rowIndex'] === '250')).to.equal(true);
      expect(el.scrollContainer!.scrollTop).to.be.closeTo(el.offsetForIndex(250), 1.5);
      expect(
        warnings.filter((message) => message.includes('change-in-update') || message.includes('scheduled an update')),
      ).to.deep.equal([]);
    } finally {
      console.warn = originalWarn;
    }
  });
});

describe('lr-virtual-list LoadMore story', () => {
  it('scrolls to the bottom without triggering a Lit change-in-update warning', async () => {
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(' '));
      originalWarn.apply(console, args);
    };
    try {
      const template = LoadMore.render!({}, {} as never);
      const container = await fixture<HTMLElement>(html`<div>${template}</div>`);
      const el = container.querySelector<LyraVirtualList>('lr-virtual-list')!;
      for (let frame = 0; frame < 6; frame += 1) await nextFrame();
      await el.updateComplete;

      const loadMoreEvent = oneEvent(el, 'lr-load-more');
      el.scrollToIndex(39, { align: 'end', behavior: 'instant' });
      await loadMoreEvent;
      await nextFrame();
      await el.updateComplete;

      expect(el.loading).to.equal(true);
      expect(
        warnings.filter((message) => message.includes('change-in-update') || message.includes('scheduled an update')),
      ).to.deep.equal([]);
    } finally {
      console.warn = originalWarn;
    }
  });
});
