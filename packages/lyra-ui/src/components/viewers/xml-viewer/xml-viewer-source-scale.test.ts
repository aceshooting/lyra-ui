import { captureReentrantUpdateWarning } from '../../../../test/expected-lit-update.js';
import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { withClipboard } from '../../../../test/clipboard.js';
import type { LyraXmlViewer } from './xml-viewer.class.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { deferred } from '../../../../test/contracts/viewer-transport-ownership.js';
import {
  createInspectionRow,
  createInspectionSource,
  describeInspectionSourceScaleContract,
  waitForInspectionSourceRow,
  type InspectionMountOptions,
  type InspectionSource,
} from '../../../../test/contracts/viewer-scale-contracts.js';
import '../../lr-xml-viewer.js';

const strings = {
  xmlViewerLabel: 'XML document',
  loading: 'Loading',
  treeSourceError: 'Unable to load tree data.',
  treeSourceSummary: '{visible} visible of {total} nodes.',
  noData: 'No data',
  retry: 'Retry',
  expand: 'Expand',
  collapse: 'Collapse',
  sourceSearchUnavailable: 'Search unavailable',
};

const source = (count = 1_000_000) => createInspectionSource(count, 'ranged');
const ready = (el: LyraXmlViewer) => waitForInspectionSourceRow(el);

function mount(opts: InspectionMountOptions = {}): Promise<LyraXmlViewer> {
  const el = document.createElement('lr-xml-viewer') as LyraXmlViewer;
  if (opts.copyable) el.copyable = true;
  if (opts.maxHeight !== undefined) el.setAttribute('max-height', opts.maxHeight);
  if (opts.maxNodes !== undefined) el.setAttribute('max-nodes', String(opts.maxNodes));
  if (opts.maxBytes !== undefined) el.setAttribute('max-bytes', String(opts.maxBytes));
  if (opts.lang !== undefined) el.setAttribute('lang', opts.lang);
  if (opts.strings !== undefined) el.strings = opts.strings;
  if (opts.legacy === 'old') el.xml = '<old />';
  else if (opts.legacy === 'restored') el.xml = '<restored />';
  else if (opts.legacy === 'legacy') el.xml = '<legacy />';
  if (opts.treeSource !== undefined) el.treeSource = opts.treeSource;
  return fixture<LyraXmlViewer>(html`${el}`);
}

describeInspectionSourceScaleContract<LyraXmlViewer>({
  tag: 'lr-xml-viewer',
  label: 'XML',
  sourceMode: 'ranged',
  maxHeightVar: '--lr-xml-viewer-max-height',
  strings,
  mount,
  mountInMaxHeightWrapper: async (provider) => {
    const wrapper = await fixture<HTMLElement>(
      html`<div style="--lr-xml-viewer-max-height: 200px"><lr-xml-viewer .strings=${strings} .treeSource=${provider}></lr-xml-viewer></div>`,
    );
    return { wrapper, el: wrapper.querySelector('lr-xml-viewer') as LyraXmlViewer };
  },
  search: (el, query) => el.search(query),
  initialSearchActiveIndex: 0,
  supersededRevealKey: 'k1',
  holdAfterInitialSearch: true,
  setLegacyCurrent: (el) => { el.xml = '<current />'; },
  copyOverflow: { payload: 'é'.repeat(65_538), maxBytes: 131074 },
  millionthRow: {
    mount: async (provider) => {
      let traversals = 0;
      const originalParse = DOMParser.prototype.parseFromString;
      DOMParser.prototype.parseFromString = function (...args) {
        traversals++;
        return originalParse.apply(this, args);
      };
      const el = await fixture<LyraXmlViewer>(
        html`<lr-xml-viewer style="width:320px" max-height="240px" .strings=${strings} .treeSource=${provider}></lr-xml-viewer>`,
      );
      return {
        el,
        assertNoLegacyTraversal: () => { expect(traversals).to.equal(0); },
        cleanup: () => { DOMParser.prototype.parseFromString = originalParse; },
      };
    },
    measureRetained: (el) => {
      const cache = (el as unknown as { hierarchy: { window: { pages: Map<number, { slots?: unknown[] }> } } }).hierarchy.window;
      return Array.from(cache.pages.values()).reduce((count, page) => count + (page.slots?.length ?? 0), 0);
    },
    assertCounters: (counters, retained) => {
      expect(retained).to.be.at.most(400);
      expect(counters.values).to.be.at.most(1200);
    },
  },
});

