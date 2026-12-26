import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { nothing } from 'lit';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import { DocxTextBridge, setDocxTextRuntimeLoaderForTest } from './docx-lazy-bridge.js';
import type { DocxTextRuntimeHooks, DocxTextRuntimeHost } from './docx-text-runtime.js';

interface TestDocxHost extends DocxTextRuntimeHost {
  highlights: readonly LyraHighlight[];
  activeHighlightId: string | null;
  renderRoot: HTMLElement;
}

async function createBridgeHarness() {
  const container = await fixture<HTMLElement>(html`<div><div part="content"><p>alpha beta alpha</p></div></div>`);
  const content = container.querySelector<HTMLElement>('[part="content"]')!;
  const host = Object.assign(container, {
    highlights: [] as readonly LyraHighlight[],
    activeHighlightId: null as string | null,
    renderRoot: container,
    requestUpdate(): void {},
  }) as TestDocxHost;

  let resolvedActions: LyraHighlight[] = [];
  const searchEvents: LyraSearchChangeDetail[] = [];
  const activated: string[] = [];
  const hooks: DocxTextRuntimeHooks = {
    contentRoot: () => content,
    headingTree: () => [],
    locale: () => 'en',
    localize: (key) => String(key),
    emitSearchChange: (detail) => { searchEvents.push(detail); },
    emitHighlightActivate: (id) => { activated.push(id); },
    setResolvedHighlightActions: (items) => { resolvedActions = items; },
    getResolvedHighlightActions: () => resolvedActions,
  };
  const bridge = new DocxTextBridge(host, hooks);
  return {
    host,
    content,
    bridge,
    searchEvents,
    activated,
    getResolvedActions: () => resolvedActions,
    setResolvedActions: (items: LyraHighlight[]) => { resolvedActions = items; },
  };
}

