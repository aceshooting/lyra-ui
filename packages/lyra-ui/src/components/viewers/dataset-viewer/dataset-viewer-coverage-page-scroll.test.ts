import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraTabularSource, LyraWorkbookSource } from '../../../data-sources.js';
import type { LyraDatasetViewer } from '../../lr-dataset-viewer.js';
import '../../lr-dataset-viewer.js';
import type { LyraSpreadsheetViewer } from '../../lr-spreadsheet-viewer.js';
import '../../lr-spreadsheet-viewer.js';
import { TableViewerController } from '../table-viewer-shared.js';
import { twoFrames } from '../../../../test/frames.js';

const fields = Array.from({ length: 48 }, (_unused, index) => `c${index}`);
const table = { fields, rows: [Object.fromEntries(fields.map((field, index) => [field, `v${index}`]))] };

function headerColumns(viewer: LyraDatasetViewer): number[] {
  return [...viewer.shadowRoot!.querySelectorAll('[part="header-row"] [aria-colindex]')]
    .map((cell) => Number(cell.getAttribute('aria-colindex')));
}

async function wideViewer(): Promise<LyraDatasetViewer> {
  const viewer = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer
    style="inline-size:240px" scroll-mode="page" .table=${table}></lr-dataset-viewer>`);
  await waitUntil(() => headerColumns(viewer).length > 0, 'header row did not render');
  return viewer;
}

describe('lr-dataset-viewer page-scroll column window', () => {
  afterEach(() => window.scrollTo(0, 0));

  it('follows a horizontal page scroll, coalescing notifications that land in one frame', async () => {
    const viewer = await wideViewer();
    expect(headerColumns(viewer)[0]).to.equal(1);
    expect(document.documentElement.scrollWidth).to.be.greaterThan(2400 + window.innerWidth);
    window.scrollTo({ left: 2400, top: 0, behavior: 'instant' });
    // Two notifications before the next frame share one pending measurement.
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('scroll'));
    await waitUntil(() => (headerColumns(viewer)[0] ?? 0) > 10, 'header window did not follow the page scroll');
    const first = headerColumns(viewer)[0]!;
    expect(headerColumns(viewer)).to.include(Math.floor(2400 / 128) + 1);
    await twoFrames();
    expect(headerColumns(viewer)[0]).to.equal(first);
  });

  it('ignores page notifications once it leaves page mode and drops the pending measurement', async () => {
    const viewer = await wideViewer();
    window.scrollTo({ left: 2400, top: 0, behavior: 'instant' });
    await waitUntil(() => (headerColumns(viewer)[0] ?? 0) > 10, 'header window did not follow the page scroll');
    // A measurement is pending for the next frame when the mode switches back to self scrolling.
    window.dispatchEvent(new Event('scroll'));
    viewer.scrollMode = 'self';
    // Notifications that arrive before the switch renders no longer belong to the page.
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    await viewer.updateComplete;
    await twoFrames();
    expect(headerColumns(viewer)[0]).to.equal(1);
    const body = viewer.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    expect(getComputedStyle(body).overflowX).to.not.equal('visible');
  });

  it('keeps an empty page-mode viewer in its empty state through page scroll and resize', async () => {
    const viewer = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer scroll-mode="page"></lr-dataset-viewer>`);
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    await twoFrames();
    await viewer.updateComplete;
    expect(viewer.shadowRoot!.querySelectorAll('[part="header-row"]').length).to.equal(0);
    expect(viewer.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
  });

  it('drops a queued page-scroll frame if scroll-mode flips to self in the same animation frame and handles in-window page anchors', async () => {
    const viewer = await wideViewer();
    // Target a column already inside [window.start, window.end) in page scroll mode, then one outside.
    expect(await viewer.scrollToAnchor({ kind: 'cell-range', range: 'A2' })).to.equal(true);
    expect(await viewer.scrollToAnchor({ kind: 'cell-range', range: 'AV2' })).to.equal(true);
    expect(headerColumns(viewer)).to.include(48);

    // Queue an earlier rAF callback that switches scrollMode back to 'self' before flushPageScroll executes.
    let flipped = false;
    window.requestAnimationFrame(() => {
      viewer.scrollMode = 'self';
      flipped = true;
    });
    window.dispatchEvent(new Event('scroll'));
    await waitUntil(() => flipped, 'mode flip animation frame ran');
    await twoFrames();
    await viewer.updateComplete;
    expect(viewer.scrollMode).to.equal('self');
    expect(headerColumns(viewer)[0]).to.equal(1);
  });

  it('handles disconnected page-mode list updates and null-scroller showColumn safely', async () => {
    const viewer = await wideViewer();
    const list = viewer.shadowRoot!.querySelector<HTMLElement & { scrollElement?: unknown }>('lr-virtual-list');
    expect(list !== null).to.equal(true);
    expect(list!.scrollElement === window).to.equal(true);
    viewer.remove();
    // Flush an update while disconnected before deferred teardown unmounts the list so
    // updated() clears list.scrollElement from window to undefined.
    viewer.requestUpdate();
    (viewer as unknown as { performUpdate(): void }).performUpdate();
    expect(viewer.shadowRoot!.querySelector('lr-virtual-list') === list).to.equal(true);
    expect(list!.scrollElement === undefined).to.equal(true);

    const host = Object.assign(await fixture<HTMLElement>(html`<div style="inline-size: 240px"></div>`), {
      src: '', hasUpdated: true, requestUpdate: () => {}, updateComplete: Promise.resolve(true),
    });
    let pageMode = true;
    let repaints = 0;
    const controller = new TableViewerController(host as never, {
      repaint: () => { repaints += 1; }, emitSearch: () => {}, emitActivate: () => {}, localize: (key) => key, locale: () => 'en',
      schedule: () => {}, load: async () => {}, research: async () => 0, jump: async () => {}, teardown: () => {},
      pageScroll: () => pageMode,
    });
    controller.connected();
    const beforeColumns = [...controller.columnWindow('known', 5).columns];
    await twoFrames();
    controller.invalidateGeometry();
    repaints = 0;
    window.dispatchEvent(new Event('scroll'));
    pageMode = false;
    await twoFrames();
    expect(repaints).to.equal(0);
    controller.disconnecting();

    await controller.showColumn('missing', 0, null);
    await controller.showColumn('known', 2, null);
    const dummyScroller = document.createElement('div');
    await controller.showColumn('missing', 0, dummyScroller);
    expect(controller.columnWindow('known', 5).columns).to.deep.equal(beforeColumns);
    expect(repaints).to.equal(0);
  });

  it('handles tabular dataSource reveal races, abort re-entrancy, demand overflow, and workbook sheet-switch reveal fallback', async () => {
    // 1. Abort listener on cells0 signal replacing dataSource synchronously during window replacement.
    let firstReadAbortFired = false;
    let firstSignal: AbortSignal | undefined;
    const makeSource = (
      revision: number,
      rowCount: number,
      columnCount: number,
      onRead?: (req: { signal: AbortSignal; row: number; rowCount: number; column: number; columnCount: number }) => Promise<string[][]>,
      prefix = '',
    ): LyraTabularSource => ({
      revision,
      rowCount,
      columnCount,
      columnAt: (index) => ({ key: `c${index}`, label: `C${index}` }),
      readCells: (req) => onRead
        ? onRead(req)
        : Promise.resolve(Array.from({ length: req.rowCount }, (_, r) =>
          Array.from({ length: req.columnCount }, (_, c) => `${prefix}${req.row + r}:${req.column + c}`))),
      search: async () => ({ hits: [{ row: 0, column: 0 }], total: 1, exhaustive: true }),
    });

    const viewer = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer style="inline-size: 260px; block-size: 200px"></lr-dataset-viewer>`);
    const replacement = makeSource(2, 20, 4, undefined, 'R2-');
    viewer.dataSource = makeSource(1, 500, 4, (req) => new Promise((_resolve, reject) => {
      req.signal.addEventListener('abort', () => {
        if (!firstReadAbortFired) {
          firstReadAbortFired = true;
          viewer.dataSource = replacement;
        }
        reject(new DOMException('Aborted', 'AbortError'));
      }, { once: true });
      if (!firstSignal) firstSignal = req.signal;
    }), 'R1-');
    await waitUntil(() => firstSignal !== undefined, 'initial cells0 read started');
    // Jump to a far row so requestWindow invalidates cells0 and triggers the abort listener.
    const abortedJump = viewer.scrollToAnchor({ kind: 'cell-range', range: 'A400' });
    expect(await abortedJump).to.equal(false);
    expect(firstReadAbortFired).to.equal(true);
    await waitUntil(() => viewer.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.textContent?.includes('R2-0:0'), 'replacement rendered');
    expect(viewer.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!.textContent).to.not.include('R1-');

    // 2. Reveal on a far row in page scroll mode (where in-window showColumn resolves without an extra update):
    //    out-of-range lr-visible-range-change + supersede (deferred abandon), supersede without deferred range
    //    (else abandon), and in-range lr-visible-range-change.
    viewer.scrollMode = 'page';
    let onNextRead: (() => void) | undefined;
    viewer.dataSource = makeSource(3, 600, 4, (req) => {
      if (onNextRead && req.row >= 250) {
        const hook = onNextRead;
        onNextRead = undefined;
        hook();
      }
      return Promise.resolve(Array.from({ length: req.rowCount }, (_, r) =>
        Array.from({ length: req.columnCount }, (_, c) => `R3-${req.row + r}:${req.column + c}`)));
    });
    await waitUntil(() => viewer.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.textContent?.includes('R3-0:0'));
    const list = viewer.shadowRoot!.querySelector<HTMLElement>('lr-virtual-list')!;

    let supersede1: Promise<boolean> | undefined;
    onNextRead = () => {
      list.dispatchEvent(new CustomEvent('lr-visible-range-change', { detail: { start: 2, end: 12 }, bubbles: true, composed: true }));
      supersede1 = viewer.scrollToAnchor({ kind: 'cell-range', range: 'A10' });
    };
    const deferredJump = viewer.scrollToAnchor({ kind: 'cell-range', range: 'A500' });
    expect(await deferredJump).to.equal(false);
    expect(supersede1 !== undefined).to.equal(true);
    expect(await supersede1!).to.equal(true);

    let supersede2: Promise<boolean> | undefined;
    onNextRead = () => {
      supersede2 = viewer.scrollToAnchor({ kind: 'cell-range', range: 'A5' });
    };
    const noDeferredJump = viewer.scrollToAnchor({ kind: 'cell-range', range: 'A450' });
    expect(await noDeferredJump).to.equal(false);
    expect(supersede2 !== undefined).to.equal(true);
    expect(await supersede2!).to.equal(true);

    onNextRead = () => {
      list.dispatchEvent(new CustomEvent('lr-visible-range-change', { detail: { start: 290, end: 310 }, bubbles: true, composed: true }));
    };
    const inRangeJump = viewer.scrollToAnchor({ kind: 'cell-range', range: 'A300' });
    expect(await inRangeJump).to.equal(true);

    // 3. Demand > maximum * 2 inside prepareColumns() during render(): start narrow so 250 rows are visible
    //    with few columns, then widen to expose 100 columns at once so requestWindow fails cleanly.
    const dense = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer
      style="--lr-size-8rem: 2px; --lr-size-3rem: 2px; inline-size: 20px; block-size: 520px"
    ></lr-dataset-viewer>`);
    dense.dataSource = makeSource(1, 300, 100);
    await waitUntil(() => dense.shadowRoot!.querySelector('lr-virtual-list') !== null);
    await twoFrames();
    const denseList = dense.shadowRoot!.querySelector<HTMLElement>('lr-virtual-list')!;
    denseList.dispatchEvent(new CustomEvent('lr-visible-range-change', { detail: { start: 0, end: 250 }, bubbles: true, composed: true }));
    await dense.updateComplete;
    dense.style.inlineSize = '300px';
    await waitUntil(() => dense.shadowRoot!.querySelector('[part="error"]') !== null, 'demand ceiling error did not render');
    expect((dense.shadowRoot!.querySelector('[part="error"]')?.textContent ?? '').trim().length).to.be.greaterThan(0);

    // 4. Multi-sheet workbook source on <lr-spreadsheet-viewer>: default [part="sheet"] reveal fallback
    //    and superseding an anchor synchronously inside sheet-selection access.
    const wbViewer = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer style="inline-size: 260px; block-size: 200px"></lr-spreadsheet-viewer>`);
    let supersedeDuringSelect = false;
    let getterFired = false;
    let supersedeSearch: Promise<number> | undefined;
    let searchCalls = 0;
    let pendingAfterReveal: boolean | undefined;
    let releaseSearch: (() => void) | undefined;
    const sheetA = makeSource(1, 40, 4, undefined, 'A-');
    const sheetBBase = makeSource(1, 40, 4, undefined, 'B-');
    const sheetB: LyraTabularSource = {
      revision: 1,
      get rowCount() {
        if (supersedeDuringSelect) {
          supersedeDuringSelect = false;
          getterFired = true;
          supersedeSearch = wbViewer.search('x');
          // Runs before selectSheet's notify() microtask (and while search is still pending):
          // if reveal()'s post-selectSheet wanted() guard returns early, hooks.repaint() never ran synchronously.
          queueMicrotask(() => { pendingAfterReveal = wbViewer.isUpdatePending; });
        }
        return sheetBBase.rowCount;
      },
      columnCount: sheetBBase.columnCount,
      columnAt: sheetBBase.columnAt,
      readCells: (req) => sheetBBase.readCells!(req),
    };
    const workbook: LyraWorkbookSource = {
      revision: 1,
      sheets: [
        { key: 'a', name: 'Alpha', data: sheetA },
        { key: 'b', name: 'Beta', data: sheetB },
      ],
      search: () => {
        searchCalls += 1;
        return new Promise((resolve) => {
          releaseSearch = () => resolve({ hits: [{ sheetKey: 'a', row: 0, column: 0 }], total: 1, exhaustive: true });
        });
      },
    };
    wbViewer.dataSource = workbook;
    await waitUntil(() => wbViewer.shadowRoot!.querySelector('[part="sheet"]') !== null);
    expect(await wbViewer.scrollToAnchor({ kind: 'cell-range', sheet: 'Alpha', range: 'B5' })).to.equal(true);
    await wbViewer.updateComplete;
    expect(wbViewer.isUpdatePending).to.equal(false);
    supersedeDuringSelect = true;
    expect(await wbViewer.scrollToAnchor({ kind: 'cell-range', sheet: 'Beta', range: 'A2' })).to.equal(false);
    expect(getterFired).to.equal(true);
    expect(pendingAfterReveal).to.equal(false);
    expect(supersedeSearch !== undefined).to.equal(true);
    expect(releaseSearch !== undefined).to.equal(true);
    releaseSearch!();
    expect(await supersedeSearch!).to.equal(1);
    expect(searchCalls).to.equal(1);
    await waitUntil(() => wbViewer.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.textContent?.includes('A-0:0'), 'search returned to Alpha');
  });
});
