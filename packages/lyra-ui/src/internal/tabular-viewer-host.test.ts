import { expect } from '@open-wc/testing';
import type { ReactiveControllerHost } from 'lit';
import { LyraResourceLimitError } from './resource-loader.js';
import { TabularInputSnapshot, tabularInputLimits } from './tabular-viewer-target.js';
import {
  applyTabularCellRangeAnchor,
  clearTabularSearch,
  createDelimitedParseDiagnostic,
  createLargeTabularIndexedRows,
  createTabularViewerHooks,
  createTabularViewerTransport,
  jumpTabularCell,
  releaseTabularDocument,
  replayTabularSearchAfterLoad,
  runTabularViewerLoad,
  stepTabularSearch,
  stopTabularInternalEvent,
  supersededTabularInputs,
  TABULAR_INDEXED_ROW_THRESHOLD,
  tabularIndexKey,
  TabularJumpTracker,
  tabularMaxRowColumns,
} from './tabular-viewer-host.js';
import type { ViewerSourceController, ViewerSourceToken } from './viewer-source-controller.js';

describe('tabular-viewer-host helpers', () => {
  it('computes max columns, large indexed sources, stable row keys, and superseded input sets', () => {
    expect(tabularMaxRowColumns([])).to.equal(0);
    expect(tabularMaxRowColumns([['a'], ['a', 'b', 'c'], ['x', 'y']])).to.equal(3);

    expect(createLargeTabularIndexedRows([['h'], ['r1']], 1)).to.equal(undefined);
    const largeRows = Array.from({ length: TABULAR_INDEXED_ROW_THRESHOLD + 2 }, (_, i) => [i]);
    const indexed = createLargeTabularIndexedRows(largeRows, 1);
    expect(indexed).to.not.equal(undefined);
    expect(indexed!.count).to.equal(TABULAR_INDEXED_ROW_THRESHOLD + 1);
    expect(indexed!.itemAt(0)).to.equal(largeRows[1]);
    expect(indexed!.keyAt(42)).to.equal(42);
    expect(indexed!.indexOfKey(42)).to.equal(42);
    expect(indexed!.indexOfKey('42')).to.equal(-1);

    const noOffset = createLargeTabularIndexedRows(largeRows);
    expect(noOffset!.count).to.equal(TABULAR_INDEXED_ROW_THRESHOLD + 2);
    expect(noOffset!.itemAt(0)).to.equal(largeRows[0]);

    expect(tabularIndexKey({ any: true }, 7)).to.equal(7);

    let stopped = false;
    stopTabularInternalEvent({ stopPropagation: () => { stopped = true; } } as Event);
    expect(stopped).to.equal(true);

    expect(supersededTabularInputs({ kind: 'source' }, undefined, 'rows')).to.deep.equal(['src', 'rows']);
    expect(supersededTabularInputs(undefined, [['a']], 'rows')).to.deep.equal(['src']);
    expect(supersededTabularInputs(undefined, undefined, 'rows')).to.deep.equal([]);
  });

  it('tracks jump generations and creates frozen delimited diagnostics', () => {
    const tracker = new TabularJumpTracker();
    const first = tracker.begin();
    expect(tracker.isCurrent(first)).to.equal(true);
    const second = tracker.begin();
    expect(tracker.isCurrent(first)).to.equal(false);
    expect(tracker.isCurrent(second)).to.equal(true);
    tracker.cancel();
    expect(tracker.isCurrent(second)).to.equal(false);

    const diagnostic = createDelimitedParseDiagnostic(['warn']);
    expect(Object.isFrozen(diagnostic)).to.equal(true);
    expect(diagnostic).to.deep.equal({
      code: 'delimited-parse-diagnostic',
      severity: 'warning',
      fatal: false,
      source: 'papaparse',
      cause: ['warn'],
    });
  });

  it('builds hooks, transport error guards, and release/search/anchor dispatch', async () => {
    const controllers: unknown[] = [];
    const div = document.createElement('div');
    document.body.append(div);
    try {
      let currentSrc = 'https://example.test/a.csv';
      let lastSrc = currentSrc;
      let dataSource: unknown = undefined;
      let scrollMode: 'self' | 'page' = 'self';
      let ownInput: unknown = undefined;
      const searches: string[] = [];
      const errors: Array<{ failure: unknown; text: string }> = [];

      const host = Object.defineProperties(div, {
        addController: { value: (controller: unknown) => controllers.push(controller) },
        removeController: { value: () => {} },
        requestUpdate: { value: () => {} },
        updateComplete: { value: Promise.resolve(true) },
        src: { get: () => currentSrc },
        dataSource: { get: () => dataSource },
        scrollMode: { get: () => scrollMode },
        renderRoot: { get: () => div },
        search: { value: async (query: string) => { searches.push(query); return 1; } },
      }) as unknown as ReactiveControllerHost & HTMLElement & {
        src: string;
        dataSource: unknown;
        scrollMode: 'self' | 'page';
        renderRoot: HTMLElement;
        updateComplete: Promise<boolean>;
        search(query: string): Promise<number>;
      };

      const hooks = createTabularViewerHooks<{ row: number; col: number }>(host, {
        repaint: () => {},
        emitSearch: () => {},
        emitActivate: () => {},
        localize: (key) => `loc:${key}`,
        locale: () => 'en-US',
        schedule: () => {},
        load: async () => {},
        jump: async () => true,
        tracker: () => new TabularJumpTracker(),
        teardown: () => {},
        ownInput: () => ownInput,
        ownInputKey: 'rows',
      });
      expect(hooks.locale()).to.equal('en-US');
      expect(hooks.pageScroll()).to.equal(false);
      scrollMode = 'page';
      expect(hooks.pageScroll()).to.equal(true);
      expect(await hooks.research('alpha')).to.equal(1);
      expect(searches).to.deep.equal(['alpha']);
      dataSource = { id: 'src' };
      expect(await hooks.research('beta')).to.equal(0);
      expect(hooks.supersededInputs()).to.deep.equal(['src', 'rows']);
      dataSource = undefined;
      ownInput = [['a']];
      expect(hooks.supersededInputs()).to.deep.equal(['src']);

      const transport = createTabularViewerTransport(host, {
        lastLoadSrc: () => lastSrc,
        load: async () => {},
        localize: (key) => `loc:${key}`,
        onError: (failure, message) => { errors.push({ failure, text: message() }); },
      });
      expect(controllers.length).to.equal(1);
      // Trigger onError for matching src and stale src through a disallowed URL.
      await transport.begin('javascript:alert(1)');
      expect(errors.length).to.equal(1);
      expect(errors[0]!.text).to.equal('loc:documentPreviewUrlNotAllowed');
      lastSrc = 'https://example.test/other.csv';
      await transport.begin('javascript:alert(1)');
      expect(errors.length).to.equal(1);

      const jump = new TabularJumpTracker();
      const tableState = { activeRowKey: 5 as number | '' };
      let resetCalled = 0;
      let clearedCalled = 0;
      releaseTabularDocument({
        jump,
        transport,
        table: tableState,
        resetState: () => { resetCalled += 1; },
        onCleared: () => { clearedCalled += 1; },
      });
      expect(tableState.activeRowKey).to.equal('');
      expect(resetCalled).to.equal(1);
      expect(clearedCalled).to.equal(1);

      // Search step and clear dispatch.
      const calls: string[] = [];
      const provider = {
        revealAnchor: async () => { calls.push('provider:anchor'); return true; },
        step: async (delta: 1 | -1) => { calls.push(`provider:step:${delta}`); return true; },
        clearSearch: () => { calls.push('provider:clear'); },
      };
      const table = {
        step: async (delta: 1 | -1) => { calls.push(`table:step:${delta}`); return true; },
        clearSearch: () => { calls.push('table:clear'); },
      };
      expect(await stepTabularSearch({}, provider, table, 1)).to.equal(true);
      expect(await stepTabularSearch(undefined, provider, table, -1)).to.equal(true);
      const activeGen = jump.begin();
      clearTabularSearch({}, provider, table, jump);
      expect(jump.isCurrent(activeGen)).to.equal(true);
      clearTabularSearch(undefined, provider, table, jump);
      expect(jump.isCurrent(activeGen)).to.equal(false);
      expect(calls).to.deep.equal(['provider:step:1', 'table:step:-1', 'provider:clear', 'table:clear']);

      // Anchor dispatch: provider delegation, malformed anchors, disallowed sheet, valid sheet/range.
      expect(await applyTabularCellRangeAnchor({
        wanted: () => true,
        anchor: { kind: 'cell-range', range: 'A1' },
        dataSource: {},
        provider,
        onParsed: async () => false,
      })).to.equal(true);
      expect(await applyTabularCellRangeAnchor({
        wanted: () => true,
        anchor: null as unknown as { kind: 'cell-range'; range: string },
        dataSource: undefined,
        provider,
        onParsed: async () => true,
      })).to.equal(false);
      expect(await applyTabularCellRangeAnchor({
        wanted: () => true,
        anchor: { kind: 'page', page: 1 } as unknown as { kind: 'cell-range'; range: string },
        dataSource: undefined,
        provider,
        onParsed: async () => true,
      })).to.equal(false);
      expect(await applyTabularCellRangeAnchor({
        wanted: () => true,
        anchor: { kind: 'cell-range', range: 123 as unknown as string },
        dataSource: undefined,
        provider,
        onParsed: async () => true,
      })).to.equal(false);
      expect(await applyTabularCellRangeAnchor({
        wanted: () => true,
        anchor: { kind: 'cell-range', range: 'A1', sheet: 'S1' },
        dataSource: undefined,
        provider,
        allowSheet: false,
        onParsed: async () => true,
      })).to.equal(false);
      expect(await applyTabularCellRangeAnchor({
        wanted: () => true,
        anchor: { kind: 'cell-range', range: 'not-a-range' },
        dataSource: undefined,
        provider,
        onParsed: async () => true,
      })).to.equal(false);
      let seenSheet: string | undefined;
      expect(await applyTabularCellRangeAnchor({
        wanted: () => true,
        anchor: { kind: 'cell-range', range: 'B3', sheet: 'Data' },
        dataSource: undefined,
        provider,
        allowSheet: true,
        onParsed: async (parsed, sheet) => {
          seenSheet = sheet;
          return parsed.startRow === 2 && parsed.startCol === 1;
        },
      })).to.equal(true);
      expect(seenSheet).to.equal('Data');
    } finally {
      div.remove();
    }
  });

  it('coordinates owned-input loads, error messages, remote loads, search replay, and cell jumps', async () => {
    const limits = tabularInputLimits(10, 10, 1024);
    const input = new TabularInputSnapshot<string[]>({
      snapshot: (value) => {
        if (value[0] === 'limit') throw new LyraResourceLimitError();
        if (value[0] === 'bad') throw new TypeError('bad');
        return value;
      },
      invalid: () => [],
    });

    const events: string[] = [];
    const fakeTransport = {
      cancel: () => { events.push('cancel'); },
      begin: async (src: string) => { events.push(`begin:${src}`); },
      reload: async (src: string) => { events.push(`reload:${src}`); },
      isStale: () => false,
    } as unknown as ViewerSourceController;
    const fakeTable = {
      lastLoadSrc: '',
      activeRowKey: '' as number | '',
      search: { query: '', revision: 0 },
      replaySearch: () => { events.push('replay'); },
      showColumn: async () => { events.push('showColumn'); },
      revealCell: (cell: HTMLElement | undefined) => {
        events.push(`reveal:${cell?.getAttribute('aria-colindex') ?? 'none'}`);
        return Boolean(cell);
      },
      setActiveRow: (key: number | '') => { fakeTable.activeRowKey = key; events.push(`activeRow:${key}`); },
      scrollColumnIntoView: async (_root: ParentNode, selector: string, col: number) => {
        events.push(`scrollCol:${selector}:${col}`);
      },
      step: async () => false,
      clearSearch: () => {},
    };

    // 1. dataSource release branch.
    await runTabularViewerLoad({
      dataSource: {},
      src: 'a.csv',
      limitsOnly: false,
      limits,
      input,
      transport: fakeTransport,
      table: fakeTable,
      localize: (key) => key,
      onRelease: () => { events.push('release'); },
      onAdmitted: () => {},
      onInputError: () => {},
      onBeginSrc: () => {},
    });
    expect(events).to.deep.equal(['release']);

    // 2. Owned input success branch.
    events.length = 0;
    input.assign(['ok'], limits);
    await runTabularViewerLoad({
      dataSource: undefined,
      src: 'a.csv',
      limitsOnly: false,
      limits,
      input,
      transport: fakeTransport,
      table: fakeTable,
      localize: (key) => key,
      onRelease: () => {},
      onAdmitted: (admitted) => { events.push(`admitted:${admitted[0]}`); },
      onInputError: () => {},
      onBeginSrc: () => {},
    });
    expect(events).to.deep.equal(['cancel', 'admitted:ok', 'replay']);

    // 3. Owned input resource-limit error and generic error branches.
    events.length = 0;
    input.assign(['limit'], limits);
    await runTabularViewerLoad({
      dataSource: undefined,
      src: '',
      limitsOnly: false,
      limits,
      input,
      transport: fakeTransport,
      table: fakeTable,
      localize: (key) => key,
      onRelease: () => {},
      onAdmitted: () => {},
      onInputError: (_err, msg) => { events.push(`err:${msg()}`); },
      onBeginSrc: () => {},
    });
    input.assign(['bad'], limits);
    await runTabularViewerLoad({
      dataSource: undefined,
      src: '',
      limitsOnly: false,
      limits,
      input,
      transport: fakeTransport,
      table: fakeTable,
      localize: (key) => key,
      onRelease: () => {},
      onAdmitted: () => {},
      onInputError: (_err, msg) => { events.push(`err:${msg()}`); },
      onBeginSrc: () => {},
    });
    expect(events).to.deep.equal([
      'cancel',
      'err:documentPreviewResourceTooLarge',
      'cancel',
      'err:documentPreviewFailedToLoad',
    ]);

    // 4. Remote begin + reload branches.
    events.length = 0;
    input.assign(undefined, limits);
    await runTabularViewerLoad({
      dataSource: undefined,
      src: 'x.csv',
      limitsOnly: false,
      limits,
      input,
      transport: fakeTransport,
      table: fakeTable,
      localize: (key) => key,
      onRelease: () => {},
      onAdmitted: () => {},
      onInputError: () => {},
      onBeginSrc: (src) => { events.push(`start:${src}`); },
    });
    await runTabularViewerLoad({
      dataSource: undefined,
      src: 'x.csv',
      limitsOnly: true,
      limits,
      input,
      transport: fakeTransport,
      table: fakeTable,
      localize: (key) => key,
      onRelease: () => {},
      onAdmitted: () => {},
      onInputError: () => {},
      onBeginSrc: (src) => { events.push(`start:${src}`); },
    });
    expect(events).to.deep.equal(['start:x.csv', 'begin:x.csv', 'start:x.csv', 'reload:x.csv']);

    // 5. replayTabularSearchAfterLoad branches (empty query, awaitRender, stale after render, no awaitRender).
    let stale = false;
    const token = {} as ViewerSourceToken;
    const replayTransport = { isStale: () => stale } as unknown as ViewerSourceController;
    const replayed: string[] = [];
    const replayHost = {
      updateComplete: Promise.resolve(true),
      search: async (q: string) => { replayed.push(q); return 1; },
    };
    expect(await replayTabularSearchAfterLoad({
      jump: new TabularJumpTracker(),
      host: replayHost,
      table: fakeTable,
      transport: replayTransport,
      token,
    })).to.equal(true);
    fakeTable.search.query = 'needle';
    expect(await replayTabularSearchAfterLoad({
      jump: new TabularJumpTracker(),
      host: replayHost,
      table: fakeTable,
      transport: replayTransport,
      token,
      awaitRender: true,
    })).to.equal(true);
    expect(replayed).to.deep.equal(['needle']);
    // A search or clear that a listener makes while the render settles is newer than the replay.
    const superseded = replayTabularSearchAfterLoad({
      jump: new TabularJumpTracker(),
      host: replayHost,
      table: fakeTable,
      transport: replayTransport,
      token,
      awaitRender: true,
    });
    fakeTable.search.revision += 1;
    expect(await superseded).to.equal(true);
    expect(replayed).to.deep.equal(['needle']);
    stale = true;
    expect(await replayTabularSearchAfterLoad({
      jump: new TabularJumpTracker(),
      host: replayHost,
      table: fakeTable,
      transport: replayTransport,
      token,
      awaitRender: true,
    })).to.equal(false);
    expect(replayed).to.deep.equal(['needle']);

    // 6. jumpTabularCell branches: header row, body row, and stale cancellation mid-jump.
    const root = document.createElement('div');
    root.innerHTML = '<div part="sheet"><div part="header-row"><div aria-colindex="2">H2</div></div></div>';
    document.body.append(root);
    try {
      const jump = new TabularJumpTracker();
      const jumpHost = Object.assign(root, {
        renderRoot: root,
        updateComplete: Promise.resolve(true),
      });
      events.length = 0;
      const headerOk = await jumpTabularCell({
        host: jumpHost,
        table: fakeTable,
        jump,
        isStateCurrent: () => true,
        bodyIndex: -1,
        col: 1,
        columnScope: 's',
        scrollerSelector: '[part="sheet"]',
        headerRowSelector: '[part="header-row"]',
        scrollColumn: () => fakeTable.scrollColumnIntoView(root, 'lr-virtual-list', 1),
        beforeUpdate: () => { events.push('beforeUpdate'); },
      });
      expect(headerOk).to.equal(true);
      expect(events).to.deep.equal(['beforeUpdate', 'showColumn', 'reveal:2']);

      events.length = 0;
      const bodyOk = await jumpTabularCell({
        host: jumpHost,
        table: fakeTable,
        jump,
        isStateCurrent: () => true,
        bodyIndex: 4,
        col: 2,
        columnScope: 's',
        scrollerSelector: '[part="sheet"]',
        headerRowSelector: '[part="header-row"]',
        scrollColumn: () => fakeTable.scrollColumnIntoView(root, 'lr-virtual-list', 2),
        beforeActiveRow: () => { events.push('beforeActiveRow'); },
      });
      expect(bodyOk).to.equal(true);
      expect(events).to.deep.equal(['showColumn', 'beforeActiveRow', 'activeRow:4', 'scrollCol:lr-virtual-list:2']);

      // Superseding before first updateComplete returns false without mutating active row.
      const superseded = await jumpTabularCell({
        host: jumpHost,
        table: fakeTable,
        jump,
        isStateCurrent: () => false,
        bodyIndex: 9,
        col: 0,
        columnScope: 's',
        scrollerSelector: '[part="sheet"]',
        headerRowSelector: '[part="header-row"]',
        scrollColumn: () => fakeTable.scrollColumnIntoView(root, 'lr-virtual-list', 0),
      });
      expect(superseded).to.equal(false);

      // Superseding during showColumn and during second updateComplete.
      let phase = 0;
      const staleAfterShow = await jumpTabularCell({
        host: jumpHost,
        table: {
          ...fakeTable,
          showColumn: async () => { phase = 1; },
        },
        jump,
        isStateCurrent: () => phase === 0,
        bodyIndex: 2,
        col: 0,
        columnScope: 's',
        scrollerSelector: '[part="sheet"]',
        headerRowSelector: '[part="header-row"]',
        scrollColumn: () => fakeTable.scrollColumnIntoView(root, 'lr-virtual-list', 0),
      });
      expect(staleAfterShow).to.equal(false);

      let activeSet = false;
      const staleAfterActive = await jumpTabularCell({
        host: jumpHost,
        table: {
          ...fakeTable,
          setActiveRow: () => { activeSet = true; },
        },
        jump,
        isStateCurrent: () => !activeSet,
        bodyIndex: 2,
        col: 0,
        columnScope: 's',
        scrollerSelector: '[part="sheet"]',
        headerRowSelector: '[part="header-row"]',
        scrollColumn: () => fakeTable.scrollColumnIntoView(root, 'lr-virtual-list', 0),
      });
      expect(staleAfterActive).to.equal(false);
    } finally {
      root.remove();
    }
  });
});
