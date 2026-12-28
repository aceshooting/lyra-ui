import { expect, fixture, html } from '@open-wc/testing';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { PptxTextRuntime, type PptxTextRuntimeHost } from './pptx-text-runtime.js';

interface TestRuntimeHost extends PptxTextRuntimeHost {
  highlights: readonly LyraHighlight[];
  activeHighlightId: string | null;
  updateCount: number;
}

async function createHost(ownerDoc: Document = document): Promise<TestRuntimeHost> {
  const el = ownerDoc === document
    ? await fixture<HTMLElement>(html`<div></div>`)
    : ownerDoc.createElement('div');
  const host = Object.assign(el, {
    highlights: [] as readonly LyraHighlight[],
    activeHighlightId: null as string | null,
    updateCount: 0,
    requestUpdate(): void {
      host.updateCount++;
    },
  });
  return host;
}

describe('PptxTextRuntime edge paths', () => {
  it('resolves root fragment anchors, rejects unsupported anchor kinds, and handles multi-node quotes', async () => {
    const host = await createHost();
    const root = await fixture<HTMLElement>(html`<div id="slide-root"><span>alpha</span> <span>beta</span></div>`);
    const runtime = new PptxTextRuntime(host, () => 'en');
    runtime.syncRoot(root);

    let scrolledRoot = 0;
    root.scrollIntoView = () => { scrolledRoot++; };
    expect(runtime.applyMountedAnchor(root, { kind: 'fragment', id: 'slide-root' })).to.equal(true);
    expect(scrolledRoot).to.equal(1);
    expect(runtime.applyMountedAnchor(root, { kind: 'page', page: 1 })).to.equal(false);

    // Quote spanning two spans yields an Element commonAncestorContainer.
    expect(runtime.applyMountedAnchor(root, { kind: 'text-quote', quote: 'alpha beta' })).to.equal(true);
    expect(scrolledRoot).to.equal(2);
    runtime.release();
  });

  it('repaints highlights when only the locale changes', async () => {
    const host = await createHost();
    const root = await fixture<HTMLElement>(html`<p>I</p>`);
    host.highlights = [{ id: 'a', anchor: { kind: 'text-quote', quote: 'i' } }];
    let locale = 'en';
    const runtime = new PptxTextRuntime(host, () => locale);
    const original = Object.getOwnPropertyDescriptor(window, 'Highlight');
    Object.defineProperty(window, 'Highlight', { configurable: true, value: undefined });
    try {
      runtime.syncRoot(root);
      expect(root.querySelectorAll('mark').length).to.equal(1);
      locale = 'tr';
      runtime.syncRoot(root);
      expect(root.querySelectorAll('mark').length).to.equal(0);
    } finally {
      runtime.release();
      if (original) Object.defineProperty(window, 'Highlight', original);
      else Reflect.deleteProperty(window, 'Highlight');
    }
  });

  it('releases observers and handles when disconnected or synced to a null root', async () => {
    const host = await createHost();
    const root = await fixture<HTMLElement>(html`<div><p>hello world</p></div>`);
    host.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'hello' } }];
    const runtime = new PptxTextRuntime(host, () => 'en');

    runtime.syncRoot(root);
    // Switching to null releases an existing highlight handle cleanly, and repeating is a no-op.
    runtime.syncRoot(null);
    runtime.syncRoot(null);

    runtime.syncRoot(root);
    host.remove();
    // Syncing while disconnected releases active state and returns early.
    runtime.syncRoot(root);
    expect(host.isConnected).to.equal(false);
  });

  it('drains synchronous DOM mutations during syncRoot and selection/anchor calls, and invalidates on locale changes', async () => {
    let locale = 'en';
    const host = await createHost();
    const root = await fixture<HTMLElement>(html`<div><p>hello world</p></div>`);
    host.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'hello' } }];
    const runtime = new PptxTextRuntime(host, () => locale);
    runtime.syncRoot(root);

    // Split text node without changing semantic text; syncRoot drains records and rebinds index.
    const para = root.querySelector('p')!;
    const textNode = para.firstChild as Text;
    textNode.splitText(3);
    runtime.syncRoot(root);
    expect(runtime.applyMountedAnchor(root, { kind: 'text-quote', quote: 'hello' })).to.equal(true);

    // Mutate text content and drain synchronously inside syncRoot -> invalidates stale index.
    para.textContent = 'goodbye world';
    runtime.syncRoot(root);
    expect(runtime.applyMountedAnchor(root, { kind: 'text-quote', quote: 'hello' })).to.equal(false);
    expect(runtime.applyMountedAnchor(root, { kind: 'text-quote', quote: 'goodbye' })).to.equal(true);

    // Mutate text and drain synchronously inside computeSelectionAnchor without calling syncRoot first.
    para.textContent = 'fresh slide text';
    const range = document.createRange();
    range.selectNodeContents(para.firstChild!);
    const selected = runtime.computeSelectionAnchor(root, range);
    expect(selected?.kind).to.equal('text-quote');
    if (selected?.kind === 'text-quote') expect(selected.quote).to.equal('fresh slide text');

    // Locale change invalidates the cached TextQuoteIndex on syncRoot.
    expect(runtime.applyMountedAnchor(root, { kind: 'text-quote', quote: 'fresh' })).to.equal(true);
    locale = 'tr';
    runtime.syncRoot(root);
    expect(runtime.applyMountedAnchor(root, { kind: 'text-quote', quote: 'fresh' })).to.equal(true);
    runtime.release();
  });

  it('operates in a windowless document where MutationObserver is unavailable', async () => {
    const windowless = document.implementation.createHTMLDocument('slide');
    const host = await createHost();
    const root = windowless.createElement('div');
    const para = windowless.createElement('p');
    para.textContent = 'detached slide';
    root.append(para);
    windowless.body.append(root);

    const runtime = new PptxTextRuntime(host, () => 'en');
    // First sync sets observedRoot without an observer; second sync sees no textScope yet.
    runtime.syncRoot(root);
    runtime.syncRoot(root);

    // Building textScope enables the observer-free refresh path on subsequent syncRoot calls.
    const range = windowless.createRange();
    range.selectNodeContents(para.firstChild!);
    const anchor = runtime.computeSelectionAnchor(root, range);
    expect(anchor?.kind).to.equal('text-quote');

    para.textContent = 'updated detached slide';
    runtime.syncRoot(root);
    expect(runtime.applyMountedAnchor(root, { kind: 'text-quote', quote: 'updated detached' })).to.equal(true);
    runtime.release();
  });

  it('ignores empty or stale MutationObserver deliveries without requesting host updates', async () => {
    const callbacks: Array<(records: MutationRecord[]) => void> = [];
    const OriginalObserver = window.MutationObserver;
    class CapturingMutationObserver {
      constructor(callback: (records: MutationRecord[]) => void) {
        callbacks.push(callback);
      }
      observe(): void {}
      disconnect(): void {}
      takeRecords(): MutationRecord[] { return []; }
    }
    window.MutationObserver = CapturingMutationObserver as unknown as typeof MutationObserver;
    try {
      const host = await createHost();
      const firstRoot = await fixture<HTMLElement>(html`<div><p>one</p></div>`);
      const secondRoot = await fixture<HTMLElement>(html`<div><p>two</p></div>`);
      const runtime = new PptxTextRuntime(host, () => 'en');
      runtime.syncRoot(firstRoot);
      const firstCallback = callbacks[0]!;
      // Empty records array must be ignored.
      firstCallback([]);
      expect(host.updateCount).to.equal(0);
      // Switching roots makes a late callback for the old root a no-op.
      runtime.syncRoot(secondRoot);
      firstCallback([{} as MutationRecord]);
      expect(host.updateCount).to.equal(0);
      runtime.release();
    } finally {
      window.MutationObserver = OriginalObserver;
    }
  });

  it('rebinds or invalidates cached text nodes after fallback mark flash clear and unwrap timers', async () => {
    const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
    const originalSetTimeout = window.setTimeout;
    const originalClearTimeout = window.clearTimeout;
    const timers = new Map<number, () => void>();
    let nextTimerId = 1;
    (globalThis as { Highlight?: unknown }).Highlight = undefined;
    window.setTimeout = ((fn: TimerHandler) => {
      const id = nextTimerId++;
      if (typeof fn === 'function') timers.set(id, fn as () => void);
      return id;
    }) as typeof window.setTimeout;
    window.clearTimeout = ((id?: number) => {
      if (id !== undefined) timers.delete(id);
    }) as typeof window.clearTimeout;

    try {
      const host = await createHost();
      const root = await fixture<HTMLElement>(html`<div><p>alpha beta gamma</p></div>`);
      host.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'alpha' } }];
      const runtime = new PptxTextRuntime(host, () => 'en');
      runtime.syncRoot(root);
      expect(root.querySelectorAll('mark').length).to.be.greaterThan(0);

      // Flash once, then flash again immediately so clearFlash() unwraps and refreshes node cache.
      expect(runtime.applyMountedAnchor(root, { kind: 'text-quote', quote: 'beta' })).to.equal(true);
      expect(runtime.applyMountedAnchor(root, { kind: 'text-quote', quote: 'gamma' })).to.equal(true);
      expect(timers.size).to.equal(1);

      // Let the flash timeout fire while connected with unchanged text (rebindScope succeeds).
      const firstFlash = [...timers.values()][0]!;
      timers.clear();
      firstFlash();
      expect(runtime.applyMountedAnchor(root, { kind: 'text-quote', quote: 'beta' })).to.equal(true);

      // Mutate the root text before the flash timer unwraps so rebindScope returns false and invalidates.
      const extra = document.createElement('span');
      extra.textContent = ' delta';
      root.append(extra);
      const secondFlash = [...timers.values()][0]!;
      timers.clear();
      secondFlash();
      expect(runtime.applyMountedAnchor(root, { kind: 'text-quote', quote: 'delta' })).to.equal(true);

      // Disconnect host before the flash timer fires: onFallbackUnwrap skips detached cache work.
      host.remove();
      const detachedFlash = [...timers.values()][0]!;
      timers.clear();
      detachedFlash();
      expect(host.isConnected).to.equal(false);
      runtime.release();
    } finally {
      window.setTimeout = originalSetTimeout;
      window.clearTimeout = originalClearTimeout;
      (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
    }
  });
});
