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
