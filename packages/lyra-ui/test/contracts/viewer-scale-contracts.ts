import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type {
  LyraHierarchyQuery,
  LyraHierarchyRow,
  LyraHierarchySource,
  LyraInspectionNode,
} from '../../src/data-sources.js';
import type { LyraLocaleStrings } from '../../src/internal/localization.js';
import type { LyraVirtualList } from '../../src/components/layout/virtual-list/virtual-list.class.js';
import { expectDevWarning } from '../expected-dev-warnings.js';
import { recordScaleMeasurement } from '../scale-budgets.js';
import { focusByKeyboard } from '../wtr-focus.js';
import { deferred } from './viewer-transport-ownership.js';

export type InspectionSource = LyraHierarchySource<LyraInspectionNode, LyraHierarchyQuery>;

export interface InspectionSourceCounters {
  projects: number;
  values: number;
  keys: number;
  lookups: number;
}

export interface InspectionSourceHost extends HTMLElement {
  treeSource: InspectionSource | undefined;
  maxHeight: string;
  copyable: boolean;
  strings: LyraLocaleStrings;
  readonly updateComplete: Promise<boolean>;
  revealSourceKey(key: string): Promise<boolean>;
  searchNext(): Promise<boolean>;
  searchPrevious(): Promise<boolean>;
  clearSearch(): void;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

export function createInspectionRow(index: number, value = `Value ${index}`): LyraHierarchyRow<LyraInspectionNode> {
  return {
    key: `k${index}`,
    value: { name: `Key ${index}`, path: `k${index}`, kind: 'scalar', value },
    parentKey: null,
    level: 1,
    position: index + 1,
    setSize: 1_000_000,
    childCount: 0,
    expanded: false,
    selected: false,
  };
}

export function createInspectionSource(
  count = 1_000_000,
  mode: 'indexed' | 'ranged' = 'indexed',
): { provider: InspectionSource; counters: InspectionSourceCounters } {
  const counters: InspectionSourceCounters = { projects: 0, values: 0, keys: 0, lookups: 0 };
  const provider: InspectionSource = {
    revision: 1,
    async project(request) {
      counters.projects++;
      const key = request.action.type === 'reveal' ? request.action.key : '';
      return {
        state: `state-${counters.projects}`,
        total: count,
        rows: mode === 'ranged'
          ? {
              count,
              indexOfKey: async (lookupKey: string) => {
                counters.lookups++;
                return Number(lookupKey.slice(1));
              },
              async read({ offset, limit }) {
                return Array.from({ length: limit }, (_, index) => {
                  counters.values++;
                  return createInspectionRow(offset + index);
                });
              },
            }
          : {
              count,
              keyAt: (index) => {
                counters.keys++;
                return `k${index}`;
              },
              indexOfKey: (lookupKey: string | number) => {
                counters.lookups++;
                return Number(String(lookupKey).slice(1));
              },
              itemAt: (index) => {
                counters.values++;
                return createInspectionRow(index);
              },
            },
        ...(key && /^k\d+$/.test(key) && Number(key.slice(1)) < count ? { focusIndex: Number(key.slice(1)) } : {}),
      };
    },
  };
  return { provider, counters };
}

export function waitForInspectionSourceRow(el: HTMLElement): Promise<void> {
  return waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part~="source-row"]')));
}

export interface InspectionMountOptions {
  readonly treeSource?: InspectionSource;
  readonly strings?: Record<string, string>;
  readonly copyable?: boolean;
  readonly maxHeight?: string;
  readonly maxNodes?: number;
  readonly maxBytes?: number;
  readonly lang?: string;
  readonly legacy?: 'old' | 'restored' | 'legacy';
}