describe('DocxTextBridge lifecycle and lazy fallback paths', () => {
  afterEach(() => {
    setDocxTextRuntimeLoaderForTest();
  });

  it('serves inert defaults and zeroed search resets before the text runtime loads', async () => {
    setDocxTextRuntimeLoaderForTest();
    const { content, bridge, searchEvents, getResolvedActions, setResolvedActions } = await createBridgeHarness();

    expect(bridge.highlightHandle).to.equal(undefined);
    expect(bridge.resolvedHighlightRanges.length).to.equal(0);
    expect(bridge.paintedSearchMarks.length).to.equal(0);
    expect(bridge.textIndexCache).to.equal(null);
    bridge.textIndexCache = null;
    expect(bridge.searchQuery).to.equal('');
    expect(bridge.renderHighlightActions()).to.equal(nothing);

    const range = document.createRange();
    range.selectNodeContents(content.querySelector('p')!.firstChild!);
    expect(bridge.computeSelectionAnchor(content, range)).to.equal(null);
    expect(bridge.stepSearch(1)).to.equal(false);

    bridge.invalidateIndex();
    bridge.releaseDetached();
    bridge.resetSearchForContentChange();
    bridge.onContentClick(new MouseEvent('click'));

    setResolvedActions([{ id: 'stale', anchor: { kind: 'text-quote', quote: 'alpha' } }]);
    bridge.resetResolvedHighlightActions();
    expect(getResolvedActions()).to.deep.equal([]);

    bridge.clearSearch();
    expect(searchEvents).to.deep.equal([{
      query: '',
      matchCount: 0,
      matchCountExact: true,
      activeIndex: -1,
    }]);
  });

  it('deduplicates concurrent ensureLoaded calls, recovers from loader failure, and delegates once ready', async () => {
    let fail = true;
    setDocxTextRuntimeLoaderForTest(() =>
      fail ? Promise.reject(new Error('chunk unavailable')) : import('./docx-text-runtime.js'),
    );
    const { content, bridge } = await createBridgeHarness();

    expect(await bridge.ensureLoaded()).to.equal(undefined);
    expect(await bridge.applyAnchor(content, { kind: 'text-quote', quote: 'alpha' })).to.equal(false);
    expect(await bridge.search('alpha')).to.equal(0);

    // Hold a deferred load to verify concurrent ensureLoaded() calls reuse the pending promise.
    fail = false;
    let release!: (mod: typeof import('./docx-text-runtime.js')) => void;
    setDocxTextRuntimeLoaderForTest(() => new Promise((resolve) => { release = resolve; }));
    const first = bridge.ensureLoaded();
    const second = bridge.ensureLoaded();
    expect(first === second).to.equal(true);
    release(await import('./docx-text-runtime.js'));
    const runtime = await first;
    expect(runtime !== undefined).to.equal(true);

    // Post-load getters, setters, search, selection, and clearSearch delegate to the runtime.
    expect(await bridge.search('alpha')).to.equal(2);
    expect(bridge.searchQuery).to.equal('alpha');
    expect(bridge.paintedSearchMarks.length).to.equal(2);
    expect(bridge.textIndexCache !== null).to.equal(true);
    expect(bridge.stepSearch(1)).to.equal(true);
    const range = document.createRange();
    range.selectNodeContents(content.querySelector('p')!.firstChild!);
    expect(bridge.computeSelectionAnchor(content, range)?.kind).to.equal('text-quote');
    bridge.textIndexCache = null;
    expect(bridge.textIndexCache).to.equal(null);
    bridge.clearSearch();
    expect(bridge.searchQuery).to.equal('');
  });

  for (const warmed of [false, true]) {
    it(`does not restore a search that was cleared or retired before it ran (${warmed ? 'loaded' : 'cold'} runtime)`, async () => {
      setDocxTextRuntimeLoaderForTest();
      const { bridge, searchEvents } = await createBridgeHarness();
      if (warmed) await bridge.search('beta');
      searchEvents.length = 0;

      const cleared = bridge.search('alpha');
      bridge.clearSearch();
      expect(await cleared).to.equal(0);
      expect(searchEvents.map(({ query }) => query)).to.deep.equal(['']);
      expect(bridge.paintedSearchMarks.length).to.equal(0);
      expect(bridge.stepSearch(1)).to.equal(false);

      const retired = bridge.search('alpha');
      bridge.resetSearchForContentChange();
      expect(await retired).to.equal(0);
      const detached = bridge.search('alpha');
      bridge.releaseDetached();
      expect(await detached).to.equal(0);
      expect(bridge.searchQuery).to.equal('');
      expect(searchEvents.length).to.equal(1);

      // A search after the clear is the newest action and runs.
      const superseded = bridge.search('beta');
      bridge.clearSearch();
      const current = bridge.search('alpha');
      expect(await superseded).to.equal(0);
      expect(await current).to.equal(2);
      expect(bridge.searchQuery).to.equal('alpha');
    });
  }

  it('handles pre-load repaintHighlights and updateActiveHighlight across empty, active, detached, and failing states', async () => {
    setDocxTextRuntimeLoaderForTest();
    const { host, bridge, getResolvedActions, setResolvedActions } = await createBridgeHarness();
    const h1: LyraHighlight = { id: 'h1', anchor: { kind: 'text-quote', quote: 'alpha' } };

    // Empty highlights with no actions is a quiet no-op, as is updateActiveHighlight().
    bridge.repaintHighlights();
    bridge.updateActiveHighlight();
    expect(bridge.highlightHandle).to.equal(undefined);

    // Empty highlights with stale resolved actions schedules a microtask clear when still connected.
    setResolvedActions([h1]);
    bridge.repaintHighlights();
    await Promise.resolve();
    expect(getResolvedActions()).to.deep.equal([]);

    // Disconnecting before the microtask runs suppresses clearing.
    setResolvedActions([h1]);
    bridge.repaintHighlights();
    host.remove();
    await Promise.resolve();
    expect(getResolvedActions().length).to.equal(1);

    // Loader failure while highlights exist settles without painting.
    const second = await createBridgeHarness();
    setDocxTextRuntimeLoaderForTest(() => Promise.reject(new Error('offline')));
    second.host.highlights = [h1];
    second.bridge.repaintHighlights();
    await Promise.resolve();
    await Promise.resolve();
    expect(second.bridge.highlightHandle).to.equal(undefined);

    // Disconnecting while a lazy load is in flight prevents repaint on settlement.
    let release!: (mod: typeof import('./docx-text-runtime.js')) => void;
    setDocxTextRuntimeLoaderForTest(() => new Promise((resolve) => { release = resolve; }));
    const third = await createBridgeHarness();
    third.host.highlights = [h1];
    third.bridge.repaintHighlights();
    third.host.remove();
    release(await import('./docx-text-runtime.js'));
    await Promise.resolve();
    await Promise.resolve();
    expect(third.bridge.highlightHandle).to.equal(undefined);

    // Connected pre-load updateActiveHighlight with highlights triggers load and paints.
    setDocxTextRuntimeLoaderForTest();
    const fourth = await createBridgeHarness();
    fourth.host.highlights = [h1];
    fourth.host.activeHighlightId = 'h1';
    fourth.bridge.updateActiveHighlight();
    await waitUntil(() => fourth.bridge.resolvedHighlightRanges.length === 1);
    fourth.bridge.updateActiveHighlight();
    expect(fourth.bridge.resolvedHighlightRanges.length).to.equal(1);
    fourth.bridge.releaseDetached();
  });
});