it('searches a newly assigned XML source before its first render and retires a replaced source', async () => {
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .strings=${strings}></lr-xml-viewer>`);
  const first = source(3).provider;
  const second = source(3).provider;
  const queries: string[] = [];
  first.search = async ({ query }) => {
    queries.push(query);
    return { hits: [], total: 0, exhaustive: true };
  };
  second.search = async ({ query }) => {
    queries.push(query);
    return { hits: [{ key: 'k1' }], total: 1, exhaustive: true };
  };
  el.treeSource = first;
  const retired = el.search('draft');
  el.treeSource = second;
  const current = el.search('final');
  expect(await retired).to.equal(0);
  expect(await current).to.equal(1);
  expect(queries).to.deep.equal(['final']);
  expect(el.shadowRoot!.querySelector('[data-source-key="k1"]')?.textContent).to.include('Value 1');
});

it('reports unavailable and partial search honestly and reports oversized source queries as inexact without failing the source', async () => {
  const { provider } = source(10);
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .strings=${strings} .treeSource=${provider}></lr-xml-viewer>`);
  await ready(el);
  let detail: { matchCountExact: boolean } | undefined;
  el.addEventListener('lr-search-change', (event) => { detail = event.detail; });
  expect(await el.search('missing')).to.equal(0);
  expect(el.shadowRoot!.querySelector('[part="search-status"]')?.textContent).to.include('Search unavailable');
  expect(detail?.matchCountExact).to.equal(false);
  const status = el.shadowRoot!.querySelector('[part="search-status"]')!;
  expect(parseFloat(getComputedStyle(status).paddingInlineStart)).to.be.greaterThan(0);
  provider.search = async () => ({ hits: [{ key: 'k9' }], total: null, exhaustive: false });
  expect(await el.search('partial')).to.equal(1);
  expect(detail?.matchCountExact).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="search-status"]') !== null).to.equal(true);
  expect(await el.search('x'.repeat(4097))).to.equal(0);
  expect(detail?.matchCountExact).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part~="source-error"]') === null).to.equal(true);
});

it('revokes a retained inline copy action as soon as a provider takes authority', async () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const written: string[] = [];
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (value: string) => { written.push(value); } },
  });
  const { provider } = source(1);
  provider.copy = async () => '<from-provider />';
  try {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer copyable .xml=${'<inline />'}></lr-xml-viewer>`);
    const button = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toolbar"] [part="copy-button"]')!;
    const retired = button();

    el.treeSource = provider;
    retired.click();
    expect(written).to.deep.equal([]);
    await ready(el);

    const copied = oneEvent(el, 'lr-copy');
    button().click();
    await copied;
    expect(written).to.deep.equal(['<from-provider />']);
  } finally {
    if (original) Object.defineProperty(navigator, 'clipboard', original);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});

it('keeps inline XML parsing synchronous while provider display bypasses src fetch and restores current inline input', async () => {
  const originalFetch = window.fetch;
  let fetches = 0;
  window.fetch = async () => { fetches++; return new Response('<fetched />'); };
  try {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer src="/ignored.xml" .strings=${strings} .treeSource=${source(1).provider}></lr-xml-viewer>`);
    await ready(el);
    expect(fetches).to.equal(0);
    expect(el.source).to.deep.equal({ kind: 'url', url: '/ignored.xml' });
    let failures = 0;
    el.addEventListener('lr-render-error', () => failures++);
    el.xml = '<broken>';
    expect(failures).to.equal(1);
    el.xml = '<current attr="yes" />';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="source-row"]') !== null).to.equal(true);
    el.treeSource = undefined;
    await el.updateComplete;
    expect(el.shadowRoot!.textContent).to.include('current');
    expect(fetches).to.equal(0);
    el.treeSource = source(1).provider;
    await ready(el);
    el.xml = undefined;
    await el.updateComplete;
    expect(fetches).to.equal(0);
    el.treeSource = undefined;
    await waitUntil(() => el.shadowRoot!.textContent!.includes('fetched'));
    expect(fetches).to.equal(1);
  } finally {
    window.fetch = originalFetch;
  }
});

