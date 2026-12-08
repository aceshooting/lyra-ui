import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-page-rail.js';
import type { LyraPageRail } from '../../lr-page-rail.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

function key(el: LyraPageRail, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, composed: true, cancelable: true, ...init });
  el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(event);
  return event;
}

function rows(el: LyraPageRail): HTMLElement[] {
  const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  return [...list.shadowRoot!.querySelectorAll<HTMLElement>('[part~="page"]')];
}

describe('lr-page-rail remediation', () => {
  it('restarts the digit buffer when the typed prefix cannot be a page', async () => {
    const el = await fixture<LyraPageRail>(html`<lr-page-rail page-count="5"></lr-page-rail>`);
    key(el, { key: '1' });
    expect(el.page).to.equal(1);
    key(el, { key: '2' });
    expect(el.page).to.equal(2);
  });

  it('ignores digits typed during IME composition', async () => {
    const el = await fixture<LyraPageRail>(html`<lr-page-rail page-count="5"></lr-page-rail>`);
    key(el, { key: '3', isComposing: true });
    expect(el.page).to.equal(1);
  });

  it('announces a type-ahead jump in mediated mode with lr-page-select', async () => {
    const el = await fixture<LyraPageRail>(html`<lr-page-rail page-count="12"></lr-page-rail>`);
    const selected = oneEvent(el, 'lr-page-select');
    key(el, { key: '7' });
    expect((await selected).detail).to.deep.equal({ page: 7 });
    expect(el.page).to.equal(7);
  });

  it('names the rail with the default for a whitespace-only label', async () => {
    const el = await fixture<LyraPageRail>(html`<lr-page-rail page-count="3" label="   "></lr-page-rail>`);
    const label = el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label');
    expect(label).to.equal('Page thumbnails');
  });

  it('draws page buttons in the host font instead of the UA control font', async () => {
    const el = await fixture<LyraPageRail>(html`
      <lr-page-rail page-count="3" style="--lr-font: Georgia, serif"></lr-page-rail>
    `);
    await waitUntil(() => rows(el).length > 0);
    expect(getComputedStyle(rows(el)[0]!).fontFamily).to.equal(getComputedStyle(el).fontFamily);
  });

  it('keeps the current page distinguishable under forced colors', async () => {
    let active = false;
    try {
      await setForcedColors('active');
      active = matchMedia('(forced-colors: active)').matches;
    } catch {
      active = false;
    }
    try {
      if (!active) return;
      const el = await fixture<LyraPageRail>(html`<lr-page-rail page-count="3" page="2"></lr-page-rail>`);
      await waitUntil(() => rows(el).length > 1);
      const [first, second] = rows(el);
      expect(getComputedStyle(second!).backgroundColor).to.not.equal(getComputedStyle(first!).backgroundColor);
    } finally {
      await setForcedColors('none');
    }
  });
});

function focusedRowIndex(el: LyraPageRail): number {
  const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  const active = list.shadowRoot!.activeElement;
  return Number(active?.closest('[data-row-index]')?.getAttribute('data-row-index') ?? -1);
}

class ThrowingHandleViewer extends EventTarget {
  page = 1;
  disposals = 0;
  pageViewerSnapshot = { identity: 1, status: 'ready' as const, page: 1, pageCount: 2 };
  renderPageThumbnailToContainer(page: number): Promise<{ dispose(): void }> {
    return Promise.resolve({
      dispose: () => {
        this.disposals++;
        if (page === 1) throw new Error('dispose failed');
      },
    });
  }
}

