import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../lr-csv-viewer.js';
import '../lr-spreadsheet-viewer.js';
import type { LyraCsvViewer } from '../lr-csv-viewer.js';
import type { LyraSpreadsheetViewer } from '../lr-spreadsheet-viewer.js';
import type { LyraTabularSource, LyraWorkbookSource } from '../../data-sources.js';
import { TableViewerController } from './table-viewer-shared.js';

describe('table-viewer-shared coverage backfill', () => {
  it('caches indexedSource for >10000 rows and supports page-scroll geometry, resize, RTL, and rowHeight', async () => {
    let repaints = 0;
    const host = await fixture<HTMLElement>(html`<div style="display: block; width: 320px; height: 240px"></div>`);
    let pageScrollEnabled = true;
    const ctrl = new TableViewerController(
      host as unknown as import('./table-viewer-shared.js').TableViewerHost,
      {
        repaint: () => { repaints++; },
        emitSearch: () => {},
        emitActivate: () => {},
        localize: (key) => key,
        locale: () => 'en',
        schedule: (cb) => cb(),
        teardown: () => {},
        load: async () => {},
        research: async () => 0,
        jump: async () => {},
        pageScroll: () => pageScrollEnabled,
      },
    );

    // indexedSource returns undefined <= 10000 and caches an indexed adapter > 10000 (L148).
    expect(ctrl.indexedSource([1, 2, 3])).to.equal(undefined);
    const big = Array.from({ length: 10005 }, (_, i) => `r${i}`);
    const first = ctrl.indexedSource(big);
    const second = ctrl.indexedSource(big);
    expect(first).to.not.equal(undefined);
    expect(first === second).to.equal(true);
    expect(first!.itemAt(5)).to.equal('r5');
    expect(first!.keyAt(5)).to.equal(5);
    expect(first!.indexOfKey(5)).to.equal(5);
    expect(first!.indexOfKey('bad')).to.equal(-1);

    // Connect with pageScroll=true -> attaches scroll/resize listeners, measures rowHeight, flushes on scroll/resize (L168-259, L425-439).
    ctrl.connected();
    const rowH = ctrl.rowHeight();
    expect(rowH).to.be.greaterThan(0);
    const win = ctrl.columnWindow('sheet-1', 40, 100);
    expect(win.columns.length).to.be.greaterThan(0);

    // Move host left so offset > 0 and trigger scroll + resize in LTR and RTL.
    host.style.marginLeft = '-200px';
    window.dispatchEvent(new Event('scroll'));
    await nextFrame();
    window.dispatchEvent(new Event('resize'));
    await nextFrame();

    // Invalidate geometry and flush again when geometryWidth is undefined (L188-191).
    ctrl.invalidateGeometry();
    host.setAttribute('dir', 'rtl');
    window.dispatchEvent(new Event('scroll'));
    await nextFrame();

    // setActiveRow triggers repaint (L361).
    const before = repaints;
    ctrl.setActiveRow(3);
    expect(repaints).to.be.greaterThan(before);

    pageScrollEnabled = false;
    ctrl.disconnected();
  });

  it('exercises synchronous cellAt reading, empty/zero-column sources, cell-range anchor reveal, and search without/with provider', async () => {
    // Source using synchronous cellAt (no readCells) exercises L873 and scalar formatting L790.
    const syncSource: LyraTabularSource = {
      revision: 1,
      rowCount: 15,
      columnCount: 4,
      columnAt: (i) => ({ key: `c${i}`, label: `Col ${i}` }),
      cellAt: (r, c) => (c === 0 ? r * 10 : c === 1 ? true : c === 2 ? null : `Val-${r}-${c}`),
    };
    const csv = await fixture<LyraCsvViewer>(html`<lr-csv-viewer
      style="display: block; width: 420px; height: 240px"
      .dataSource=${syncSource}
    ></lr-csv-viewer>`);
    await waitUntil(() => {
      const vl = csv.shadowRoot!.querySelector('lr-virtual-list');
      return (vl?.shadowRoot?.textContent ?? '').includes('Val-0-3');
    }, 'synchronous cellAt rendered');

    // Search when source has no search function publishes empty/inexact result (L1025-1028).
    expect(await csv.search('Val')).to.equal(0);
    expect(await csv.search('   ')).to.equal(0);

    // Shrink anchor retry timers for prompt negative-path assertions.
    const tunableCsv = csv as unknown as { anchorRetryIntervalMs: number; anchorTimeoutMs: number };
    tunableCsv.anchorRetryIntervalMs = 5;
    tunableCsv.anchorTimeoutMs = 25;

    // Reveal valid cell-range anchor, header row anchor, and invalid anchors (L956-999).
    expect(await csv.scrollToAnchor({ kind: 'page', page: 1 })).to.equal(false);
    expect(await csv.scrollToAnchor({ kind: 'cell-range', range: 'not-a-range' })).to.equal(false);
    expect(await csv.scrollToAnchor({ kind: 'cell-range', sheet: 'Other', range: 'A1' })).to.equal(false);
    expect(await csv.scrollToAnchor({ kind: 'cell-range', range: 'B3' })).to.equal(true);
    // Header row reveal (row < 0 when header=true -> row 1 in A1 notation).
    expect(await csv.scrollToAnchor({ kind: 'cell-range', range: 'A1' })).to.equal(true);

    // Source with 0 columns renders empty-note (L913).
    csv.dataSource = {
      revision: 2,
      rowCount: 0,
      columnCount: 0,
      columnAt: () => ({ key: 'x', label: 'X' }),
      cellAt: () => '',
    };
    await csv.updateComplete;
    expect(csv.shadowRoot!.querySelector('.empty-note')).to.not.equal(null);

    // Workbook source with sheet switching via revealAnchor and error path when columnAt throws (L769, L951, L964).
    const sheet1: LyraTabularSource = {
      revision: 1,
      rowCount: 5,
      columnCount: 2,
      columnAt: (i) => ({ key: `a${i}`, label: `A${i}` }),
      cellAt: (r, c) => `S1-${r}-${c}`,
    };
    const sheet2: LyraTabularSource = {
      revision: 1,
      rowCount: 5,
      columnCount: 2,
      columnAt: (i) => ({ key: `b${i}`, label: `B${i}` }),
      cellAt: (r, c) => `S2-${r}-${c}`,
    };
    const workbook: LyraWorkbookSource = {
      revision: 1,
      sheets: [
        { key: 's1', name: 'Summary', data: sheet1 },
        { key: 's2', name: 'Details', data: sheet2 },
      ],
    };
    const xlsx = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer
      style="display: block; width: 420px; height: 260px"
      .dataSource=${workbook}
    ></lr-spreadsheet-viewer>`);
    await waitUntil(() => (xlsx.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.textContent ?? '').includes('S1-0-0'));

    // Cross-sheet cell-range anchor switches to Details sheet and reveals row/col.
    expect(await xlsx.scrollToAnchor({ kind: 'cell-range', sheet: 'Details', range: 'B2' })).to.equal(true);
    await waitUntil(() => (xlsx.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.textContent ?? '').includes('S2-0-0'));

    // Failing columnAt during render triggers error fallback (L951).
    xlsx.dataSource = {
      revision: 2,
      sheets: [{
        key: 'bad',
        name: 'Broken',
        data: {
          revision: 1,
          rowCount: 2,
          columnCount: 2,
          columnAt: () => { throw new Error('column metadata boom'); },
          cellAt: () => '',
        },
      }],
    };
    await xlsx.updateComplete;
    expect(xlsx.shadowRoot!.querySelector('[part="error"]')).to.not.equal(null);
  });
});