function canonicalSource() {
  const keys = ['[]', '[0]', '[0,"@id"]'];
  const reveals: string[] = [];
  const provider: InspectionSource = {
    revision: 1,
    async project(request) {
      if (request.action.type === 'reveal') reveals.push(request.action.key);
      const focus = request.action.type === 'reveal' ? keys.indexOf(request.action.key) : -1;
      return {
        state: 'canonical',
        total: 3,
        rows: {
          count: 3,
          keyAt: (index) => keys[index]!,
          indexOfKey: (key: string | number) => keys.indexOf(String(key)),
          itemAt: (index) => ({
            ...createInspectionRow(index),
            key: keys[index]!,
            value: {
              name: index === 2 ? 'id' : index ? 'child' : 'root',
              path: keys[index]!,
              kind: index === 2 ? 'attribute' : 'element',
              value: index === 2 ? 'exact attribute' : undefined,
            },
          }),
        },
        ...(focus < 0 ? {} : { focusIndex: focus }),
      };
    },
  };
  return { provider, reveals };
}

it('resolves canonical element and exact attribute anchors and paints only their matching highlights', async () => {
  const { provider, reveals } = canonicalSource();
  const highlight = { id: 'attribute', anchor: { kind: 'node-path' as const, path: [0, '@id'] }, label: 'Exact attribute' };
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer style="--lr-xml-viewer-highlight-accent-bg:rgb(51, 68, 85);--lr-transition-interactive:none" .strings=${strings} .treeSource=${provider} .highlights=${[highlight]}></lr-xml-viewer>`);
  await ready(el);
  expect(await el.scrollToAnchor({ kind: 'node-path', path: [0, '@id'] })).to.equal(true);
  expect(reveals.at(-1)).to.equal('[0,"@id"]');
  const attribute = Array.from(el.shadowRoot!.querySelectorAll('[part~="source-row"]')).find((row) => row.getAttribute('data-source-key') === '[0,"@id"]')!;
  expect(getComputedStyle(attribute).backgroundColor).to.equal('rgb(51, 68, 85)');
  const button = attribute.querySelector('[part="highlight-action"]')!;
  expect(getComputedStyle(button).getPropertyValue('--_lr-xml-viewer-highlight-background').trim()).to.equal('rgb(51, 68, 85)');
  expect(attribute.querySelector('[part="attribute"][data-active]') !== null).to.equal(true);
  expect(attribute.querySelector('[data-highlight]') !== null).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length).to.equal(1);
  let id = '';
  el.addEventListener('lr-highlight-activate', (event) => { id = event.detail.highlightId; });
  attribute.querySelector<HTMLButtonElement>('[part="highlight-action"]')!.click();
  expect(id).to.equal('attribute');
  expect(await el.scrollToAnchor({ kind: 'node-path', path: [] })).to.equal(true);
});

it('reports the highlights admitted for a tree source and clears the notice at the limit', async () => {
  const { provider } = canonicalSource();
  const highlights = Array.from({ length: 105 }, (_, index) => ({
    id: String(index), anchor: { kind: 'node-path' as const, path: [0] },
  }));
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer lang="en-US" .treeSource=${provider}
    .highlights=${highlights}></lr-xml-viewer>`);
  await ready(el);
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length === 100, 'the source row has 100 actions');
  const notice = () => el.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim();
  expect(notice()).to.equal('Showing 100 of 105 highlights.');
  el.highlights = highlights.slice(0, 100);
  await el.updateComplete;
  expect(notice()).to.equal(undefined);
});