describe('lr-page-rail lifecycle and keyboard remediation', () => {
  it('keeps disposing thumbnails and finishes disconnect when a handle throws', async () => {
    const viewer = new ThrowingHandleViewer();
    const el = await fixture<LyraPageRail>(html`<lr-page-rail .viewer=${viewer}></lr-page-rail>`);
    await waitUntil(() => rows(el).length === 2);
    await waitUntil(() => !rows(el)[1]!.querySelector('lr-skeleton'));
    el.remove();
    expect(viewer.disposals).to.equal(2);
    el.page = 2;
    document.body.append(el);
    await el.updateComplete;
    expect(el.isConnected).to.equal(true);
    el.remove();
  });

  it('normalizes legacy page-change details', async () => {
    const viewer = new EventTarget() as EventTarget & { page: number; renderPageThumbnail(): Promise<boolean> };
    viewer.page = -4;
    viewer.renderPageThumbnail = () => Promise.resolve(true);
    const el = await fixture<LyraPageRail>(html`<lr-page-rail .viewer=${viewer}></lr-page-rail>`);
    expect(el.page).to.equal(1);
    viewer.dispatchEvent(new CustomEvent('lr-page-change'));
    expect(el.page).to.equal(1);
    viewer.dispatchEvent(new CustomEvent('lr-page-change', { detail: { page: 3.7 } }));
    expect(el.page).to.equal(3);
  });

  it('moves focus with arrow, Home and End keys and reveals a typed page', async () => {
    const el = await fixture<LyraPageRail>(html`<lr-page-rail page-count="200"></lr-page-rail>`);
    await waitUntil(() => rows(el).length > 2);
    await focusByKeyboard(rows(el)[0]!);
    const down = key(el, { key: 'ArrowDown' });
    expect(down.defaultPrevented).to.equal(true);
    await waitUntil(() => focusedRowIndex(el) === 1);
    key(el, { key: 'End' });
    await waitUntil(() => focusedRowIndex(el) === 199);
    key(el, { key: 'ArrowUp' });
    await waitUntil(() => focusedRowIndex(el) === 198);
    key(el, { key: 'Home' });
    await waitUntil(() => focusedRowIndex(el) === 0);
    for (const digit of ['1', '5', '0']) key(el, { key: digit });
    expect(el.page).to.equal(150);
    await waitUntil(() => focusedRowIndex(el) === 149);
  });

  it('maintains a single roving tabindex="0" stop across page updates, focus, arrows, and type-ahead', async () => {
    const el = await fixture<LyraPageRail>(html`<lr-page-rail page-count="5" page="2"></lr-page-rail>`);
    await waitUntil(() => rows(el).length === 5);
    const tabStops = () => rows(el).map((button) => button.getAttribute('tabindex'));
    expect(tabStops()).to.deep.equal(['-1', '0', '-1', '-1', '-1']);
    await focusByKeyboard(rows(el)[1]!);
    key(el, { key: 'ArrowDown' });
    await waitUntil(() => focusedRowIndex(el) === 2);
    await waitUntil(() => tabStops()[2] === '0');
    expect(tabStops()).to.deep.equal(['-1', '-1', '0', '-1', '-1']);
    key(el, { key: '5' });
    await waitUntil(() => focusedRowIndex(el) === 4);
    await waitUntil(() => tabStops()[4] === '0');
    expect(tabStops()).to.deep.equal(['-1', '-1', '-1', '-1', '0']);
    el.page = 1;
    await el.updateComplete;
    await waitUntil(() => tabStops()[0] === '0');
    expect(tabStops()).to.deep.equal(['0', '-1', '-1', '-1', '-1']);
    await focusByKeyboard(rows(el)[3]!);
    await waitUntil(() => tabStops()[3] === '0');
    expect(tabStops()).to.deep.equal(['-1', '-1', '-1', '0', '-1']);
  });

  it('overlays the loading skeleton and lets the rail shrink', async () => {
    const viewer = new EventTarget() as EventTarget & { page: number; renderPageThumbnail(): Promise<boolean> };
    viewer.page = 1;
    viewer.renderPageThumbnail = () => new Promise<boolean>(() => {});
    const el = await fixture<LyraPageRail>(html`<lr-page-rail .viewer=${viewer}></lr-page-rail>`);
    viewer.dispatchEvent(new CustomEvent('lr-load', { detail: { pageCount: 1 } }));
    await waitUntil(() => !!rows(el)[0]?.querySelector('lr-skeleton'));
    expect(getComputedStyle(rows(el)[0]!.querySelector('lr-skeleton')!).position).to.equal('absolute');
    expect(getComputedStyle(el).minInlineSize).to.equal('0px');
  });
});
