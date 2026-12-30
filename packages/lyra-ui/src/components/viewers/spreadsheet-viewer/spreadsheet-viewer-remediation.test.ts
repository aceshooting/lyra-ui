import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { strToU8, zipSync } from 'fflate';
import '../../lr-spreadsheet-viewer.js';
import type { LyraSpreadsheetViewer } from '../../lr-spreadsheet-viewer.js';
import { LyraSpreadsheetViewer as LyraSpreadsheetViewerClass } from './spreadsheet-viewer.class.js';
import { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import { createScopedRegistry, supportsScopedRegistries } from '../../../utilities/scoped-registry.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';

type Library = {
  read: (data?: unknown, opts?: Record<string, unknown>) => unknown;
  utils: { sheet_to_json: (sheet: Record<string, unknown>) => unknown[][] };
};

function useLibrary(el: LyraSpreadsheetViewer, library: Library): void {
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve(library);
}

function fetchLegacyXls(): () => void {
  const original = window.fetch;
  window.fetch = (() => Promise.resolve({
    ok: true, status: 200, statusText: 'OK',
    arrayBuffer: () => Promise.resolve(new Uint8Array([0x09, 0x08, 0x10, 0x00]).buffer),
  } as Response)) as typeof window.fetch;
  return () => { window.fetch = original; };
}

function cellTexts(el: LyraSpreadsheetViewer): string[] {
  const header = [...el.shadowRoot!.querySelectorAll('[part="header-row"] [role="columnheader"]')];
  const list = el.shadowRoot!.querySelector('[part="rows"]');
  const body = [...(list?.shadowRoot?.querySelectorAll('[role="cell"]') ?? [])];
  return [...header, ...body].map((node) => node.textContent!.trim());
}

describe('lr-spreadsheet-viewer remediation', () => {
  it('exits cleanly if superseded while lazy child definitions load on SheetJS and native XLSX paths', async () => {
    const xlsxBuf = zipSync({
      '[Content_Types].xml': strToU8('<Types/>'),
      'xl/workbook.xml': strToU8('<workbook/>'),
    }).slice().buffer;
    const origFetch = window.fetch;
    let markVirtualListEntered!: () => void;
    const virtualListEntered = new Promise<void>((resolve) => { markVirtualListEntered = resolve; });
    let releaseVirtualList!: () => void;
    let virtualListImportDone: Promise<unknown> | undefined;

    let markTabGroupEntered!: () => void;
    const tabGroupEntered = new Promise<void>((resolve) => { markTabGroupEntered = resolve; });
    let releaseTabGroup!: () => void;
    let tabGroupImportDone: Promise<unknown> | undefined;

    defineLazyChildren('spreadsheet-viewer', {
      'virtual-list': () => {
        markVirtualListEntered();
        return new Promise((resolve) => {
          releaseVirtualList = () => {
            virtualListImportDone = import('../../lr-virtual-list.js');
            resolve(virtualListImportDone);
          };
        });
      },
      'tab-group': () => {
        markTabGroupEntered();
        return new Promise((resolve) => {
          releaseTabGroup = () => {
            tabGroupImportDone = import('../../lr-tab-group.js');
            resolve(tabGroupImportDone);
          };
        });
      },
      tab: () => import('../../lr-tab.js'),
      'tab-panel': () => import('../../lr-tab-panel.js'),
    });

    window.fetch = (() => Promise.resolve(new Response(xlsxBuf))) as typeof window.fetch;
    try {
      // 1. SheetJS load held while lr-virtual-list definition loads: observe entry, clear src, release, and await completion.
      const elLib = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer></lr-spreadsheet-viewer>`);
      let libLoads = 0;
      elLib.addEventListener('lr-load', () => { libLoads += 1; });
      useLibrary(elLib, {
        read: (_data, opts) => (opts?.['bookFiles']
          ? { SheetNames: ['One'], Directory: { workbooks: [] }, files: {} }
          : { SheetNames: ['One'], Sheets: { One: { '!ref': 'A1:A1' } } }),
        utils: { sheet_to_json: () => [['Cell']] },
      });
      elLib.src = 'https://example.test/lazy-lib.xlsx';
      await virtualListEntered;
      elLib.src = '';
      releaseVirtualList();
      await virtualListImportDone;
      await customElements.whenDefined('lr-virtual-list');
      await elLib.updateComplete;
      await Promise.resolve();
      await elLib.updateComplete;
      expect(libLoads).to.equal(0);
      expect(elLib.shadowRoot!.querySelector('[part="sheet"]') === null).to.equal(true);

      // 2. Native XLSX 2-sheet load held while lr-tab-group definition loads: observe entry, clear src, release, and await completion.
      const elNative = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer></lr-spreadsheet-viewer>`);
      let nativeLoads = 0;
      elNative.addEventListener('lr-load', () => { nativeLoads += 1; });
      (elNative as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve(null);
      (elNative as unknown as {
        loadNativeReader: () => Promise<{ read: () => Promise<Array<{ name: string; rows: unknown[][]; startRow: number; startCol: number }>> }>;
      }).loadNativeReader = () => Promise.resolve({
        read: async () => [
          { name: 'Native1', rows: [['A']], startRow: 0, startCol: 0 },
          { name: 'Native2', rows: [['B']], startRow: 0, startCol: 0 },
        ],
      });
      elNative.src = 'https://example.test/lazy-native.xlsx';
      await tabGroupEntered;
      elNative.src = '';
      releaseTabGroup();
      await tabGroupImportDone;
      await customElements.whenDefined('lr-tab-group');
      await elNative.updateComplete;
      await Promise.resolve();
      await elNative.updateComplete;
      expect(nativeLoads).to.equal(0);
      expect(elNative.shadowRoot!.querySelector('[part="sheet"]') === null).to.equal(true);
      expect(elNative.shadowRoot!.querySelector('[part="tabs"]') === null).to.equal(true);
    } finally {
      window.fetch = origFetch;
      defineLazyChildren('spreadsheet-viewer', {
        'virtual-list': () => import('../../lr-virtual-list.js'),
        'tab-group': () => import('../../lr-tab-group.js'),
        tab: () => import('../../lr-tab.js'),
        'tab-panel': () => import('../../lr-tab-panel.js'),
      });
    }
  });

  it('renders an invalid date as its workbook text or blank instead of failing render and search', async () => {
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer></lr-spreadsheet-viewer>`);
    useLibrary(el, {
      read: () => ({ SheetNames: ['Dates'], Sheets: { Dates: { '!ref': 'A1:B2', A1: { t: 'd', v: new Date(NaN), w: '#NUM!' }, B2: null } } }),
      utils: { sheet_to_json: (sheet) => [['Head', (sheet['A1'] as { v: unknown }).v], [new Date(NaN), 'kept']] },
    });
    const errors: unknown[] = [];
    el.addEventListener('lr-render-error', (event) => errors.push(event));
    const restore = fetchLegacyXls();
    try {
      el.src = 'https://example.test/dates.xls';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="sheet"]') !== null, 'sheet never rendered');
      await waitUntil(() => cellTexts(el).includes('kept'), 'body never rendered');
      expect(errors.length).to.equal(0);
      expect(cellTexts(el)).to.deep.equal(['Head', '#NUM!', '', 'kept']);
      expect(await el.search('kept')).to.equal(1);
    } finally {
      restore();
    }
  });

  it('never reads a missing sheet through the workbook map prototype', async () => {
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer></lr-spreadsheet-viewer>`);
    const seen: unknown[] = [];
    useLibrary(el, {
      read: () => ({ SheetNames: ['toString', 'hasOwnProperty'], Sheets: {} }),
      utils: { sheet_to_json: (sheet) => { seen.push(sheet); return [['Only']]; } },
    });
    const restore = fetchLegacyXls();
    try {
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/proto.xls';
      await loaded;
      expect(seen.map((sheet) => typeof sheet)).to.deep.equal(['object', 'object']);
      expect(seen.every((sheet) => Object.keys(sheet as object).length === 0)).to.equal(true);
    } finally {
      restore();
    }
  });

  it('supersedes an in-flight anchor jump with a later search jump', async () => {
    const rows = (label: string) => [['Name'], ...Array.from({ length: 60 }, (_, index) => [`${label} ${index}`])];
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer
      .workbook=${{ sheets: [{ name: 'A', rows: [['Name'], ['x'], ['needle']] }, { name: 'B', rows: rows('b') }] }}
    ></lr-spreadsheet-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="sheet"]') !== null);
    const anchor = el.scrollToAnchor({ kind: 'cell-range', sheet: 'B', range: 'A50' });
    const search = el.search('needle');
    expect(await search).to.equal(1);
    expect(await anchor).to.equal(false);
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('[part="rows"][data-sheet-index="0"]') as HTMLElement & { activeItemId: unknown };
    expect(list.activeItemId).to.equal(1);
  });

  it('ignores a src write while the owned workbook supersedes it', async () => {
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer
      .workbook=${{ sheets: [{ name: 'One', rows: [['a']] }, { name: 'Two', rows: [['b']] }] }}
    ></lr-spreadsheet-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="sheet"]') !== null);
    expect(await el.scrollToAnchor({ kind: 'cell-range', sheet: 'Two', range: 'A1' })).to.equal(true);
    const loads: unknown[] = [];
    el.addEventListener('lr-load', (event) => loads.push(event));
    const original = window.fetch;
    let fetched = 0;
    window.fetch = (() => { fetched++; return new Promise<Response>(() => {}); }) as typeof window.fetch;
    try {
      el.src = 'https://example.test/ignored.xlsx';
      await el.updateComplete;
      await el.updateComplete;
      expect(loads.length).to.equal(0);
      expect(fetched).to.equal(0);
      expect((el.shadowRoot!.querySelector('[part="tabs"]') as HTMLElement & { active: string }).active).to.equal('sheet-1');
    } finally {
      window.fetch = original;
    }
  });

  it('names blank sheet tabs by position and their tables by the viewer fallback', async () => {
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer
      .workbook=${{ sheets: [{ name: '', rows: [['a']] }, { name: '  ', rows: [['b']] }] }}
    ></lr-spreadsheet-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="sheet"]') !== null);
    const tabs = [...el.shadowRoot!.querySelectorAll('lr-tab')].map((tab) => tab.textContent!.trim());
    expect(tabs).to.deep.equal(['1', '2']);
    expect(el.shadowRoot!.querySelector('[part="sheet"]')!.getAttribute('aria-label')).to.equal('Spreadsheet');
  });

  it('fills a definite parent with a populated single-sheet row list past the max-height cap', async () => {
    const rows = [['Name'], ...Array.from({ length: 100 }, (_, index) => [`Row ${index}`])];
    const stage = await fixture<HTMLElement>(html`<div style="block-size: 600px; display: flex; flex-direction: column">
      <lr-spreadsheet-viewer fill max-height="60px" .workbook=${{ sheets: [{ name: 'S', rows }] }}></lr-spreadsheet-viewer></div>`);
    const el = stage.querySelector<LyraSpreadsheetViewer>('lr-spreadsheet-viewer')!;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="rows"]') !== null);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!.getBoundingClientRect();
    const sheet = el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!.getBoundingClientRect();
    expect(sheet.height).to.be.greaterThan(400);
    expect(sheet.bottom).to.be.closeTo(base.bottom, 2);
  });

  it('fills a definite parent for a tabbed workbook without mounting every row', async () => {
    const rows = (prefix: string) => [['Name'], ...Array.from({ length: 200 }, (_, index) => [`${prefix} ${index}`])];
    const stage = await fixture<HTMLElement>(html`<div style="block-size: 600px; display: flex; flex-direction: column">
      <lr-spreadsheet-viewer fill max-height="60px" .workbook=${{
        sheets: [{ name: 'Alpha', rows: rows('A') }, { name: 'Beta', rows: rows('B') }],
      }}></lr-spreadsheet-viewer></div>`);
    const el = stage.querySelector<LyraSpreadsheetViewer>('lr-spreadsheet-viewer')!;
    const sheet = () => el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!.getBoundingClientRect();
    const activeList = () => el.shadowRoot!.querySelector<HTMLElement & { renderedRows: Element[] }>('[part="rows"]');
    await waitUntil(() => (activeList()?.renderedRows.length ?? 0) > 0);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!.getBoundingClientRect();
    const list = activeList()!;
    expect(sheet().height).to.be.greaterThan(400);
    expect(sheet().bottom).to.be.closeTo(base.bottom, 2);
    expect(list.renderedRows.length).to.be.below(60);

    const tabs = el.shadowRoot!.querySelector<HTMLElement & { active: string }>('[part="tabs"]')!;
    tabs.dispatchEvent(new CustomEvent('lr-tab-show', { detail: { name: 'sheet-1' }, bubbles: true, composed: true }));
    await el.updateComplete;
    await waitUntil(() => (activeList()?.dataset['sheetIndex'] === '1') && (activeList()?.renderedRows.length ?? 0) > 0);
    const secondList = activeList()!;
    expect(sheet().height).to.be.greaterThan(400);
    expect(secondList.renderedRows.length).to.be.below(60);
  });

  it('validates !fullref when sheetRows truncates a shifted sheet at the row ceiling', async () => {
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer max-rows="2"></lr-spreadsheet-viewer>`);
    useLibrary(el, {
      read: () => ({ SheetNames: ['Clamped'], Sheets: { Clamped: { '!ref': 'A2:A3', '!fullref': 'A2:A5' } } }),
      utils: { sheet_to_json: () => [['Head'], ['Row 1']] },
    });
    const restore = fetchLegacyXls();
    try {
      const failed = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/clamped.xls';
      await failed;
      expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.include('too large');
    } finally {
      restore();
    }

    const malformed = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer max-rows="2"></lr-spreadsheet-viewer>`);
    useLibrary(malformed, {
      read: () => ({ SheetNames: ['Bad'], Sheets: { Bad: { '!ref': 'A2:A3', '!fullref': 'not-a-range' } } }),
      utils: { sheet_to_json: () => [['Head'], ['Row 1']] },
    });
    const restoreMalformed = fetchLegacyXls();
    try {
      const failed = oneEvent(malformed, 'lr-render-error');
      malformed.src = 'https://example.test/malformed-fullref.xls';
      await failed;
      expect(malformed.shadowRoot!.querySelector('[part="error"]')).to.not.equal(null);
    } finally {
      restoreMalformed();
    }
  });

  it('ignores non-sheet and already-active tab-show events', async () => {
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer
      .workbook=${{ sheets: [{ name: 'Alpha', rows: [['A'], ['1']] }, { name: 'Beta', rows: [['B'], ['2']] }] }}
    ></lr-spreadsheet-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="tabs"]') !== null);
    const tabs = el.shadowRoot!.querySelector<HTMLElement>('[part="tabs"]')!;
    tabs.dispatchEvent(new CustomEvent('lr-tab-show', { detail: { name: 'other' }, bubbles: true, composed: true }));
    tabs.dispatchEvent(new CustomEvent('lr-tab-show', { detail: { name: 'sheet-0' }, bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="rows"]')?.getAttribute('data-sheet-index')).to.equal('0');
  });

  it('stops cleanly when a shifted-sheet second SheetJS pass becomes stale mid-read', async () => {
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer max-rows="3"></lr-spreadsheet-viewer>`);
    let readCalls = 0;
    let staleSheetReads = 0;
    let loads = 0;
    el.addEventListener('lr-load', () => { loads += 1; });
    useLibrary(el, {
      read: (_data, opts) => {
        readCalls += 1;
        if (opts && Array.isArray(opts['sheets'])) {
          el.src = '';
          return {
            SheetNames: ['Shifted'],
            Sheets: {
              get Shifted() {
                staleSheetReads += 1;
                return { '!ref': 'A3:A5', A3: { t: 's', v: 'Head' } };
              },
            },
          };
        }
        return { SheetNames: ['Shifted'], Sheets: { Shifted: { '!ref': 'A3:A4', '!fullref': 'A3:A5' } } };
      },
      utils: { sheet_to_json: () => [['Head'], ['Row 1'], ['Row 2']] },
    });
    const restore = fetchLegacyXls();
    try {
      el.src = 'https://example.test/shifted.xls';
      await waitUntil(() => readCalls === 2, 'second shifted read did not execute');
      await el.updateComplete;
      expect(staleSheetReads).to.equal(0);
      expect(loads).to.equal(0);
      expect(el.shadowRoot!.querySelector('[part="sheet"]') === null).to.equal(true);

      // Also verify a non-stale shifted-sheet second read finishes loading cleanly.
      const elOk = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer max-rows="3"></lr-spreadsheet-viewer>`);
      useLibrary(elOk, {
        read: (_data, opts) => (opts && Array.isArray(opts['sheets'])
          ? { SheetNames: ['Shifted'], Sheets: { Shifted: { '!ref': 'A3:A5', A3: { t: 's', v: 'Head' } } } }
          : { SheetNames: ['Shifted'], Sheets: { Shifted: { '!ref': 'A3:A4', '!fullref': 'A3:A5' } } }),
        utils: { sheet_to_json: () => [['Head'], ['Row 1'], ['Row 2']] },
      });
      const okLoaded = oneEvent(elOk, 'lr-load');
      elOk.src = 'https://example.test/shifted-ok.xls';
      await okLoaded;
      expect(elOk.shadowRoot!.querySelector('[part="sheet"]') !== null).to.equal(true);
    } finally {
      restore();
    }
  });

  it('aborts an OOXML package load when cleared while xlsx-sheet-guard resolves', async () => {
    const minimalXlsx = zipSync({
      '[Content_Types].xml': strToU8('<Types/>'),
      'xl/workbook.xml': strToU8('<workbook/>'),
    }).slice().buffer;
    const origFetch = window.fetch;
    const origSchedulerDesc = Object.getOwnPropertyDescriptor(window, 'scheduler');
    let markYieldEntered!: () => void;
    const yieldEntered = new Promise<void>((resolve) => { markYieldEntered = resolve; });
    let releaseYield!: () => void;
    const yieldHold = new Promise<void>((resolve) => { releaseYield = resolve; });
    let yieldCalls = 0;

    Object.defineProperty(window, 'scheduler', {
      configurable: true,
      writable: true,
      value: {
        yield: () => {
          yieldCalls += 1;
          if (yieldCalls === 1) {
            markYieldEntered();
            return yieldHold;
          }
          return Promise.resolve();
        },
      },
    });
    window.fetch = (() => Promise.resolve(new Response(minimalXlsx))) as typeof window.fetch;
    try {
      const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer></lr-spreadsheet-viewer>`);
      let readCount = 0;
      let loads = 0;
      el.addEventListener('lr-load', () => { loads += 1; });
      useLibrary(el, {
        read: () => {
          readCount += 1;
          return { SheetNames: ['S'], Sheets: { S: { '!ref': 'A1:A1' } } };
        },
        utils: { sheet_to_json: () => [['x']] },
      });

      el.src = 'https://example.test/package.xlsx';
      await yieldEntered;
      // Release yieldViewerTask so readDocument advances into `await import('./xlsx-sheet-guard.js')`,
      // then clear src right before that dynamic import resolves.
      const clearAfterImportStart = yieldHold.then(() => Promise.resolve()).then(() => { el.src = ''; });
      releaseYield();
      await clearAfterImportStart;
      await import('./xlsx-sheet-guard.js');
      await Promise.resolve();
      await Promise.resolve();
      await el.updateComplete;
      expect(yieldCalls).to.equal(1);
      expect(el.src).to.equal('');
      expect(readCount).to.equal(0);
      expect(loads).to.equal(0);
    } finally {
      window.fetch = origFetch;
      if (origSchedulerDesc) Object.defineProperty(window, 'scheduler', origSchedulerDesc);
      else delete (window as { scheduler?: unknown }).scheduler;
    }
  });

  it('reports missing child definitions inside a scoped registry for single-sheet and multi-sheet workbooks', async function () {
    if (!supportsScopedRegistries()) this.skip();
    const xlsxBuf = zipSync({
      '[Content_Types].xml': strToU8('<Types/>'),
      'xl/workbook.xml': strToU8('<workbook/>'),
    }).slice().buffer;
    const origFetch = window.fetch;
    window.fetch = (() => Promise.resolve(new Response(xlsxBuf))) as typeof window.fetch;
    const created: HTMLElement[] = [];
    try {
      // 1. Single-sheet load in scope missing lr-virtual-list (L728: missingVirtualList=true, missingTabs=false).
      const scopeSingle = createScopedRegistry({ 'lr-spreadsheet-viewer': LyraSpreadsheetViewerClass });
      const elSingle = scopeSingle.createElement('lr-spreadsheet-viewer') as unknown as LyraSpreadsheetViewer;
      created.push(elSingle);
      useLibrary(elSingle, {
        read: (_data, opts) => (opts?.['bookFiles']
          ? { SheetNames: ['One'], Directory: { workbooks: [] }, files: {} }
          : { SheetNames: ['One'], Sheets: { One: { '!ref': 'A1:A1' } } }),
        utils: { sheet_to_json: () => [['Cell']] },
      });
      document.body.append(elSingle);
      const err1 = oneEvent(elSingle, 'lr-render-error');
      elSingle.src = 'https://example.test/scope-one.xlsx';
      const detail1 = (await err1).detail as { error: Error };
      expect(detail1.error.message).to.include('lr-virtual-list');

      // 2. Multi-sheet load in scope with lr-virtual-list but missing lr-tab-group/lr-tab/lr-tab-panel (L728).
      const scopeMulti = createScopedRegistry({
        'lr-spreadsheet-viewer': LyraSpreadsheetViewerClass,
        'lr-virtual-list': LyraVirtualList,
      });
      const elMulti = scopeMulti.createElement('lr-spreadsheet-viewer') as unknown as LyraSpreadsheetViewer;
      created.push(elMulti);
      useLibrary(elMulti, {
        read: (_data, opts) => (opts?.['bookFiles']
          ? { SheetNames: ['One', 'Two'], Directory: { workbooks: [] }, files: {} }
          : { SheetNames: ['One', 'Two'], Sheets: { One: { '!ref': 'A1:A1' }, Two: { '!ref': 'A1:A1' } } }),
        utils: { sheet_to_json: () => [['Cell']] },
      });
      document.body.append(elMulti);
      const err2 = oneEvent(elMulti, 'lr-render-error');
      elMulti.src = 'https://example.test/scope-two.xlsx';
      const detail2 = (await err2).detail as { error: Error };
      expect(detail2.error.message).to.include('lr-tab-group');
    } finally {
      for (const node of created) node.remove();
      window.fetch = origFetch;
    }
  });
});