it('counts a repeated source highlight once and keeps its first canonical path', async () => {
  const { provider } = canonicalSource();
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .treeSource=${provider}
    .strings=${{ highlightOfTotal: 'Citation {index} of {total}' }} .highlights=${[
      { id: 'duplicate', anchor: { kind: 'node-path', path: [] } },
      { id: 'duplicate', anchor: { kind: 'node-path', path: [0] } },
      { id: 'attribute', anchor: { kind: 'node-path', path: [0, '@id'] } },
    ]}></lr-xml-viewer>`);
  await ready(el);

  const actions = Array.from(el.shadowRoot!.querySelectorAll('[part="highlight-action"]'));
  expect(actions.map((action) => action.closest('[data-source-key]')?.getAttribute('data-source-key')))
    .to.deep.equal(['[]', '[0,"@id"]']);
  expect(actions.map((action) => action.getAttribute('aria-label')))
    .to.deep.equal(['Citation 1 of 2', 'Citation 2 of 2']);
});

it('cancels pending anchor retries on query, clear, replacement and direct provider reveal', async () => {
  for (const boundary of ['query', 'clear', 'replace', 'reveal']) {
    const { provider } = canonicalSource();
    const project = provider.project;
    let pending = false;
    const gate = deferred<Awaited<ReturnType<InspectionSource['project']>>>();
    provider.project = (request) => {
      if (request.action.type === 'reveal' && request.action.key === '[9]') {
        pending = true;
        return gate.promise;
      }
      return project(request);
    };
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .strings=${strings} .treeSource=${provider}></lr-xml-viewer>`);
    await ready(el);
    const anchor = el.scrollToAnchor({ kind: 'node-path', path: [9] });
    await waitUntil(() => pending);
    if (boundary === 'query') void el.search('new');
    if (boundary === 'clear') el.clearSearch();
    if (boundary === 'replace') el.treeSource = canonicalSource().provider;
    if (boundary === 'reveal') void el.revealSourceKey('[]');
    gate.resolve(await project({
      revision: 1,
      locale: 'en',
      action: { type: 'reset' },
      state: null,
      query: { search: '', hiddenKinds: [] },
      signal: new AbortController().signal,
    }));
    expect(await anchor, boundary).to.equal(false);
    el.remove();
  }
});

it('does not let a pending canonical anchor regain focus after user keyboard navigation', async () => {
  const { provider } = canonicalSource();
  const project = provider.project;
  const gate = deferred<Awaited<ReturnType<InspectionSource['project']>>>();
  let held = false;
  provider.project = (request) => {
    if (request.action.type === 'reveal') {
      held = true;
      return gate.promise;
    }
    return project(request);
  };
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .strings=${strings} .treeSource=${provider}></lr-xml-viewer>`);
  await ready(el);
  const first = el.shadowRoot!.querySelector<HTMLElement>('[part~="source-row"]')!;
  await focusByKeyboard(first);
  const pending = el.scrollToAnchor({ kind: 'node-path', path: [0, '@id'] });
  await waitUntil(() => held);
  await sendKeys({ press: 'Home' });
  gate.resolve(await project({
    revision: 1,
    locale: 'en',
    action: { type: 'reveal', key: '[0,"@id"]' },
    state: null,
    query: { search: '', hiddenKinds: [] },
    signal: new AbortController().signal,
  }));
  expect(await pending).to.equal(false);
  await new Promise((resolve) => setTimeout(resolve, 30));
  const active = el.shadowRoot!.activeElement as HTMLElement | null;
  expect(active?.getAttribute('data-source-key')).to.equal('[]');
});

it('accepts an initial canonical anchor property and rejects bounded malformed paths', async () => {
  const { provider, reveals } = canonicalSource();
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .strings=${strings} .treeSource=${provider} .anchor=${{ kind: 'node-path', path: [0, '@id'] }}></lr-xml-viewer>`);
  await ready(el);
  await waitUntil(() => reveals.includes('[0,"@id"]'));
  const seam = el as unknown as { anchorTimeoutMs: number; anchorRetryIntervalMs: number };
  seam.anchorTimeoutMs = 30;
  seam.anchorRetryIntervalMs = 10;
  for (const path of [[-1], [0.5], ['@'], Array.from({ length: 257 }, () => 0)]) {
    expect(await el.scrollToAnchor({ kind: 'node-path', path })).to.equal(false);
  }
  expect(await el.scrollToAnchor({ kind: 'page', page: 1 })).to.equal(false);
  expect(reveals.every((key) => key === '[0,"@id"]')).to.equal(true);
});

