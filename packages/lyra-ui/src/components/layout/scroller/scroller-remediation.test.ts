import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-scroller.js';
import type { LyraScroller } from './scroller.class.js';

describe('scroller controls at an edge', () => {
  it('moves focus to the viewport instead of dropping it when the focused control disables', async () => {
    const el = await fixture<LyraScroller>(html`<lr-scroller controls label="Items" style="inline-size: 100px">
      <div style="inline-size: 500px">wide content</div></lr-scroller>`);
    const previous = el.shadowRoot!.querySelector('[part~="previous"]') as HTMLButtonElement;
    const next = el.shadowRoot!.querySelector('[part~="next"]') as HTMLButtonElement;
    await waitUntil(() => previous.disabled && !next.disabled, 'edges settle');
    await focusByKeyboard(next);
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    viewport.scrollTo({ left: viewport.scrollWidth });
    await waitUntil(() => next.disabled, 'the end edge is reached');
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(el.shadowRoot!.activeElement === viewport).to.equal(true);
  });
});

describe('scroller native scrollbar with its own controls', () => {
  const viewportOf = (el: LyraScroller) => el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;

  it('hides the native scrollbar of a horizontal strip with controls and keeps it scrollable', async () => {
    const el = await fixture<LyraScroller>(html`<lr-scroller controls label="Items" style="inline-size: 120px">
      <div style="inline-size: 500px">wide content</div></lr-scroller>`);
    const viewport = viewportOf(el);
    expect(viewport.scrollWidth).to.be.greaterThan(viewport.clientWidth);
    expect(getComputedStyle(viewport).scrollbarWidth).to.equal('none');
    viewport.scrollTo({ left: 40, behavior: 'instant' });
    expect(viewport.scrollLeft).to.be.greaterThan(0);
  });

  it('keeps the native scrollbar without controls and on a vertical scroller with controls', async () => {
    const plain = await fixture<LyraScroller>(html`<lr-scroller label="Items" style="inline-size: 120px">
      <div style="inline-size: 500px">wide content</div></lr-scroller>`);
    const vertical = await fixture<LyraScroller>(html`<lr-scroller controls orientation="vertical" label="Items" style="block-size: 120px">
      <div style="block-size: 500px">tall content</div></lr-scroller>`);
    // The Firefox launcher reports 'none' for every element, so only a truthful engine can tell.
    const probe = document.createElement('div');
    probe.style.scrollbarWidth = 'thin';
    document.body.append(probe);
    const truthful = getComputedStyle(probe).scrollbarWidth === 'thin';
    probe.remove();
    if (!truthful) return;
    expect([getComputedStyle(viewportOf(plain)).scrollbarWidth, getComputedStyle(viewportOf(vertical)).scrollbarWidth])
      .to.deep.equal(['auto', 'auto']);
  });
});

describe('scroller layout without controls', () => {
  const box = (el: LyraScroller, part: string): DOMRect =>
    el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!.getBoundingClientRect();

  it('gives the viewport the whole track on both axes, with no gutters reserved for absent controls', async () => {
    const narrow = await fixture<LyraScroller>(html`<lr-scroller label="Items" style="inline-size: 300px; --lr-scroller-controls-gap: 12px">
      <span>Short</span></lr-scroller>`);
    const wide = await fixture<LyraScroller>(html`<lr-scroller label="Items" style="inline-size: 300px; --lr-scroller-controls-gap: 12px">
      <div style="inline-size: 900px">Wide</div></lr-scroller>`);
    const tall = await fixture<HTMLElement>(html`<div style="block-size: 300px"><lr-scroller orientation="vertical" label="Items"
      style="--lr-scroller-controls-gap: 12px"><div style="block-size: 900px">Tall</div></lr-scroller></div>`);
    const vertical = tall.querySelector<LyraScroller>('lr-scroller')!;
    expect([
      Math.round(box(narrow, 'viewport').width),
      Math.round(box(wide, 'viewport').width),
      Math.round(box(vertical, 'viewport').height),
    ]).to.deep.equal([
      Math.round(box(narrow, 'base').width),
      Math.round(box(wide, 'base').width),
      Math.round(box(vertical, 'base').height),
    ]);
  });

  it('keeps the controls gap between the viewport and its controls', async () => {
    const el = await fixture<LyraScroller>(html`<lr-scroller controls label="Items" style="inline-size: 300px; --lr-scroller-controls-gap: 12px">
      <div style="inline-size: 900px">Wide</div></lr-scroller>`);
    const previous = el.shadowRoot!.querySelector<HTMLElement>('[part~="previous"]')!.getBoundingClientRect();
    expect(Math.round(box(el, 'viewport').left - previous.right)).to.equal(12);
  });
});

describe('scroller reconnect', () => {
  it('re-measures its edges after a reconnect when no resize observation arrives', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-scroller controls label="Items" style="inline-size: 120px">
      <div style="inline-size: 500px">wide content</div></lr-scroller></div>`);
    const el = wrapper.querySelector<LyraScroller>('lr-scroller')!;
    const next = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next"]')!;
    await waitUntil(() => !next.disabled, 'the first measurement enables next');
    const saved = window.ResizeObserver;
    Reflect.set(window, 'ResizeObserver', undefined);
    try {
      el.remove();
      await el.updateComplete;
      wrapper.append(el);
      await waitUntil(() => !next.disabled, 'the reconnect measures without an observer', { timeout: 500 });
    } finally {
      Reflect.set(window, 'ResizeObserver', saved);
    }
  });

  it('contains block overscroll on a vertical viewport', async () => {
    const el = await fixture<LyraScroller>(html`<lr-scroller orientation="vertical" label="Items" style="block-size: 120px">
      <div style="block-size: 500px">tall content</div></lr-scroller>`);
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    expect(getComputedStyle(viewport).overscrollBehaviorBlock).to.equal('contain');
  });
});