export interface InspectionSourceScaleContractOptions<T extends InspectionSourceHost> {
  readonly tag: 'lr-json-viewer' | 'lr-xml-viewer';
  readonly label: 'JSON' | 'XML';
  readonly sourceMode: 'indexed' | 'ranged';
  readonly maxHeightVar: '--lr-json-viewer-max-height' | '--lr-xml-viewer-max-height';
  readonly strings: Record<string, string>;
  readonly mount: (options?: InspectionMountOptions) => Promise<T>;
  readonly mountInMaxHeightWrapper: (
    provider: InspectionSource,
  ) => Promise<{ wrapper: HTMLElement; el: T }>;
  readonly search: (el: T, query: string) => Promise<number>;
  readonly initialSearchActiveIndex: number;
  readonly supersededRevealKey: 'k0' | 'k1';
  readonly holdAfterInitialSearch: boolean;
  readonly setLegacyCurrent: (el: T) => void;
  readonly copyOverflow: { readonly payload: string; readonly maxBytes?: number };
  readonly millionthRow: {
    readonly mount: (provider: InspectionSource) => Promise<{
      el: T;
      assertNoLegacyTraversal: () => void;
      cleanup: () => void;
    }>;
    readonly measureRetained: (el: T) => number;
    readonly assertCounters: (counters: InspectionSourceCounters, retained: number) => void;
    readonly extraMeasurementFields?: (counters: InspectionSourceCounters) => Record<string, number>;
  };
}

