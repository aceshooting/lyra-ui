import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-page-rail.js';
import type { LyraPageRail, LyraPageViewerSnapshot, PageThumbnailSource } from '../../lr-page-rail.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

function key(el: LyraPageRail, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, composed: true, cancelable: true, ...init });
  el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(event);
  return event;
}

function rows(el: LyraPageRail): HTMLElement[] {
  const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list');
  return [...(list?.shadowRoot?.querySelectorAll<HTMLElement>('[part~="page"]') ?? [])];
}

function focusedRowIndex(el: LyraPageRail): number {
  const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  const active = list.shadowRoot!.activeElement;
  return Number(active?.closest('[data-row-index]')?.getAttribute('data-row-index') ?? -1);
}

class SnapshotViewer extends EventTarget implements PageThumbnailSource {
  page = 1;
  pageViewerSnapshot: LyraPageViewerSnapshot = Object.freeze({ identity: 0, status: 'idle', page: 1, pageCount: 0 });

  renderPageThumbnail(): Promise<boolean> {
    return Promise.resolve(true);
  }

  transition(snapshot: LyraPageViewerSnapshot): void {
    this.pageViewerSnapshot = Object.freeze({ ...snapshot });
    this.page = snapshot.page;
    this.dispatchEvent(new CustomEvent('lr-page-viewer-state-change', { detail: { snapshot: this.pageViewerSnapshot } }));
  }
}

describe('lr-page-rail keyboard and snapshot edges', () => {
  it('leaves Shift+Arrow to the page instead of moving the roving row', async () => {
    const el = await fixture<LyraPageRail>(html`<lr-page-rail page-count="6"></lr-page-rail>`);
    await waitUntil(() => rows(el).length > 2);
    await focusByKeyboard(rows(el)[1]!);
    const extend = key(el, { key: 'ArrowDown', shiftKey: true });
    expect(extend.defaultPrevented).to.equal(false);
    expect(focusedRowIndex(el)).to.equal(1);
    const move = key(el, { key: 'ArrowDown' });
    expect(move.defaultPrevented).to.equal(true);
    await waitUntil(() => focusedRowIndex(el) === 2);
  });

  it('does not claim navigation keys while no page row holds focus', async () => {
    const el = await fixture<LyraPageRail>(html`<lr-page-rail page-count="4"></lr-page-rail>`);
    await waitUntil(() => rows(el).length === 4);
    const down = key(el, { key: 'ArrowDown' });
    const end = key(el, { key: 'End' });
    expect([down.defaultPrevented, end.defaultPrevented]).to.deep.equal([false, false]);
    expect(focusedRowIndex(el)).to.equal(-1);
  });

  it('does not claim navigation keys on an empty rail', async () => {
    const el = await fixture<LyraPageRail>(html`<lr-page-rail></lr-page-rail>`);
    const home = key(el, { key: 'Home' });
    expect(home.defaultPrevented).to.equal(false);
    expect(rows(el)).to.have.lengthOf(0);
  });

  it('ignores named keys and letters for page type-ahead', async () => {
    const el = await fixture<LyraPageRail>(html`<lr-page-rail page-count="9" page="4"></lr-page-rail>`);
    await waitUntil(() => rows(el).length === 9);
    let selections = 0;
    el.addEventListener('lr-page-select', () => selections++);
    for (const name of ['Escape', 'F2', 'a', 'Z', '-']) {
      const event = key(el, { key: name });
      expect(event.defaultPrevented, name).to.equal(false);
    }
    expect(el.page).to.equal(4);
    expect(selections).to.equal(0);
    key(el, { key: '7' });
    expect(el.page).to.equal(7);
    expect(selections).to.equal(1);
  });

  it('keeps the snapshot page when a snapshot viewer also reports a legacy page change', async () => {
    const viewer = new SnapshotViewer();
    viewer.transition({ identity: 3, status: 'ready', page: 2, pageCount: 6 });
    const el = await fixture<LyraPageRail>(html`<lr-page-rail .viewer=${viewer}></lr-page-rail>`);
    expect(el.page).to.equal(2);
    viewer.dispatchEvent(new CustomEvent('lr-page-change', { detail: { page: 5 } }));
    viewer.dispatchEvent(new CustomEvent('lr-load', { detail: { pageCount: 40 } }));
    await el.updateComplete;
    expect(el.page).to.equal(2);
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { source: { count: number } };
    expect(list.source.count).to.equal(6);
    viewer.transition({ identity: 3, status: 'ready', page: 5, pageCount: 6 });
    await el.updateComplete;
    expect(el.page).to.equal(5);
  });
});
