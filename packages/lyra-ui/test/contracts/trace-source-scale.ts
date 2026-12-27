import { expect, fixture, waitUntil } from '@open-wc/testing';
import type { LyraElement } from '../../src/internal/lyra-element.js';
import type {
  LyraHierarchyQuery,
  LyraHierarchyRow,
  LyraHierarchySource,
  LyraTraceSourceSummary,
} from '../../src/data-sources.js';
import type { LyraSpan } from '../../src/components/agent-tools/trace-tree/span.js';
import type { LyraVirtualList } from '../../src/components/layout/virtual-list/virtual-list.class.js';
import { captureReentrantUpdateWarning } from '../expected-lit-update.js';
import { recordScaleMeasurement } from '../scale-budgets.js';
import { focusByKeyboard } from '../wtr-focus.js';

export type TraceScaleSource = LyraHierarchySource<LyraSpan, LyraHierarchyQuery, LyraTraceSourceSummary>;

export type TraceSourceScaleHost = LyraElement & {
  spans: readonly LyraSpan[];
  treeSource: TraceScaleSource | null | undefined;
  revealSourceKey(key: string): Promise<boolean>;
};

export interface TraceScaleCounters {
  reads: number;
  keys: number;
  rangeReads: number;
  largest: number;
  active: number;
  peak: number;
  projects: number;
}

export const TRACE_SCALE_COUNT = 1_000_000;

export function createTraceScaleRow(index: number): LyraHierarchyRow<LyraSpan> {
  const key = `span${index}`;
  return {
    key,
    value: { id: key, name: key, kind: 'tool', status: 'success', startMs: 110, endMs: 120 },
    parentKey: null,
    level: 1,
    position: index + 1,
    setSize: TRACE_SCALE_COUNT,
    childCount: 0,
    expanded: false,
    selected: false,
  };
}

export function createTraceScaleProvider(ranged = false): {
  source: TraceScaleSource;
  counters: TraceScaleCounters;
} {
  const counters: TraceScaleCounters = {
    reads: 0,
    keys: 0,
    rangeReads: 0,
    largest: 0,
    active: 0,
    peak: 0,
    projects: 0,
  };
  const source: TraceScaleSource = {
    revision: 1,
    async project(request) {
      counters.projects++;
      return {
        state: String(counters.projects),
        total: TRACE_SCALE_COUNT,
        summary: { startMs: 100, endMs: 200 },
        rows: ranged
          ? {
              count: TRACE_SCALE_COUNT,
              async indexOfKey(key: string) {
                return /^span\d+$/.test(key) ? Number(key.slice(4)) : null;
              },
              async read(range) {
                counters.rangeReads++;
                counters.active++;
                counters.peak = Math.max(counters.peak, counters.active);
                counters.largest = Math.max(counters.largest, range.limit);
                await new Promise(resolve => setTimeout(resolve, 1));
                counters.active--;
                return Array.from({ length: range.limit }, (_, offset) => createTraceScaleRow(range.offset + offset));
              },
            }
          : {
              count: TRACE_SCALE_COUNT,
              keyAt(index: number) {
                counters.keys++;
                return `span${index}`;
              },
              indexOfKey: (key: string | number) => (/^span\d+$/.test(String(key)) ? Number(String(key).slice(4)) : -1),
              itemAt(index: number) {
                counters.reads++;
                return createTraceScaleRow(index);
              },
            },
        ...(request.action.type === 'reveal' && /^span\d+$/.test(request.action.key)
          ? { focusIndex: Number(request.action.key.slice(4)) }
          : {}),
      };
    },
  };
  return { source, counters };
}

/** Waits until the list neither scrolls nor changes its rows any more, then returns the distance of the row's end
 * below the visible area (0 or less when it is visible) and the number of mounted rows. */