/** Shared scale, global search, copy, isolation, and lifecycle contracts for `lr-json-viewer` and `lr-xml-viewer` `treeSource` mode. */
export function describeInspectionSourceScaleContract<T extends InspectionSourceHost>(
  options: InspectionSourceScaleContractOptions<T>,
): void {
  const {
    tag,
    label,
    sourceMode,
    maxHeightVar,
    strings,
    mount,
    mountInMaxHeightWrapper,
    search,
    initialSearchActiveIndex,
    supersededRevealKey,
    holdAfterInitialSearch,
    setLegacyCurrent,
    copyOverflow,
    millionthRow,
  } = options;

  const makeSource = (count = 1_000_000) => createInspectionSource(count, sourceMode);

  it(`reaches first middle and actual millionth ${label} source rows without traversing legacy data`, async () => {
    expectDevWarning('virtual-list-scroll-scaling');
    const { provider, counters } = makeSource();
    const { el, assertNoLegacyTraversal, cleanup } = await millionthRow.mount(provider);
    try {
      await waitForInspectionSourceRow(el);
      assertNoLegacyTraversal();
      for (const key of ['k0', 'k500000', 'k999999']) {
        expect(await el.revealSourceKey(key)).to.equal(true);
        expect(el.shadowRoot!.querySelector(`[data-source-key="${key}"]`)?.textContent).to.include(key.replace('k', 'Value '));
      }
      const last = el.shadowRoot!.querySelector('[data-source-key="k999999"]')!;
      expect(last.getAttribute('aria-posinset')).to.equal('1000000');
      expect(last.getAttribute('aria-setsize')).to.equal('1000000');
      const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
      expect((list.source as { count: number }).count).to.equal(1_000_000);
      expect(list.projectedRows.length).to.be.at.most(301);
      expect(list.getBoundingClientRect().height).to.be.at.most(240);
      const retained = millionthRow.measureRetained(el);
      recordScaleMeasurement(tag, 'source-wide@1000000', {
        logical: (list.source as { count: number }).count,
        values: counters.values,
        ...(millionthRow.extraMeasurementFields ? millionthRow.extraMeasurementFields(counters) : {}),
        lookups: counters.lookups,
        projects: counters.projects,
        mounted: el.shadowRoot!.querySelectorAll('[part~="source-row"]').length,
        retained,
      });
      millionthRow.assertCounters(counters, retained);
      expect(el.shadowRoot!.querySelectorAll('[part="copy-button"]').length).to.equal(0);
    } finally {
      cleanup();
    }
  });

  it(`uses global node hits independently of maxNodes and moves the ${label} cursor without repeating search`, async () => {
    expectDevWarning('virtual-list-scroll-scaling');
    const { provider } = makeSource();
    let searches = 0;
    const queries: string[] = [];
    const project = provider.project;
    provider.project = (request) => {
      queries.push(request.query.search);
      return project(request);
    };
    provider.search = async (request) => {
      searches++;
      expect(request.limit).to.equal(10000);
      expect(request.query).to.equal('final');
      return { hits: [{ key: 'k999999' }], total: 1, exhaustive: true };
    };
    const el = await mount({ maxNodes: 1, strings, treeSource: provider });
    await waitForInspectionSourceRow(el);
    const details: { activeIndex: number; matchCount: number; matchCountExact: boolean }[] = [];
    el.addEventListener('lr-search-change', (event) => details.push((event as CustomEvent).detail));
    expect(await search(el, 'final')).to.equal(1);
    expect(details.at(-1)).to.include({ activeIndex: initialSearchActiveIndex, matchCount: 1, matchCountExact: true });
    expect(await el.searchNext()).to.equal(true);
    expect(el.shadowRoot!.querySelector('[data-source-key="k999999"]') !== null).to.equal(true);
    expect(await el.searchPrevious()).to.equal(true);
    expect(searches).to.equal(1);
    expect(queries).to.include('final');
    el.clearSearch();
    await el.updateComplete;
    expect(details.at(-1)).to.include({ activeIndex: -1, matchCount: 0 });
  });

  it('copies complete provider scopes and suppresses a stale provider result before clipboard effects', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writes: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => { writes.push(text); } },
    });
    try {
      const { provider } = makeSource(2);
      const scopes: string[] = [];
      let pending: ReturnType<typeof deferred<string>> | undefined;
      provider.copy = async (request) => {
        scopes.push(`${request.scope}:${request.key}`);
        expect(request.maxBytes).to.equal(25 * 1024 * 1024);
        return pending ? pending.promise : `complete:${request.scope}`;
      };
      const el = await mount({ copyable: true, strings, treeSource: provider });
      await waitForInspectionSourceRow(el);
      let copies = 0;
      el.addEventListener('lr-copy', () => copies++);
      el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="k1"] [part="copy-button"]')!.click();
      await waitUntil(() => copies === 1);
      expect(scopes[0]).to.equal('node:k1');
      expect(writes).to.deep.equal(['complete:node']);
      pending = deferred<string>();
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toolbar"] [part="copy-button"]')!.click();
      await waitUntil(() => scopes.length === 2);
      el.clearSearch();
      pending.resolve('stale');
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(scopes[1]).to.equal('document:null');
      expect(writes.length).to.equal(1);
      expect(copies).to.equal(1);
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('refreshes same-identity sources on explicit keyless intent and restores current legacy input on unset', async () => {
    const { provider, counters } = makeSource(1);
    let value = 'First';
    const project = provider.project;
    provider.project = async (request) => {
      const result = await project(request);
      return {
        ...result,
        rows: {
          count: 1,
          keyAt: () => 'k0',
          indexOfKey: () => 0,
          itemAt: () => createInspectionRow(0, value),
        },
      };
    };
    const el = await mount({ legacy: 'old', strings, treeSource: provider });
    await waitForInspectionSourceRow(el);
    const calls = counters.projects;
    el.maxHeight = '220px';
    await el.updateComplete;
    expect(counters.projects).to.equal(calls);
    value = 'Second';
    el.requestUpdate();
    el.copyable = true;
    await waitUntil(() => el.shadowRoot!.textContent!.includes('Second'));
    expect(counters.projects).to.equal(calls + 1);
    setLegacyCurrent(el);
    await el.updateComplete;
    el.treeSource = undefined;
    await el.updateComplete;
    expect(el.shadowRoot!.textContent).to.include('current');
    expect(el.shadowRoot!.querySelector('lr-virtual-list') === null).to.equal(true);
  });

  it('rejects malformed display records without getters and renders compact million-deep metadata', async () => {
    const { provider } = makeSource(1);
    const project = provider.project;
    let getters = 0;
    let invalid = false;
    provider.project = async (request) => {
      const result = await project(request);
      return {
        ...result,
        rows: {
          count: 1,
          keyAt: () => 'k0',
          indexOfKey: () => 0,
          itemAt: () => {
            const record = { ...createInspectionRow(0, 'Deep'), level: 1_000_000 };
            if (invalid) Object.defineProperty(record.value, 'name', { get() { getters++; return 'unsafe'; } });
            return record;
          },
        },
      };
    };
    const el = await mount({ strings, treeSource: provider });
    await waitForInspectionSourceRow(el);
    const element = el.shadowRoot!.querySelector<HTMLElement>('[part~="source-row"]')!;
    expect(element.getAttribute('aria-level')).to.equal('1000000');
    expect(element.style.getPropertyValue('--source-depth')).to.equal('32');
    invalid = true;
    el.treeSource = provider;
    await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part~="source-error"]')));
    expect(getters).to.equal(0);
  });

  it(`uses shared keyboard navigation to reach the final ${label} source node`, async () => {
    expectDevWarning('virtual-list-scroll-scaling');
    const { provider } = makeSource();
    const el = await mount({ strings, treeSource: provider });
    await waitForInspectionSourceRow(el);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[part~="source-row"]')!);
    await sendKeys({ press: 'End' });
    await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[data-source-key="k999999"]')));
  });

  it('repeats same-query search as a new intent and settles coalesced older calls without publishing their hits', async () => {
    const { provider } = makeSource(2);
    let searches = 0;
    provider.search = async () => {
      searches++;
      return { hits: [{ key: 'k1' }], total: 1, exhaustive: true };
    };
    const el = await mount({ strings, treeSource: provider });
    await waitForInspectionSourceRow(el);
    expect(await search(el, 'same')).to.equal(1);
    expect(await search(el, 'same')).to.equal(1);
    expect(searches).to.equal(2);
    const old = search(el, 'old');
    const latest = search(el, 'new');
    expect(await old).to.equal(0);
    expect(await latest).to.equal(1);
  });

  it('holds one physical provider search across supersession and rejects malformed whole hit replies', async () => {
    const { provider } = makeSource(2);
    const pending = deferred<{ hits: { key: string }[]; total: number; exhaustive: boolean }>();
    let searches = 0;
    provider.search = async () => {
      searches++;
      return searches === 1 ? pending.promise : { hits: [{ key: 'k1' }], total: 1, exhaustive: true };
    };
    const el = await mount({ strings, treeSource: provider });
    await waitForInspectionSourceRow(el);
    const old = search(el, 'old');
    await waitUntil(() => searches === 1);
    const latest = search(el, 'latest');
    expect(await old).to.equal(0);
    expect(searches).to.equal(1);
    pending.resolve({ hits: [{ key: 'k0' }], total: 1, exhaustive: true });
    expect(await latest).to.equal(1);
    expect(searches).to.equal(2);
    provider.search = async () => ({
      hits: Array.from({ length: 10001 }, (_, i) => ({ key: `k${i}` })),
      total: 10001,
      exhaustive: true,
    });
    expect(await search(el, 'overflow')).to.equal(0);
    expect(await el.searchNext()).to.equal(false);
  });

  it('revokes provider search on replacement, unset, disconnect, adoption and locale changes', async () => {
    for (const boundary of ['replace', 'unset', 'disconnect', 'adopt', 'locale']) {
      const { provider } = makeSource(2);
      const pending = deferred<{ hits: { key: string }[]; total: number; exhaustive: boolean }>();
      let called = false;
      provider.search = () => {
        called = true;
        return pending.promise;
      };
      const el = await mount({ legacy: 'restored', strings, treeSource: provider });
      await waitForInspectionSourceRow(el);
      const task = search(el, 'old');
      await waitUntil(() => called);
      if (boundary === 'replace') el.treeSource = makeSource(2).provider;
      if (boundary === 'unset') el.treeSource = undefined;
      if (boundary === 'disconnect') el.remove();
      if (boundary === 'locale') el.lang = 'fr';
      if (boundary === 'adopt') {
        const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
        frame.contentDocument!.body.appendChild(frame.contentDocument!.adoptNode(el));
      }
      pending.resolve({ hits: [{ key: 'k1' }], total: 1, exhaustive: true });
      expect(await task, boundary).to.equal(0);
      el.remove();
    }
  });

  it('copies containers as complete subtrees and suppresses clipboard feedback after a later source wins', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const write = deferred<void>();
    let writes = 0;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => { writes++; return write.promise; } },
    });
    try {
      const { provider } = makeSource(1);
      const project = provider.project;
      let scope = '';
      provider.project = async (request) => {
        const result = await project(request);
        return {
          ...result,
          rows: {
            count: 1,
            keyAt: () => 'k0',
            indexOfKey: () => 0,
            itemAt: () => ({
              ...createInspectionRow(0),
              childCount: 1,
              value: { name: 'Container', path: 'k0', kind: 'object' as const },
            }),
          },
        };
      };
      provider.copy = async (request) => {
        scope = request.scope;
        return '{"complete":true}';
      };
      const el = await mount({ copyable: true, strings, treeSource: provider });
      await waitForInspectionSourceRow(el);
      let copied = 0;
      el.addEventListener('lr-copy', () => copied++);
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="source-row"] [part="copy-button"]')!.click();
      await waitUntil(() => writes === 1);
      expect(scope).to.equal('subtree');
      el.treeSource = makeSource(1).provider;
      write.resolve();
      await el.updateComplete;
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(copied).to.equal(0);
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('does not write clipboard when a clipboard capability getter replaces provider authority', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    let writes = 0;
    let el!: T;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      get() {
        el.treeSource = makeSource(1).provider;
        return { writeText: async () => { writes++; } };
      },
    });
    try {
      const { provider } = makeSource(1);
      provider.copy = async () => 'old';
      el = await mount({ copyable: true, strings, treeSource: provider });
      await waitForInspectionSourceRow(el);
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toolbar"] [part="copy-button"]')!.click();
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(writes).to.equal(0);
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('reaches a real million-deep ranged hierarchy by compact keys and reveals a collapsed descendant', async () => {
    expectDevWarning('virtual-list-scroll-scaling');
    let reads = 0;
    let maximum = 0;
    let inFlight = 0;
    let values = 0;
    const provider: InspectionSource = {
      revision: 1,
      async project(request) {
        let closed = request.state === null ? -1 : Number(request.state);
        if (request.action.type === 'reset' || request.action.type === 'reveal') closed = -1;
        if (request.action.type === 'toggle') closed = request.action.expanded ? -1 : Number(request.action.key.slice(1));
        const visible = closed < 0 ? 1_000_000 : closed + 1;
        return {
          state: String(closed),
          total: 1_000_000,
          rows: {
            count: visible,
            indexOfKey: async (key: string) => {
              const index = Number(key.slice(1));
              return index < visible ? index : null;
            },
            read: async (range) => {
              reads++;
              inFlight++;
              maximum = Math.max(maximum, inFlight);
              await Promise.resolve();
              inFlight--;
              return Array.from({ length: range.limit }, (_, offset) => {
                const index = range.offset + offset;
                values++;
                return {
                  ...createInspectionRow(index),
                  parentKey: index ? `k${index - 1}` : null,
                  level: index + 1,
                  position: 1,
                  setSize: 1,
                  childCount: index < 999999 ? 1 : 0,
                  expanded: index !== closed && index < 999999,
                };
              });
            },
          },
          ...(request.action.type === 'reveal' ? { focusIndex: Number(request.action.key.slice(1)) } : {}),
        };
      },
    };
    const el = await mount({ maxHeight: '200px', strings, treeSource: provider });
    await waitForInspectionSourceRow(el);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="k0"] [part~="source-toggle"]')!.click();
    await waitUntil(() => el.shadowRoot!.querySelector('[data-source-key="k0"]')?.getAttribute('aria-expanded') === 'false');
    expect(await el.revealSourceKey('k999999')).to.equal(true);
    const last = el.shadowRoot!.querySelector('[data-source-key="k999999"]')!;
    expect(last.getAttribute('aria-level')).to.equal('1000000');
    expect(last.getAttribute('aria-setsize')).to.equal('1');
    expect(el.shadowRoot!.querySelectorAll('[part~="source-row"]').length).to.be.at.most(301);
    recordScaleMeasurement(tag, 'source-deep@1000000', {
      logical: 1_000_000,
      reads,
      values,
      maximum,
      mounted: el.shadowRoot!.querySelectorAll('[part~="source-row"]').length,
    });
    expect(maximum).to.be.at.most(2);
    expect(reads).to.be.lessThan(20);
    expect(values).to.be.lessThan(2000);
  });

  it('rejects oversized fields and a viewport whose individually valid records exceed aggregate payload', async () => {
    for (const overflow of ['field', 'aggregate']) {
      const { provider } = makeSource(400);
      let reads = 0;
      provider.project = async () => ({
        state: 'state',
        total: 400,
        rows: overflow === 'aggregate'
          ? {
              count: 400,
              indexOfKey: async (key: string) => Number(key.slice(1)),
              read: async (range) => {
                reads++;
                return Array.from({ length: range.limit }, (_, offset) => createInspectionRow(range.offset + offset, 'x'.repeat(65536)));
              },
            }
          : {
              count: 400,
              keyAt: (index: number) => `k${index}`,
              indexOfKey: (key: string | number) => Number(String(key).slice(1)),
              itemAt: (index: number) => {
                reads++;
                return createInspectionRow(index, 'x'.repeat(overflow === 'field' ? 65537 : 65536));
              },
            },
      });
      const el = await mount({ maxHeight: '12000px', strings, treeSource: provider });
      await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part~="source-error"]')));
      for (let frame = 0; frame < 12; frame++) {
        await el.updateComplete;
        await el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')?.updateComplete;
        await nextFrame();
      }
      const before = reads;
      for (let frame = 0; frame < 8; frame++) await nextFrame();
      expect(reads).to.equal(before);
      expect(el.shadowRoot!.querySelectorAll('[part~="source-row"]').length).to.be.lessThan(31);
      el.remove();
    }
  });

  it('rejects provider copy overflow without clipboard or clipboard-error events', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    let writes = 0;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { writes++; } },
    });
    try {
      const { provider } = makeSource(1);
      provider.copy = async () => copyOverflow.payload;
      const el = await mount({
        copyable: true,
        ...(copyOverflow.maxBytes === undefined ? {} : { maxBytes: copyOverflow.maxBytes }),
        strings,
        treeSource: provider,
      });
      await waitForInspectionSourceRow(el);
      let clipboardErrors = 0;
      el.addEventListener('lr-copy-error', () => clipboardErrors++);
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toolbar"] [part="copy-button"]')!.click();
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="toolbar"]')?.textContent?.includes('Copy failed') === true,
        'bounded copy failure',
        { timeout: 5000 },
      );
      expect(writes).to.equal(0);
      expect(clipboardErrors).to.equal(0);
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('uses unregistered English source fallbacks and accepts instance overrides', async () => {
    const { provider } = makeSource(1);
    const el = await mount({ lang: 'en', treeSource: provider });
    await waitForInspectionSourceRow(el);
    expect(el.shadowRoot!.querySelector('[part~="source-status"]')?.textContent).to.include('1 visible of 1 node.');
    expect(await search(el, 'missing')).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="search-status"]')?.textContent).to.include('Search is unavailable for this data source.');
    el.strings = { sourceSearchUnavailable: 'Custom unavailable' };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="search-status"]')?.textContent).to.include('Custom unavailable');
  });

  it('suppresses a legacy clipboard completion after provider display takes authority', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const pending = deferred<void>();
    let writes = 0;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => { writes++; return pending.promise; } },
    });
    try {
      const el = await mount({ copyable: true, legacy: 'legacy' });
      let copies = 0;
      el.addEventListener('lr-copy', () => copies++);
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toolbar"] [part="copy-button"]')!.click();
      await waitUntil(() => writes === 1);
      el.treeSource = makeSource(1).provider;
      await waitForInspectionSourceRow(el);
      pending.resolve();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(copies).to.equal(0);
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('does not emit clipboard failure events after localization installs a newer source', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { throw new Error('denied'); } },
    });
    try {
      const { provider } = makeSource(1);
      provider.copy = async () => 'old';
      const el = await mount({ copyable: true, treeSource: provider });
      await waitForInspectionSourceRow(el);
      let errors = 0;
      el.addEventListener('lr-copy-error', () => errors++);
      const seam = el as unknown as { localize(key: string, ...args: unknown[]): string };
      const localize = seam.localize.bind(el);
      let replaced = false;
      seam.localize = ((key: string, ...args: unknown[]) => {
        if (key === 'copyFailed' && !replaced) {
          replaced = true;
          el.treeSource = makeSource(1).provider;
        }
        return (localize as (...inner: unknown[]) => string)(key, ...args);
      }) as typeof seam.localize;
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toolbar"] [part="copy-button"]')!.click();
      await waitUntil(() => replaced);
      await nextFrame();
      expect(errors).to.equal(0);
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('does not run a detached source row copy after a newer projection commits', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => {} },
    });
    try {
      const { provider } = makeSource(2);
      const project = provider.project;
      provider.project = async (request) => (
        request.action.type === 'reveal'
          ? {
              state: 'new',
              total: 2,
              rows: { count: 1, keyAt: () => 'k1', indexOfKey: () => 0, itemAt: () => createInspectionRow(1) },
              focusIndex: 0,
            }
          : project(request)
      );
      let copies = 0;
      provider.copy = async () => {
        copies++;
        return 'value';
      };
      const el = await mount({ copyable: true, treeSource: provider });
      await waitForInspectionSourceRow(el);
      const old = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="source-row"] [part="copy-button"]')!;
      expect(await el.revealSourceKey('k1')).to.equal(true);
      await el.updateComplete;
      expect(old.isConnected).to.equal(false);
      old.click();
      await nextFrame();
      expect(copies).to.equal(0);
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('does not publish a superseded source search navigation', async () => {
    const { provider } = makeSource(3);
    provider.search = async () => ({ hits: [{ key: 'k0' }, { key: 'k1' }], total: 2, exhaustive: true });
    const project = provider.project;
    const pending = deferred<Awaited<ReturnType<InspectionSource['project']>>>();
    let held = false;
    let hold = !holdAfterInitialSearch;
    provider.project = async (req) => {
      const result = await project(req);
      if (req.action.type === 'reveal' && req.action.key === supersededRevealKey && hold) {
        held = true;
        return pending.promise;
      }
      return result;
    };
    const el = await mount({ treeSource: provider });
    await waitForInspectionSourceRow(el);
    expect(await search(el, 'x')).to.equal(2);
    hold = true;
    let events = 0;
    el.addEventListener('lr-search-change', () => events++);
    const old = el.searchNext();
    await waitUntil(() => held);
    const current = el.searchNext();
    expect(await old).to.equal(false);
    expect(events).to.equal(0);
    pending.resolve(await project({
      revision: 1,
      locale: 'en',
      signal: new AbortController().signal,
      state: null,
      query: { search: 'x', hiddenKinds: [] },
      action: { type: 'reveal', key: 'k0' },
    }));
    expect(await current).to.equal(true);
    expect(events).to.equal(1);
  });

  describe('provider copy clipboard failures', () => {
    async function copyWith(clipboard: unknown) {
      const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
      try {
        const { provider } = makeSource(1);
        provider.copy = async () => 'provider-document';
        const el = await mount({ copyable: true, strings, treeSource: provider });
        await waitForInspectionSourceRow(el);
        const events: string[] = [];
        let outcome: { ok: boolean; reason?: string; text?: string } | undefined;
        el.addEventListener('lr-error', () => events.push('error'));
        el.addEventListener('lr-copy', () => events.push('copy'));
        el.addEventListener('lr-copy-error', (event) => {
          events.push('copy-error');
          outcome = (event as CustomEvent).detail;
        });
        el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toolbar"] [part="copy-button"]')!.click();
        await waitUntil(() => events.includes('copy-error'), 'copy failure event');
        return { events, outcome };
      } finally {
        if (original) Object.defineProperty(navigator, 'clipboard', original);
        else Reflect.deleteProperty(navigator, 'clipboard');
      }
    }

    const cases = [
      {
        name: 'unsupported when the clipboard API is absent',
        clipboard: undefined,
        expected: { ok: false, reason: 'unsupported', text: 'provider-document' },
      },
      {
        name: 'denied when the clipboard write is refused',
        expected: { ok: false, reason: 'denied' },
        clipboard: { writeText: () => Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' })) },
      },
    ];
    for (const { name, clipboard, expected } of cases) {
      it(`reports a ${name}`, async () => {
        const { events, outcome } = await copyWith(clipboard);
        expect(events).to.deep.equal(['copy-error']);
        expect(outcome).to.include(expected);
      });
    }
  });

  it(`lets an ancestor ${maxHeightVar} size the source tree unless max-height is set`, async () => {
    const blockSize = (el: T) => getComputedStyle(el.shadowRoot!.querySelector<HTMLElement>('.source-tree')!).blockSize;
    const { wrapper, el } = await mountInMaxHeightWrapper(makeSource(50).provider);
    await waitForInspectionSourceRow(el);
    expect(blockSize(el)).to.equal('200px');
    el.maxHeight = '240px';
    await el.updateComplete;
    expect(blockSize(el)).to.equal('240px');
    el.maxHeight = '';
    wrapper.style.removeProperty(maxHeightVar);
    await el.updateComplete;
    expect(blockSize(el)).to.equal('320px');
  });

  it('has no tree-source match to step to before the source runtime binds', async () => {
    const el = await mount({ strings });
    el.treeSource = makeSource(10).provider;
    expect(await el.searchNext()).to.equal(false);
    expect(await el.searchPrevious()).to.equal(false);
    await waitForInspectionSourceRow(el);
  });
}

