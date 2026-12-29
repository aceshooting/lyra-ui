import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-spreadsheet-viewer.js';
import type { LyraSpreadsheetViewer } from '../../lr-spreadsheet-viewer.js';

type Library = { read: () => unknown; utils: { sheet_to_json: (sheet: Record<string, unknown>) => unknown[][] } };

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
});