it('checks complete UTF-8 provider copy against normalized XML maxBytes', async () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  let writes = 0;
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async () => { writes++; } },
  });
  try {
    const { provider } = source(1);
    let limit = 0;
    provider.copy = async (request) => { limit = request.maxBytes; return 'ééé'; };
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer copyable max-bytes="5" .treeSource=${provider}></lr-xml-viewer>`);
    await ready(el);
    let errors = 0;
    el.addEventListener('lr-copy-error', () => errors++);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toolbar"] [part="copy-button"]')!.click();
    await waitUntil(() => el.shadowRoot!.querySelector('[part="toolbar"]')?.textContent?.includes('Copy failed') === true);
    expect(limit).to.equal(5);
    expect(writes).to.equal(0);
    expect(errors).to.equal(0);
  } finally {
    if (original) Object.defineProperty(navigator, 'clipboard', original);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});

it('rejects a detached source highlight action after a replacement projection', async () => {
  const { provider } = canonicalSource();
  const highlight = { id: 'old', anchor: { kind: 'node-path' as const, path: [0, '@id'] }, label: 'old' };
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .treeSource=${provider} .highlights=${[highlight]}></lr-xml-viewer>`);
  await ready(el);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="highlight-action"]')!;
  expect(Boolean(button)).to.equal(true);
  el.treeSource = source(1).provider;
  await ready(el);
  await el.updateComplete;
  await waitUntil(() => !button.isConnected);
  let count = 0;
  el.addEventListener('lr-highlight-activate', () => count++);
  button.click();
  expect(count).to.equal(0);
});

it('suppresses an obsolete source error after a localization callback replaces it', async () => {
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .treeSource=${source(1).provider}></lr-xml-viewer>`);
  await ready(el);
  const seam = el as unknown as { localize(key: string, ...args: unknown[]): string; hierarchy: { error: unknown } };
  const original = seam.localize.bind(el);
  let count = 0;
  let replaced = false;
  let errorLabels = 0;
  el.addEventListener('lr-render-error', () => count++);
  seam.localize = ((key: string, ...args: unknown[]) => {
    if (key === 'treeSourceError' && seam.hierarchy.error && !replaced && ++errorLabels === 2) {
      replaced = true;
      el.treeSource = source(1).provider;
    }
    return (original as (...inner: unknown[]) => string)(key, ...args);
  }) as typeof seam.localize;
  const warnings = await captureReentrantUpdateWarning('lr-xml-viewer', async () => {
    el.treeSource = { revision: 1, project: async () => { throw new Error('old'); } };
    await waitUntil(() => replaced);
    await nextFrame();
    expect(count).to.equal(0);
  });
  expect(warnings).to.equal(1);
});

it('keeps source rows readable when the optional copy capability getter throws', async () => {
  const { provider } = source(1);
  let reads = 0;
  Object.defineProperty(provider, 'copy', { get() { reads++; throw new Error('Copy capability unavailable'); } });
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer copyable .strings=${strings} .treeSource=${provider}></lr-xml-viewer>`);
  await ready(el);
  expect(reads).to.be.greaterThan(0);
  expect(el.shadowRoot!.querySelector('[part~="source-row"]')!.textContent).to.contain('Value 0');
  expect(el.shadowRoot!.querySelectorAll('[part="copy-button"]').length).to.equal(0);
});

