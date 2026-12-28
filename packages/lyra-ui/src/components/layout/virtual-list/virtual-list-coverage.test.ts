import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setVirtualListCompositionProfile } from '../../../internal/virtual-list-composition.js';
import '../../lr-virtual-list.js';
import type { LyraVirtualList, LyraVirtualListGroup } from './virtual-list.class.js';

const renderText = (item: unknown, index: number) => html`item ${item}#${index}`;
const numberKey = (item: unknown) => item as number;

interface CapturedObserverRecord {
  callback: ResizeObserverCallback;
  observed: Element[];
}

function installCapturingResizeObserver(view: Window): CapturedObserverRecord[] {
  const records: CapturedObserverRecord[] = [];
  class CapturingObserver {
    readonly record: CapturedObserverRecord;
    constructor(callback: ResizeObserverCallback) {
      this.record = { callback, observed: [] };
      records.push(this.record);
    }
    observe(target: Element): void { this.record.observed.push(target); }
    unobserve(): void {}
    disconnect(): void {}
  }
  Object.defineProperty(view, 'ResizeObserver', { configurable: true, value: CapturingObserver });
  return records;
}

describe('lr-virtual-list coverage', () => {
  it('windows correctly under an external scroller once an initially empty list receives rows', async () => {
    const scroller = await fixture<HTMLElement>(html`
      <div style="block-size:200px;overflow:auto">
        <div style="block-size:40px"></div>
        <lr-virtual-list row-height="40" overscan="0" .items=${[] as number[]}
          .renderItem=${renderText} .keyFunction=${numberKey}></lr-virtual-list>
      </div>
    `);
    const el = scroller.querySelector<LyraVirtualList>('lr-virtual-list')!;
    el.scrollElement = scroller;
    await el.updateComplete;
    await nextFrame();
    expect(el.renderedRows.length).to.equal(0);

    el.items = Array.from({ length: 500 }, (_, index) => index);
    await el.updateComplete;
    await waitUntil(() => el.renderedRows.length > 0);
    scroller.scrollTop = 40 + 40 * 100;
    await waitUntil(() => el.renderedRows.some((row) => row.dataset['rowIndex'] === '100'));
    expect(el.renderedRows.length < 50).to.equal(true);
  });

  it('keeps indexed offsets finite when the per-row estimate would overflow', async () => {
    const warningKey = 'virtual-list-scroll-scaling';
    const store = (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings;
    const wasIssued = store?.has(warningKey);
    store?.delete(warningKey);
    const previousWarn = console.warn;
    console.warn = () => undefined;
    let el: LyraVirtualList | undefined;
    try {
      el = await fixture<LyraVirtualList>(html`
        <lr-virtual-list style="--lr-virtual-list-height:200px" row-height="1e300"
          .source=${{ count: 1_000_000_000, itemAt: (index: number) => index }}
          .renderItem=${renderText}></lr-virtual-list>
      `);
      await el.updateComplete;
      expect(Number.isFinite(el.offsetForIndex(1_000_000_000))).to.equal(true);
      expect(el.offsetForIndex(1_000_000_000)).to.equal(Number.MAX_VALUE);
      expect(el.offsetForIndex(1)).to.equal(1e300);
    } finally {
      el?.remove();
      console.warn = previousWarn;
      if (wasIssued) store?.add(warningKey);
      else store?.delete(warningKey);
    }
  });

  it('applies a measurement inline when its realm lost its window before the delivery', async () => {
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe title="List realm" style="width:320px;height:240px"></iframe>`);
    const view = iframe.contentWindow!;
    const doc = iframe.contentDocument!;
    const records: Array<{ callback: ResizeObserverCallback; observed: Element[] }> = [];
    class CapturingObserver {
      readonly record: { callback: ResizeObserverCallback; observed: Element[] };
      constructor(callback: ResizeObserverCallback) {
        this.record = { callback, observed: [] };
        records.push(this.record);
      }
      observe(target: Element): void { this.record.observed.push(target); }
      unobserve(): void {}
      disconnect(): void {}
    }
    Object.defineProperty(view, 'ResizeObserver', { configurable: true, value: CapturingObserver });
    const el = document.createElement('lr-virtual-list') as LyraVirtualList;
    el.style.setProperty('--lr-virtual-list-height', '200px');
    el.rowHeight = 'auto';
    el.items = Array.from({ length: 20 }, (_, index) => index);
    el.keyFunction = numberKey;
    el.renderItem = renderText;
    doc.body.append(el);
    await el.updateComplete;
    await waitUntil(() => el.renderedRows.length > 0);
    const row = el.renderedRows[0]!;
    const rowRecord = records.find((record) => record.observed.includes(row));
    expect(rowRecord === undefined).to.equal(false);
    const before = el.offsetForIndex(1);

    iframe.remove();
    expect(iframe.contentWindow === null).to.equal(true);
    rowRecord!.callback(
      [{ target: row, borderBoxSize: [{ blockSize: before + 77, inlineSize: 100 }] } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    await el.updateComplete;

    expect(el.offsetForIndex(1)).to.equal(before + 77);
    el.remove();
  });

  it('falls back to Window.innerHeight when scrollingElement is absent or collapsed', async () => {
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe title="Window fallback realm" style="width:320px;height:240px"></iframe>`);
    const view = iframe.contentWindow!;
    const doc = iframe.contentDocument!;
    const el = document.createElement('lr-virtual-list') as LyraVirtualList;
    el.rowHeight = 40;
    el.items = Array.from({ length: 40 }, (_, index) => index);
    el.renderItem = renderText;
    el.scrollElement = view;
    doc.body.append(el);
    await el.updateComplete;
    await nextFrame();

    const originalDescriptor = Object.getOwnPropertyDescriptor(Document.prototype, 'scrollingElement');
    Object.defineProperty(doc, 'scrollingElement', { configurable: true, get: () => null });
    try {
      view.dispatchEvent(new view.Event('resize'));
      await el.updateComplete;
      expect(el.renderedRows.length).to.be.greaterThan(0);
    } finally {
      if (originalDescriptor) Object.defineProperty(doc, 'scrollingElement', originalDescriptor);
      else delete (doc as unknown as { scrollingElement?: unknown }).scrollingElement;
      el.remove();
    }
  });

  it('handles non-ancestor scrollers, degenerate scale/zoom values, missing DOMMatrixReadOnly, and detached realms', async () => {
    const host = await fixture<HTMLElement>(html`
      <div>
        <div class="sibling-scroller" style="block-size:180px;overflow:auto"></div>
        <div class="wrapper">
          <lr-virtual-list row-height="40" overscan="0"
            .items=${Array.from({ length: 30 }, (_, index) => index)}
            .renderItem=${renderText}></lr-virtual-list>
        </div>
      </div>
    `);
    const sibling = host.querySelector<HTMLElement>('.sibling-scroller')!;
    const el = host.querySelector<LyraVirtualList>('lr-virtual-list')!;
    el.scrollElement = sibling;
    await el.updateComplete;
    await nextFrame();
    expect(el.renderedRows.length).to.be.greaterThan(0);

    // Ancestor with single-value scale, then degenerate zero block scale (`scale: 1 0`).
    const scaledScroller = await fixture<HTMLElement>(html`
      <div style="block-size:180px;overflow:auto">
        <div class="scaled" style="scale:1.5">
          <lr-virtual-list row-height="40" overscan="0"
            .items=${Array.from({ length: 30 }, (_, index) => index)}
            .renderItem=${renderText}></lr-virtual-list>
        </div>
      </div>
    `);
    const scaledWrapper = scaledScroller.querySelector<HTMLElement>('.scaled')!;
    const scaledList = scaledScroller.querySelector<LyraVirtualList>('lr-virtual-list')!;
    scaledList.scrollElement = scaledScroller;
    await scaledList.updateComplete;
    await nextFrame();
    scaledWrapper.style.scale = '1 0';
    scaledList.scrollToIndex(5, { align: 'start', behavior: 'instant' });
    await scaledList.updateComplete;
    expect(scaledList.renderedRows.length).to.be.greaterThan(0);

    // Iframe realm: missing DOMMatrixReadOnly with transform, percent/empty/zero zoom, auto height, and detached defaultView.
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe title="Scale edges realm" style="width:320px;height:240px"></iframe>`);
    const view = iframe.contentWindow!;
    const doc = iframe.contentDocument!;
    const scroller = doc.createElement('div');
    scroller.style.blockSize = '180px';
    scroller.style.overflow = 'auto';
    const inner = doc.createElement('div');
    inner.style.transform = 'scaleY(1.25)';
    const frameList = document.createElement('lr-virtual-list') as LyraVirtualList;
    frameList.rowHeight = 40;
    frameList.items = Array.from({ length: 30 }, (_, index) => index);
    frameList.renderItem = renderText;
    frameList.scrollElement = scroller;
    inner.append(frameList);
    scroller.append(inner);
    doc.body.append(scroller);
    await frameList.updateComplete;
    await nextFrame();

    const savedMatrix = (view as unknown as typeof globalThis).DOMMatrixReadOnly;
    const savedGetComputedStyle = view.getComputedStyle.bind(view);
    try {
      Object.defineProperty(view, 'DOMMatrixReadOnly', { configurable: true, value: undefined });
      inner.setAttribute('class', 'no-matrix');
      frameList.scrollToIndex(4, { align: 'start', behavior: 'instant' });
      await frameList.updateComplete;
      Object.defineProperty(view, 'DOMMatrixReadOnly', { configurable: true, value: savedMatrix });

      for (const zoomValue of ['', '150%', '0']) {
        Object.defineProperty(view, 'getComputedStyle', {
          configurable: true,
          value: (target: Element) => {
            const real = savedGetComputedStyle(target);
            return new Proxy(real, {
              get(obj, prop) {
                if (prop === 'zoom') return zoomValue;
                if (prop === 'height' && target === scroller) return 'auto';
                const val = Reflect.get(obj, prop, obj);
                return typeof val === 'function' ? val.bind(obj) : val;
              },
            });
          },
        });
        inner.setAttribute('class', `zoom-${zoomValue}`);
        frameList.scrollToIndex(6, { align: 'start', behavior: 'instant' });
        await frameList.updateComplete;
      }
    } finally {
      Object.defineProperty(view, 'DOMMatrixReadOnly', { configurable: true, value: savedMatrix });
      Object.defineProperty(view, 'getComputedStyle', { configurable: true, value: savedGetComputedStyle });
    }

    // Detach the iframe so ownerDocument.defaultView becomes null, then exercise scroll metrics.
    iframe.remove();
    expect(iframe.contentWindow === null).to.equal(true);
    frameList.scrollToIndex(2, { align: 'start', behavior: 'instant' });
    frameList.remove();
  });

  it('ignores non-length sticky header offsets and renders an empty grid with zero extent', async () => {
    const groups: LyraVirtualListGroup[] = [{ key: 'g0', label: '', startIndex: 0 }];
    const scroller = await fixture<HTMLElement>(html`
      <div style="block-size:180px;overflow:auto">
        <lr-virtual-list row-height="20"
          style="--lr-virtual-list-sticky-header-offset:auto"
          .items=${Array.from({ length: 40 }, (_, index) => index)}
          .groups=${groups}
          .renderItem=${renderText}
          .renderStickyGroup=${(g: LyraVirtualListGroup) => html`<div>${g.key}</div>`}></lr-virtual-list>
      </div>
    `);
    const list = scroller.querySelector<LyraVirtualList>('lr-virtual-list')!;
    list.scrollElement = scroller;
    await list.updateComplete;
    await nextFrame();
    expect(list.renderedRows.length).to.be.greaterThan(0);

    const emptyGrid = await fixture<LyraVirtualList>(html`
      <lr-virtual-list columns="2" style="inline-size:240px;--lr-virtual-list-height:120px"
        .items=${[] as number[]} .renderItem=${renderText}></lr-virtual-list>
    `);
    await emptyGrid.updateComplete;
    expect(emptyGrid.offsetForIndex(0)).to.equal(0);
    expect(emptyGrid.renderedRows.length).to.equal(0);
  });

  it('forgets the old key position when an indexed source returns after the active key was cleared', async () => {
    const keys = ['a', 'b'];
    const source = {
      count: 2, itemAt: (i: number) => keys[i], keyAt: (i: number) => keys[i]!,
      indexOfKey: (key: string | number) => keys.indexOf(String(key)),
    };
    const el = await fixture<LyraVirtualList>(html`
      <lr-virtual-list row-height="40" active-item-id="a" .source=${source} .renderItem=${renderText}></lr-virtual-list>
    `);
    const current = () => el.shadowRoot!.querySelector('[aria-current="true"]')?.getAttribute('data-row-index');
    await waitUntil(() => current() === '0');
    el.activeItemId = '';
    el.source = ['other'];
    await el.updateComplete;
    expect(current()).to.equal(undefined);
    keys.reverse();
    el.source = source;
    el.activeItemId = 'a';
    await el.updateComplete;
    expect(current()).to.equal('1');
  });

  it('handles non-primitive keys, empty-string activeItemId, and disconnect during lr-load-more', async () => {
    const el = await fixture<LyraVirtualList>(html`
      <lr-virtual-list row-height="auto" style="--lr-virtual-list-height:160px"
        .items=${Array.from({ length: 40 }, (_, index) => index)}
        .keyFunction=${(_item: unknown, index: number) => (index === 0 ? '' : index === 1 ? (undefined as unknown as string) : String(index))}
        .renderItem=${renderText}></lr-virtual-list>
    `);
    await el.updateComplete;
    await nextFrame();
    expect(el.renderedRows[1]?.dataset['rowKey']).to.equal('number:1');

    el.scrollToIndex(30, { align: 'start', behavior: 'instant' });
    await el.updateComplete;
    await nextFrame();
    const beforeEmptyActive = el.renderedRows[0]?.dataset['rowIndex'];
    el.activeItemId = '';
    await el.updateComplete;
    expect(el.renderedRows[0]?.dataset['rowIndex']).to.equal(beforeEmptyActive);
    const correctionSeam = el as unknown as {
      beginPendingScrollCorrection(index: number, align: 'start' | 'end' | 'auto', activeItemId?: string | number): void;
      pendingScrollCorrection?: { activeItemId?: string | number };
    };
    correctionSeam.beginPendingScrollCorrection(0, 'auto', '');
    expect(correctionSeam.pendingScrollCorrection?.activeItemId).to.equal(undefined);

    // Disconnect the list from inside an lr-load-more listener.
    const loadList = await fixture<LyraVirtualList>(html`
      <lr-virtual-list row-height="40" style="--lr-virtual-list-height:200px"
        .items=${[0, 1, 2]} .renderItem=${renderText}></lr-virtual-list>
    `);
    let fired = 0;
    loadList.addEventListener('lr-load-more', () => {
      fired += 1;
      loadList.remove();
    });
    loadList.hasMore = true;
    await loadList.updateComplete;
    expect(fired).to.equal(1);
    expect(loadList.isConnected).to.equal(false);
  });

  it('keeps a pinned row mounted when focus moves between controls inside it and deduplicates composition scroll targets', async () => {
    const el = await fixture<LyraVirtualList>(html`
      <lr-virtual-list row-height="40" overscan="0" style="--lr-virtual-list-height:120px"
        .items=${Array.from({ length: 100 }, (_, index) => index)}
        .renderItem=${(_item: unknown, index: number) => html`
          <button data-btn=${`a-${index}`}>A${index}</button>
          <button data-btn=${`b-${index}`}>B${index}</button>
        `}></lr-virtual-list>
    `);
    setVirtualListCompositionProfile(el, { maxRows: 8 });
    await el.updateComplete;
    await nextFrame();

    const firstA = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-btn="a-0"]')!;
    await focusByKeyboard(firstA);
    el.scrollToIndex(80, { align: 'start', behavior: 'instant' });
    el.scrollToIndex(80, { align: 'start', behavior: 'instant' });
    await el.updateComplete;
    await nextFrame();

    const firstB = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-btn="b-0"]')!;
    expect(firstB !== null).to.equal(true);
    await sendKeys({ press: 'Tab' });
    await el.updateComplete;
    await nextFrame();
    expect(el.shadowRoot!.querySelector('[data-btn="b-0"]')?.matches(':focus')).to.equal(true);
  });

  it('filters invalid, stale, and inline-realm group and sticky ResizeObserver deliveries', async () => {
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe title="Group observer realm" style="width:320px;height:240px"></iframe>`);
    const view = iframe.contentWindow!;
    const doc = iframe.contentDocument!;
    const records = installCapturingResizeObserver(view);
    const el = document.createElement('lr-virtual-list') as LyraVirtualList;
    el.style.setProperty('--lr-virtual-list-height', '180px');
    el.rowHeight = 40;
    el.items = Array.from({ length: 30 }, (_, index) => index);
    el.groups = [
      { key: 'a', label: 'Section A', startIndex: 0 },
      { key: 'b', label: 'Section B', startIndex: 10 },
    ];
    el.renderItem = renderText;
    el.renderStickyGroup = (group) => html`<div>Sticky ${group.key}</div>`;
    doc.body.append(el);
    await el.updateComplete;
    await nextFrame();

    const groupMarker = el.shadowRoot!.querySelector<HTMLElement>('[part="group"][data-group-index="0"]')!;
    const stickyEl = el.shadowRoot!.querySelector<HTMLElement>('[part="sticky-group"]')!;
    const groupRecord = records.find((record) => record.observed.includes(groupMarker));
    const stickyRecord = records.find((record) => record.observed.includes(stickyEl));
    expect(groupRecord !== undefined).to.equal(true);
    expect(stickyRecord !== undefined).to.equal(true);

    // Sticky observer: ignore unrelated targets, and fall back to contentRect.height when borderBoxSize is missing.
    stickyRecord!.callback(
      [{ target: doc.createElement('div'), contentRect: { height: 10 } } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    stickyRecord!.callback(
      [{ target: stickyEl, contentRect: { height: 44 } } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    await el.updateComplete;

    // Group observer: skip unknown targets, NaN/negative heights, and groups removed before frame flush.
    const group10 = el.shadowRoot!.querySelector<HTMLElement>('[part="group"][data-group-index="10"]');
    groupRecord!.callback(
      [
        { target: doc.createElement('div'), borderBoxSize: [{ blockSize: 50, inlineSize: 100 }] } as unknown as ResizeObserverEntry,
        { target: groupMarker, borderBoxSize: [{ blockSize: Number.NaN, inlineSize: 100 }] } as unknown as ResizeObserverEntry,
        { target: groupMarker, borderBoxSize: [{ blockSize: -5, inlineSize: 100 }] } as unknown as ResizeObserverEntry,
        ...(group10 ? [{ target: group10, borderBoxSize: [{ blockSize: 64, inlineSize: 100 }] } as unknown as ResizeObserverEntry] : []),
      ],
      {} as ResizeObserver,
    );
    // Shrink items so group at startIndex 10 disappears without clearing pendingGroupMeasurements via changed.has('groups').
    el.items = [0, 1, 2];
    await el.updateComplete;
    await nextFrame();
    expect(el.offsetForIndex(1)).to.be.greaterThan(0);

    // Lose the realm window so group measurement flushes inline.
    iframe.remove();
    expect(iframe.contentWindow === null).to.equal(true);
    groupRecord!.callback(
      [{ target: groupMarker, borderBoxSize: [{ blockSize: 72, inlineSize: 100 }] } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    await el.updateComplete;
    expect(el.offsetForIndex(0)).to.equal(72);
    el.remove();
  });

  it('rejects hostile group length descriptors and prunes indexed auto-height measurements cleanly', async () => {
    const el = await fixture<LyraVirtualList>(html`
      <lr-virtual-list row-height="auto" overscan="1" style="--lr-virtual-list-height:120px"
        .source=${{ count: 100, itemAt: (index: number) => index, keyAt: (index: number) => `k-${index}` }}
        .renderItem=${(_item: unknown, index: number) => html`<div style=${`block-size:${index < 10 ? 90 : 40}px`}>Row ${index}</div>`}></lr-virtual-list>
    `);
    await el.updateComplete;
    await nextFrame();
    await waitUntil(() => el.offsetForIndex(1) === 90);

    // Scroll far down so early measurements get pruned with a nonzero removedDeltaBeforeWindow.
    el.scrollToIndex(60, { align: 'start', behavior: 'instant' });
    await el.updateComplete;
    await nextFrame();
    await waitUntil(() => el.renderedRows.some((row) => row.dataset['rowIndex'] === '60'));

    // Hostile groups proxy whose length descriptor throws.
    const hostileGroups = new Proxy([] as LyraVirtualListGroup[], {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'length') throw new Error('hostile length');
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    });
    const seam = el as unknown as { groups: readonly LyraVirtualListGroup[]; recomputeGroups(): void };
    // Assign a valid array first, then invoke recomputeGroups on a hostile internal snapshot seam.
    Object.defineProperty(el, 'groups', { configurable: true, get: () => hostileGroups });
    try {
      seam.recomputeGroups();
    } finally {
      delete (el as unknown as { groups?: unknown }).groups;
    }
    expect(el.renderedRows.length).to.be.greaterThan(0);
  });

  it('handles private scroll-metric and pending-correction guards cleanly', async () => {
    const el = document.createElement('lr-virtual-list') as LyraVirtualList;
    const seam = el as unknown as {
      applyScrollPosition(top: number, behavior?: ScrollBehavior): void;
      syncExternalScrollMetrics(): void;
      pendingScrollCorrection?: {
        identity: string;
        index: number;
        align: 'start' | 'end' | 'auto';
        source: unknown;
        keyFunction: unknown;
        activeItemId?: string | number;
        lastMeasurementGeneration: number;
      };
      measurementGeneration: number;
      maybeCorrectPendingScroll(): void;
      identityAt(index: number): string;
      groupContributionThrough(index: number): number;
      indexedOffsetForIndex(index: number): number;
    };
    // Before first render (scrollContainer is undefined).
    seam.applyScrollPosition(100);
    seam.syncExternalScrollMetrics();
    el.scrollElement = document.createElement('div');
    seam.applyScrollPosition(100);
    expect(seam.groupContributionThrough(0)).to.equal(0);

    document.body.append(el);
    try {
      el.scrollElement = undefined;
      el.rowHeight = 'auto';
      el.items = ['a', 'b', 'c'];
      el.renderItem = renderText;
      await el.updateComplete;
      // Unindexed fallback when identityAt is called past rowIdentities.
      expect(seam.identityAt(10)).to.be.a('string');
      // Pending scroll correction whose source/activeItemId or identity no longer matches.
      seam.measurementGeneration = 5;
      seam.pendingScrollCorrection = {
        identity: 'missing-id',
        index: 0,
        align: 'start',
        source: [],
        keyFunction: undefined,
        lastMeasurementGeneration: 0,
      };
      seam.maybeCorrectPendingScroll();
      expect(seam.pendingScrollCorrection).to.equal(undefined);

      seam.pendingScrollCorrection = {
        identity: 'missing-id',
        index: 0,
        align: 'start',
        source: el.items,
        keyFunction: undefined,
        lastMeasurementGeneration: 0,
      };
      seam.maybeCorrectPendingScroll();
      expect(seam.pendingScrollCorrection).to.equal(undefined);
    } finally {
      el.remove();
    }
  });
});