export async function settledTraceSourceRow(el: TraceSourceScaleHost, key: string): Promise<{ below: number; mounted: number }> {
  const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  const rows = () => el.shadowRoot!.querySelectorAll('[data-source-key]').length;
  let last = '';
  let same = 0;
  await waitUntil(async () => {
    await new Promise(requestAnimationFrame);
    const scroller = list.scrollContainer!;
    const now = `${scroller.scrollTop}/${scroller.scrollHeight}/${rows()}`;
    same = now === last ? same + 1 : 0;
    last = now;
    return same >= 10;
  }, 'the source list settles', { timeout: 5000 });
  const row = el.shadowRoot!.querySelector(`[data-source-key="${key}"]`);
  const below = row ? row.getBoundingClientRect().bottom - list.scrollContainer!.getBoundingClientRect().bottom : Infinity;
  return { below, mounted: rows() };
}

export async function waitForTraceSourceRow(el: HTMLElement, key = 'span0'): Promise<void> {
  await waitUntil(
    () => Boolean(el.shadowRoot!.querySelector(`[data-source-key="${key}"]`)),
    'provider row mounts',
    { timeout: 20000 },
  );
}

export interface TraceSourceScaleContractOptions<T extends TraceSourceScaleHost> {
  readonly tagName: 'lr-span-waterfall' | 'lr-trace-tree';
  readonly mutateDisplayWithoutReload: (el: T) => void;
  readonly assertFreshSummaryBar: (el: T) => void;
}