it('reserves a painted citation for an active source highlight beyond the candidate window', async () => {
  const count = 1_101;
  const keyAt = (index: number) => JSON.stringify([index]);
  const provider: InspectionSource = {
    revision: 1,
    async project(request) {
      const focus = request.action.type === 'reveal' ? Number(JSON.parse(String(request.action.key))[0]) : undefined;
      return {
        state: 'citations',
        total: count,
        rows: {
          count,
          keyAt,
          indexOfKey: (key: string | number) => Number(JSON.parse(String(key))[0]),
          itemAt: (index) => ({
            ...createInspectionRow(index),
            key: keyAt(index),
            setSize: count,
            value: { name: `Node ${index}`, path: keyAt(index), kind: 'element' as const },
          }),
        },
        ...(focus === undefined ? {} : { focusIndex: focus }),
      };
    },
  };
  const highlights = Array.from({ length: count }, (_, index) => ({
    id: `citation-${index}`,
    anchor: { kind: 'node-path' as const, path: [index] },
  }));
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer lang="en" max-height="160px"
    .treeSource=${provider} .highlights=${highlights} active-highlight-id="citation-1100"
    .strings=${{ highlightOfTotal: 'Citation {index} of {total}' }}></lr-xml-viewer>`);
  await ready(el);
  const action = (index: number) => Array.from(el.shadowRoot!.querySelectorAll('[part~="source-row"]'))
    .find((node) => node.getAttribute('data-source-key') === keyAt(index))?.querySelector('[part="highlight-action"]');
  expect(action(0)?.getAttribute('aria-label')).to.equal('Citation 2 of 100');
  expect(await el.revealSourceKey(keyAt(1_100))).to.equal(true);
  expect(action(1_100)?.getAttribute('aria-label')).to.equal('Citation 1 of 100');
  expect(await el.revealSourceKey(keyAt(99))).to.equal(true);
  expect(action(99) === null).to.equal(true);
  el.activeHighlightId = null;
  await el.updateComplete;
  expect(action(99)?.getAttribute('aria-label')).to.equal('Citation 100 of 100');
  el.highlights = [];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length).to.equal(0);
});

it('rejects oversized serialized source paths without asking the provider and keeps neighboring citations usable', async () => {
  const { provider, reveals } = canonicalSource();
  const path = [0, `@${'"'.repeat(32_768)}`] as const;
  expect(path[1]!.length).to.be.lessThan(65_536);
  expect(JSON.stringify(path).length).to.be.greaterThan(65_536);
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .treeSource=${provider} .highlights=${[
    { id: 'oversized', anchor: { kind: 'node-path', path } },
    { id: 'page', anchor: { kind: 'page', page: 1 } },
    { id: 'root', anchor: { kind: 'node-path', path: [] }, label: 'Retained root' },
  ]}></lr-xml-viewer>`);
  await ready(el);
  const seam = el as unknown as { anchorTimeoutMs: number; anchorRetryIntervalMs: number };
  seam.anchorTimeoutMs = 30;
  seam.anchorRetryIntervalMs = 10;
  expect(await el.scrollToAnchor({ kind: 'node-path', path })).to.equal(false);
  expect(reveals).to.deep.equal([]);
  expect(el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length).to.equal(1);
  expect(await el.scrollToAnchor({ kind: 'node-path', path: [] })).to.equal(true);
  expect(reveals).to.deep.equal(['[]']);
});

it('keeps the composed virtual list range and scroll events internal in source mode', async () => {
  const { provider } = source(500);
  const leaked: string[] = [];
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer max-height="200px" .strings=${strings} .treeSource=${provider}
    @lr-visible-range-change=${() => leaked.push('range')} @lr-virtual-scroll=${() => leaked.push('scroll')} @lr-load-more=${() => leaked.push('more')}></lr-xml-viewer>`);
  await ready(el);
  const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  list.scrollToIndex(200, { align: 'start', behavior: 'auto' });
  await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[data-source-key="k200"]')));
  await nextFrame();
  expect(leaked).to.deep.equal([]);
});

it('keeps the projection for whitespace-only and over-length source searches', async () => {
  const { provider, counters } = source(3);
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .strings=${strings} .treeSource=${provider}></lr-xml-viewer>`);
  await ready(el);
  const projects = counters.projects;
  const changes: { matchCount: number; matchCountExact: boolean }[] = [];
  el.addEventListener('lr-search-change', (event) => changes.push((event as CustomEvent).detail));
  expect(await el.search('   ')).to.equal(0);
  expect(await el.search('x'.repeat(4097))).to.equal(0);
  await el.updateComplete;
  expect(counters.projects).to.equal(projects);
  expect(el.shadowRoot!.querySelector('[part~="source-error"]') === null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part~="source-row"]') !== null).to.equal(true);
  expect(changes.at(-1)).to.include({ matchCount: 0, matchCountExact: false });
});

it('reveals source keys and node-path anchors on a cold source bootstrap', async () => {
  for (const mode of ['key', 'anchor'] as const) {
    const { provider } = canonicalSource();
    const el = document.createElement('lr-xml-viewer') as LyraXmlViewer;
    el.treeSource = provider;
    document.body.append(el);
    try {
      const found = mode === 'key' ? el.revealSourceKey('[0]') : el.scrollToAnchor({ kind: 'node-path', path: [0] });
      expect(await found, mode).to.equal(true);
    } finally {
      el.remove();
    }
  }
});