export interface VirtualizedTreeToggleContractOptions<
  T extends HTMLElement & { copyable: boolean; readonly updateComplete: Promise<boolean> },
> {
  readonly label: 'JSON' | 'XML';
  readonly mount: () => Promise<T>;
  readonly secondBranchKey: string;
  readonly toggleSelector: string;
  readonly rowSelector: string;
  readonly heights: readonly [number, number];
}

/** Shared incremental virtualized row-patching contract for legacy `<lr-json-viewer>` and `<lr-xml-viewer>`. */
export function describeVirtualizedTreeToggleContract<
  T extends HTMLElement & { copyable: boolean; readonly updateComplete: Promise<boolean> },
>(options: VirtualizedTreeToggleContractOptions<T>): void {
  const { label, mount, secondBranchKey, toggleSelector, rowSelector, heights } = options;

  it(`patches virtualized ${label} rows incrementally on node toggle while keeping renderItem stable and preserving measurements`, async () => {
    const el = await mount();
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as unknown as HTMLElement & {
      renderItem: unknown;
      source: { count: number; indexOfKey?: (key: string | number) => number };
      measuredHeights: Map<string, number>;
      pendingRowMeasurements: Map<string, { index: number; height: number }>;
      applyPendingRowMeasurements(): void;
      identityAt(index: number): string;
      rowResizeObserver?: ResizeObserver;
    };
    expect(list !== null).to.equal(true);
    expect(typeof list.source.indexOfKey).to.equal('function');
    const initialRenderItem = list.renderItem;
    const initialCount = list.source.count;

    const observer = list.rowResizeObserver;
    observer?.disconnect();
    list.rowResizeObserver = undefined;
    list.pendingRowMeasurements.clear();
    try {
      const rootKey = list.identityAt(0);
      const secondIndex = list.source.indexOfKey!(secondBranchKey);
      expect(secondIndex).to.be.greaterThan(1);
      const secondKey = list.identityAt(secondIndex);
      list.pendingRowMeasurements.set(rootKey, { index: 0, height: heights[0] });
      list.pendingRowMeasurements.set(secondKey, { index: secondIndex, height: heights[1] });
      list.applyPendingRowMeasurements();
      await el.updateComplete;

      const toggles = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>(toggleSelector)];
      expect(toggles.length).to.be.greaterThan(1);
      toggles[1]!.click();
      await el.updateComplete;

      expect(list.renderItem).to.equal(initialRenderItem);
      expect(list.source.count).to.be.lessThan(initialCount);
      const shiftedIndex = list.source.indexOfKey!(secondBranchKey);
      expect(shiftedIndex).to.be.greaterThan(0);
      expect(shiftedIndex).to.be.lessThan(secondIndex);
      expect(list.measuredHeights.get(rootKey)).to.equal(heights[0]);
      expect(list.measuredHeights.get(list.identityAt(shiftedIndex))).to.equal(heights[1]);

      const reopenedToggles = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>(toggleSelector)];
      reopenedToggles[1]!.click();
      await el.updateComplete;
      expect(list.source.count).to.equal(initialCount);
      expect(list.renderItem).to.equal(initialRenderItem);
      expect(list.measuredHeights.get(rootKey)).to.equal(heights[0]);
      expect(list.measuredHeights.get(list.identityAt(secondIndex))).to.equal(heights[1]);

      const sourceBeforeCopyable = list.source;
      el.copyable = true;
      await el.updateComplete;
      expect(list.source).to.equal(sourceBeforeCopyable);
      expect(list.renderItem).to.equal(initialRenderItem);
      expect(el.shadowRoot!.querySelectorAll('[part="copy-button"]').length).to.be.greaterThan(0);

      const rootToggle = el.shadowRoot!.querySelector<HTMLButtonElement>(toggleSelector)!;
      rootToggle.click();
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('lr-virtual-list') === null).to.equal(true);
      expect(el.shadowRoot!.querySelectorAll(rowSelector).length).to.equal(1);
    } finally {
      list.rowResizeObserver = observer;
    }
  });
}