export function describeTraceSourceScaleContracts<T extends TraceSourceScaleHost>(
  options: TraceSourceScaleContractOptions<T>,
): void {
  const { tagName, mutateDisplayWithoutReload, assertFreshSummaryBar } = options;

  async function mountHost(config?: {
    treeSource?: TraceScaleSource | null;
    spans?: readonly LyraSpan[];
    activeSpanId?: string;
    strings?: Record<string, string>;
    height?: string;
  }): Promise<T> {
    const host = document.createElement(tagName) as unknown as T;
    if (config?.activeSpanId !== undefined) host.setAttribute('active-span-id', config.activeSpanId);
    if (config?.height !== undefined) host.style.height = config.height;
    if (config?.spans !== undefined) host.spans = config.spans;
    if (config?.strings !== undefined) host.strings = config.strings;
    if (config && 'treeSource' in config) host.treeSource = config.treeSource;
    return fixture<T>(host);
  }

  it('gives an invalid present source precedence over nonempty legacy spans', async () => {
    const el = await mountHost({ spans: [createTraceScaleRow(0).value], treeSource: null });
    await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part~="source-error"]')));
    expect(el.shadowRoot!.querySelector('[data-id]') === null).to.equal(true);
    el.treeSource = undefined;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-id="span0"]') !== null).to.equal(true);
  });

  it('uses provider metadata and normalizes display fields without reading legacy topology or accessors', async () => {
    let parentReads = 0;
    const value = { ...createTraceScaleRow(0).value, kind: 'foreign', status: 'foreign' };
    Object.defineProperty(value, 'parentId', {
      get() {
        parentReads++;
        throw new Error('unused');
      },
    });
    const source: TraceScaleSource = {
      revision: 1,
      async project() {
        return {
          state: 'one',
          total: 1,
          summary: { startMs: 100, endMs: 200 },
          rows: {
            count: 1,
            keyAt: () => 'span0',
            indexOfKey: () => 0,
            itemAt: () => ({
              ...createTraceScaleRow(0),
              value: value as LyraSpan,
              parentKey: 'external',
              level: 1000000,
              position: 5,
              setSize: 7,
              childCount: 0,
            }),
          },
        };
      },
    };
    const el = await mountHost({ treeSource: source });
    await waitForTraceSourceRow(el);
    const item = el.shadowRoot!.querySelector('[data-source-key]')!;
    expect(item.getAttribute('aria-level')).to.equal('1000000');
    expect(item.getAttribute('aria-posinset')).to.equal('5');
    expect(item.getAttribute('aria-setsize')).to.equal('7');
    expect(item.textContent).to.contain('Unknown');
    expect(parentReads).to.equal(0);
  });

  for (const summary of [
    undefined,
    { startMs: -1, endMs: 2 },
    { startMs: 2, endMs: 1 },
    { startMs: 0, endMs: Infinity },
  ]) {
    it(`rejects malformed global extent ${JSON.stringify(summary)}`, async () => {
      const source = createTraceScaleProvider().source;
      const project = source.project;
      source.project = async request => ({
        ...(await project(request)),
        summary: summary as LyraTraceSourceSummary,
      });
      const el = await mountHost({ treeSource: source, strings: { treeSourceError: 'Extent unavailable' } });
      await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part~="source-error"]')));
      expect(el.shadowRoot!.textContent).to.contain('Extent unavailable');
      expect(el.shadowRoot!.querySelectorAll('[data-source-key]').length).to.equal(0);
    });
  }

  it('rejects accessor and oversized rendered values without invoking authored getters', async () => {
    let getters = 0;
    const source = createTraceScaleProvider().source;
    const value = { ...createTraceScaleRow(0).value };
    Object.defineProperty(value, 'name', {
      get() {
        getters++;
        return 'unsafe';
      },
    });
    source.project = async () => ({
      state: 'one',
      total: 1,
      summary: { startMs: 0, endMs: 200 },
      rows: { count: 1, keyAt: () => 'span0', indexOfKey: () => 0, itemAt: () => ({ ...createTraceScaleRow(0), value }) },
    });
    const el = await mountHost({ treeSource: source });
    await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part~="source-error"]')));
    expect(getters).to.equal(0);
    source.project = async () => ({
      state: 'two',
      total: 1,
      summary: { startMs: 0, endMs: 200 },
      rows: {
        count: 1,
        keyAt: () => 'span0',
        indexOfKey: () => 0,
        itemAt: () => ({ ...createTraceScaleRow(0), value: { ...createTraceScaleRow(0).value, name: 'x'.repeat(65_537) } }),
      },
    });
    el.requestUpdate();
    await el.updateComplete;
    await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part~="source-error"]')));
    expect(el.shadowRoot!.textContent!.length).to.be.lessThan(1000);
  });

  it('reveals controlled active IDs once and leaves later user navigation in place', async () => {
    const { source, counters } = createTraceScaleProvider();
    const el = await mountHost({ activeSpanId: 'span500000', treeSource: source });
    await waitForTraceSourceRow(el, 'span500000');
    expect(counters.projects).to.equal(2);
    expect(await el.revealSourceKey('span999999')).to.equal(true);
    mutateDisplayWithoutReload(el);
    await el.updateComplete;
    expect(counters.projects).to.equal(3);
    expect(el.shadowRoot!.querySelector('[data-source-key="span999999"][tabindex="0"]') !== null).to.equal(true);
    expect(await el.revealSourceKey('missing')).to.equal(false);
  });

  it('does not call a project method returned by a getter that replaced its provider', async () => {
    const original = createTraceScaleProvider().source;
    const replacement = createTraceScaleProvider();
    let el!: T;
    let obsoleteCalls = 0;
    Object.defineProperty(original, 'project', {
      get() {
        el.treeSource = replacement.source;
        return async () => {
          obsoleteCalls++;
          throw new Error('obsolete');
        };
      },
    });
    el = await mountHost();
    el.treeSource = original;
    await waitForTraceSourceRow(el);
    expect(obsoleteCalls).to.equal(0);
    expect(el.treeSource === replacement.source).to.equal(true);
  });

  it('replays source authority after disconnect and adoption', async () => {
    const { source, counters } = createTraceScaleProvider();
    const el = await mountHost({ treeSource: source });
    await waitForTraceSourceRow(el);
    const parent = el.parentNode!;
    el.remove();
    parent.appendChild(el);
    await waitForTraceSourceRow(el);
    await waitUntil(() => counters.projects === 2);
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const owner = frame.contentDocument!;
      owner.body.append(owner.adoptNode(el));
      await waitUntil(() => counters.projects >= 3);
      await waitForTraceSourceRow(el);
      expect(el.ownerDocument === owner).to.equal(true);
    } finally {
      parent.appendChild(document.adoptNode(el));
      frame.remove();
    }
  });

  it('bounds ignored-abort projections and never accepts a stale summary', async () => {
    let resolve!: (value: Awaited<ReturnType<TraceScaleSource['project']>>) => void;
    let calls = 0;
    const slow: TraceScaleSource = {
      revision: 1,
      project() {
        calls++;
        return new Promise(done => {
          resolve = done;
        });
      },
    };
    const el = await mountHost({ treeSource: slow });
    await waitUntil(() => calls === 1);
    const replacement = createTraceScaleProvider();
    for (let i = 0; i < 100; i++) el.treeSource = replacement.source;
    await el.updateComplete;
    expect(replacement.counters.projects).to.equal(0);
    resolve({
      state: 'obsolete',
      total: 1,
      summary: { startMs: 0, endMs: 1000 },
      rows: { count: 1, keyAt: () => 'span0', indexOfKey: () => 0, itemAt: () => createTraceScaleRow(0) },
    });
    await waitForTraceSourceRow(el);
    expect(replacement.counters.projects).to.equal(1);
    assertFreshSummaryBar(el);
  });

  it('guards indexed row method getters before invoking the returned obsolete function', async () => {
    const replacement = createTraceScaleProvider();
    let el!: T;
    let obsolete = 0;
    const rows = { count: 1, keyAt: () => 'span0', indexOfKey: () => 0, itemAt: () => createTraceScaleRow(0) };
    let reads = 0;
    Object.defineProperty(rows, 'itemAt', {
      get() {
        reads++;
        if (reads > 1) el.treeSource = replacement.source;
        return () => {
          obsolete++;
          return createTraceScaleRow(0);
        };
      },
    });
    const source: TraceScaleSource = {
      revision: 1,
      async project() {
        return { state: 'one', total: 1, rows, summary: { startMs: 0, endMs: 200 } };
      },
    };
    el = await mountHost();
    const warnings = await captureReentrantUpdateWarning('lr-virtual-list', async () => {
      el.treeSource = source;
      await waitUntil(() => el.treeSource === replacement.source);
      await waitForTraceSourceRow(el);
    });
    expect(warnings).to.equal(1);
    expect(obsolete).to.equal(0);
  });

  it('retains only four ranged pages plus the focused row for a large allocated viewport', async function () {
    this.timeout(30000);
    const { source, counters } = createTraceScaleProvider(true);
    const el = await mountHost({ treeSource: source, height: '20000px' });
    await waitForTraceSourceRow(el);
    expect(await el.revealSourceKey('span99')).to.equal(true);
    el.shadowRoot!.querySelector<HTMLElement>('[role="tree"]')!.style.blockSize = '20000px';
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as LyraVirtualList;
    list.scrollToIndex(199, { align: 'start', behavior: 'auto' });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await list.updateComplete;
    await waitUntil(() => counters.active === 0, 'ranged reads settled', { timeout: 20000 });
    const mounted = el.shadowRoot!.querySelectorAll('[data-source-key]').length;
    expect(mounted).to.equal(301);
    const control = (
      el as unknown as {
        sourceControl: { window: { pages: Map<number, { slots?: unknown[] }> }; focused?: unknown };
      }
    ).sourceControl;
    const retained =
      [...control.window.pages.values()].reduce((sum, page) => sum + (page.slots?.length ?? 0), 0) +
      (control.focused ? 1 : 0);
    expect(control.window.pages.size).to.be.at.most(4);
    expect(retained).to.be.at.most(401);
    recordScaleMeasurement(tagName, 'large ranged viewport and focused row', {
      mountedRows: mounted,
      retainedRows: retained,
      peakPhysicalReads: counters.peak,
    });
  });

  it('stops summary descriptor reads immediately after a reentrant provider replacement', async () => {
    const replacement = createTraceScaleProvider();
    let el!: T;
    let obsoleteReads = 0;
    const summary = new Proxy(
      { startMs: 0, endMs: 200 },
      {
        getOwnPropertyDescriptor(target, key) {
          if (key === 'startMs') el.treeSource = replacement.source;
          else obsoleteReads++;
          return Object.getOwnPropertyDescriptor(target, key);
        },
      },
    );
    const source: TraceScaleSource = {
      revision: 1,
      async project() {
        return {
          state: 'old',
          total: 1,
          summary,
          rows: { count: 1, keyAt: () => 'span0', indexOfKey: () => 0, itemAt: () => createTraceScaleRow(0) },
        };
      },
    };
    el = await mountHost();
    el.treeSource = source;
    await waitUntil(() => replacement.counters.projects === 1);
    await waitForTraceSourceRow(el);
    expect(obsoleteReads).to.equal(0);
  });

  it('revokes obsolete status localization effects while preserving current source announcements', async () => {
    const el = await mountHost({
      treeSource: createTraceScaleProvider().source,
      strings: { treeSourceError: 'Current trace failure marker' },
    });
    await waitForTraceSourceRow(el);
    const seam = el as unknown as {
      localize(key: string, ...args: unknown[]): string;
      sourceControl: { error: boolean };
    };
    const original = seam.localize;
    let labels = 0;
    let replaced = false;
    seam.localize = (key, ...args) => {
      if (key === 'treeSourceError' && seam.sourceControl.error && !replaced && ++labels === 2) {
        replaced = true;
        el.treeSource = createTraceScaleProvider().source;
        return 'Obsolete trace failure marker';
      }
      return original.call(el, key, ...args);
    };
    const messages = () => Array.from(document.querySelectorAll('[aria-live]')).map(region => region.textContent).join(' ');
    try {
      const warnings = await captureReentrantUpdateWarning(tagName, async () => {
        el.treeSource = {
          revision: 1,
          async project() {
            throw new Error('obsolete');
          },
        };
        await waitUntil(() => replaced);
        await new Promise(resolve => setTimeout(resolve, 40));
        expect(messages()).not.to.include('Obsolete trace failure marker');
        await waitForTraceSourceRow(el);
      });
      expect(warnings).to.equal(1);
      el.treeSource = {
        revision: 2,
        async project() {
          throw new Error('current');
        },
      };
      await waitUntil(() => messages().includes('Current trace failure marker'), 'current failure announces', {
        timeout: 2000,
      });
    } finally {
      seam.localize = original;
    }
  });

  it('stops old display descriptors when the ID descriptor requests a newer reveal on the same source', async () => {
    const el = await mountHost();
    let fired = false;
    let laterReads = 0;
    let release!: () => void;
    const pending = new Promise<void>(resolve => {
      release = resolve;
    });
    const value = new Proxy(createTraceScaleRow(0).value, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'id' && !fired) {
          fired = true;
          void el.revealSourceKey('span9');
        } else if (fired && key === 'name') {
          laterReads++;
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const source: TraceScaleSource = {
      revision: 1,
      async project(request) {
        const revealing = request.action.type === 'reveal';
        if (revealing) await pending;
        return {
          state: revealing ? 'new' : 'old',
          total: 1,
          summary: { startMs: 100, endMs: 200 },
          rows: {
            count: 1,
            keyAt: () => (revealing ? 'span9' : 'span0'),
            indexOfKey: () => 0,
            itemAt: () => (revealing ? createTraceScaleRow(9) : { ...createTraceScaleRow(0), value }),
          },
          ...(revealing ? { focusIndex: 0 } : {}),
        };
      },
    };
    const warnings = await captureReentrantUpdateWarning('lr-virtual-list', async () => {
      el.treeSource = source;
      try {
        await waitUntil(() => fired);
        expect(laterReads).to.equal(0);
      } finally {
        release();
        await waitForTraceSourceRow(el, 'span9');
      }
    });
    expect(warnings).to.equal(1);
  });

  it('stops old display descriptors when an ID descriptor changes the source revision', async () => {
    const el = await mountHost();
    let fired = false;
    let laterReads = 0;
    const value = new Proxy(createTraceScaleRow(0).value, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'id' && !fired) {
          fired = true;
          (source as { revision: number }).revision = 2;
        } else if (fired && key === 'name') {
          laterReads++;
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const source: TraceScaleSource = {
      revision: 1,
      async project() {
        return {
          state: 'old',
          total: 1,
          summary: { startMs: 100, endMs: 200 },
          rows: {
            count: 1,
            keyAt: () => 'span0',
            indexOfKey: () => 0,
            itemAt: () => (fired ? createTraceScaleRow(0) : { ...createTraceScaleRow(0), value }),
          },
        };
      },
    };
    el.treeSource = source;
    await waitUntil(() => fired);
    expect(laterReads).to.equal(0);
  });

  it('restores the focused key through an asynchronous ranged lookup after provider order changes', async () => {
    let reversed = false;
    const lookedUp: string[] = [];
    const source: TraceScaleSource = {
      revision: 1,
      async project() {
        const order = reversed ? [1, 0] : [0, 1];
        return {
          state: reversed ? 'reordered' : 'initial',
          total: 2,
          summary: { startMs: 100, endMs: 200 },
          rows: {
            count: 2,
            async read(request) {
              return order
                .slice(request.offset, request.offset + request.limit)
                .map(index => ({ ...createTraceScaleRow(index), setSize: 2 }));
            },
            async indexOfKey(key: string) {
              lookedUp.push(key);
              await Promise.resolve();
              return order.findIndex(index => `span${index}` === key);
            },
          },
        };
      },
    };
    const el = await mountHost({ treeSource: source });
    await waitForTraceSourceRow(el);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[data-source-key="span0"]')!);
    reversed = true;
    el.requestUpdate();
    await waitUntil(() => lookedUp.length === 1, 'refresh resolves the focused provider key');
    await waitUntil(
      () => el.shadowRoot!.activeElement?.getAttribute('data-source-key') === 'span0',
      'focus follows the key after reordering',
    );
    expect(lookedUp).to.deep.equal(['span0']);
    expect([...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-source-key]')].map(item => item.dataset['sourceKey'])).to.deep.equal([
      'span1',
      'span0',
    ]);
    expect(el.shadowRoot!.querySelector('[data-source-key="span0"]')!.getAttribute('tabindex')).to.equal('0');
  });

  for (const ranged of [false, true]) {
    it(`preserves provider and ${ranged ? 'ranged' : 'indexed'} view method receivers`, async () => {
      const calls: string[] = [];
      type View = Awaited<ReturnType<TraceScaleSource['project']>>['rows'];
      const rows: View = ranged
        ? {
            count: TRACE_SCALE_COUNT,
            async read(request) {
              calls.push(this === rows ? 'read' : 'wrong-read');
              return Array.from({ length: request.limit }, (_, index) => createTraceScaleRow(request.offset + index));
            },
            async indexOfKey() {
              calls.push(this === rows ? 'indexOfKey' : 'wrong-indexOfKey');
              return 0;
            },
          }
        : {
            count: TRACE_SCALE_COUNT,
            itemAt(index) {
              calls.push(this === rows ? 'itemAt' : 'wrong-itemAt');
              return createTraceScaleRow(index);
            },
            keyAt(index) {
              calls.push(this === rows ? 'keyAt' : 'wrong-keyAt');
              return createTraceScaleRow(index).key;
            },
            indexOfKey() {
              calls.push(this === rows ? 'indexOfKey' : 'wrong-indexOfKey');
              return 0;
            },
          };
      const source: TraceScaleSource = {
        revision: 1,
        async project(request) {
          calls.push(this === source ? 'project' : 'wrong-project');
          return {
            state: 'receiver',
            total: TRACE_SCALE_COUNT,
            summary: { startMs: 100, endMs: 200 },
            rows,
            ...(request.action.type === 'reveal' ? { focusIndex: 0 } : {}),
          };
        },
      };
      const el = await mountHost({ treeSource: source });
      await waitForTraceSourceRow(el);
      expect(await el.revealSourceKey('span0')).to.equal(true);
      await waitForTraceSourceRow(el);
      const seam = el as unknown as { sourceControl: { projection: { rows: View } } };
      const accepted = seam.sourceControl.projection.rows;
      if ('itemAt' in accepted) {
        expect(accepted.keyAt(0)).to.equal('span0');
        expect(accepted.indexOfKey('span0')).to.equal(0);
      } else {
        expect(await accepted.indexOfKey('span0', { revision: 1, locale: 'en', signal: new AbortController().signal })).to.equal(0);
      }
      expect(calls.filter(call => call.startsWith('wrong-'))).to.deep.equal([]);
      expect(calls).to.include('project');
      expect(calls).to.include('indexOfKey');
      expect(calls).to.include(ranged ? 'read' : 'itemAt');
      if (!ranged) expect(calls).to.include('keyAt');
    });
  }
}