it('lets Escape from source copy and highlight buttons reach enclosing listeners', async () => {
  const { provider } = canonicalSource();
  provider.copy = async () => 'copied';
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer copyable .strings=${strings} .treeSource=${provider}
    .highlights=${[{ id: 'h', anchor: { kind: 'node-path' as const, path: [0] } }]}></lr-xml-viewer>`);
  const selectors = ['[part="toolbar"] [part="copy-button"]', '[part~="source-row"] [part="copy-button"]', '[part~="source-row"] [part="highlight-action"]'];
  await waitUntil(() => selectors.every((selector) => el.shadowRoot!.querySelector(selector)));
  const seen: string[] = [];
  const listener = (event: KeyboardEvent): void => { seen.push(event.key); };
  document.addEventListener('keydown', listener);
  try {
    for (const selector of selectors)
      el.shadowRoot!.querySelector(selector)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
  } finally {
    document.removeEventListener('keydown', listener);
  }
  expect(seen).to.deep.equal(['Escape', 'Escape', 'Escape']);
});

it('frames the source tree like the legacy tree', async () => {
  const legacy = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${'<root/>'}></lr-xml-viewer>`);
  const base = getComputedStyle(legacy.shadowRoot!.querySelector('[part="base"]')!);
  const { provider } = source(2);
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .strings=${strings} .treeSource=${provider}></lr-xml-viewer>`);
  await ready(el);
  const tree = getComputedStyle(el.shadowRoot!.querySelector('[part~="tree"]')!);
  expect(tree.fontFamily).to.equal(base.fontFamily);
  expect(tree.fontSize).to.equal(base.fontSize);
  expect(tree.borderTopStyle).to.equal('solid');
  expect(tree.borderTopWidth).to.equal(base.borderTopWidth);
  expect(tree.backgroundColor).to.equal(base.backgroundColor);
});

it('treats a non-string search query as empty in source and legacy modes', async () => {
  const { provider } = source(3);
  const sourced = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .strings=${strings} .treeSource=${provider}></lr-xml-viewer>`);
  await ready(sourced);
  const legacy = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${'<null a="42">undefined</null>'}></lr-xml-viewer>`);
  for (const el of [sourced, legacy]) {
    const details: { query: unknown; matchCount: number }[] = [];
    el.addEventListener('lr-search-change', (event) => details.push((event as CustomEvent).detail));
    for (const query of [null, undefined, 42]) {
      expect(await el.search(query as unknown as string), String(query)).to.equal(0);
      await el.updateComplete;
    }
    expect(details.every((detail) => detail.query === '' && detail.matchCount === 0), JSON.stringify(details)).to.equal(true);
  }
});

it('keeps two highlights on one provider row, and the copy feedback of a row named document, apart', async () => {
  const { provider } = canonicalSource();
  const project = provider.project;
  provider.project = async (request) => {
    const projection = await project(request);
    const { rows } = projection;
    if (!('itemAt' in rows)) return projection;
    const rename = (index: number): string => (index === 1 ? 'document' : String(rows.keyAt(index)));
    return { ...projection, rows: {
      ...rows,
      keyAt: rename,
      itemAt: (index: number) => { const row = rows.itemAt(index); return { ...row, key: rename(index), value: { ...row.value, path: rename(index) } }; },
    } };
  };
  provider.copy = async () => 'copied';
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer copyable .strings=${strings} .treeSource=${provider} .highlights=${[
    { id: 'one', anchor: { kind: 'node-path' as const, path: [] } }, { id: 'two', anchor: { kind: 'node-path' as const, path: [] } },
  ]}></lr-xml-viewer>`);
  await ready(el);
  const activated: string[] = [];
  el.addEventListener('lr-highlight-activate', (event) => { activated.push(event.detail.highlightId); });
  for (const action of el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="highlight-action"]')) action.click();
  expect(activated).to.deep.equal(['one', 'two']);

  const button = (scope: string): HTMLButtonElement => el.shadowRoot!.querySelector<HTMLButtonElement>(`${scope} [part="copy-button"]`)!;
  const before = button('[part="toolbar"]').textContent;
  await withClipboard({ writeText: () => Promise.resolve() }, async () => {
    const rest = button('[data-source-key="document"]').textContent;
    button('[data-source-key="document"]').click();
    await waitUntil(() => button('[data-source-key="document"]').textContent !== rest);
  });
  expect(button('[part="toolbar"]').textContent).to.equal(before);
});
