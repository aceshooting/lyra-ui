import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import { formatTabularSourceCell, TableViewerController, TableViewerScrollController, tableHighlightsForColumn, tableHighlightsForRow } from './table-viewer-shared.js';
import type { LyraHighlight } from '../../internal/document-anchors.js';
import { VIEWER_SEARCH_QUERY_LIMIT, VIEWER_SEARCH_WORK_LIMIT } from './viewer-search-limits.js';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import '../lr-csv-viewer.js';
import type { LyraCsvViewer } from '../lr-csv-viewer.js';

describe('TableViewerScrollController', () => {
  it('uses raw one-based rows and optional sheet scoping for cell highlights', () => {
    const global = { parsed: { startRow: 0, endRow: 1, startCol: 1, endCol: 2 } };
    const sheet = { parsed: { startRow: 1, endRow: 1, startCol: 2, endCol: 2 }, sheet: 'Second' };
    expect(tableHighlightsForRow([global, sheet], 1, 'First')).to.deep.equal([global]);
    expect(tableHighlightsForColumn(tableHighlightsForRow([global, sheet], 2, 'Second'), 2))
      .to.deep.equal([global, sheet]);
  });

  it('waits for the virtual row to render before scrolling the addressed column', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const list = Object.assign(document.createElement('div'), { updateComplete: Promise.resolve() });
    const shadow = list.attachShadow({ mode: 'open' });
    host.append(list);
    let finishUpdate!: () => void;
    list.updateComplete = new Promise<void>((resolve) => { finishUpdate = resolve; });
    let scrolled = 0;
    const scroll = new TableViewerScrollController(host).scrollColumnIntoView(list, 1);
    expect(scrolled).to.equal(0);
    const row = document.createElement('div');
    row.setAttribute('part', 'row');
    row.setAttribute('aria-current', 'true');
    for (let col = 0; col < 2; col++) {
      const cell = document.createElement('div');
      cell.setAttribute('part', 'cell');
      cell.setAttribute('aria-colindex', String(col + 1));
      cell.scrollIntoView = () => { scrolled = col + 1; };
      row.append(cell);
    }
    shadow.append(row);
    finishUpdate();
    await scroll;
    expect(scrolled).to.equal(2);
  });

  it('addresses a virtualized cell by its logical column index rather than its rendered position', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const list = Object.assign(document.createElement('div'), { updateComplete: Promise.resolve() });
    host.append(list);
    const row = document.createElement('div');
    row.setAttribute('part', 'row');
    row.setAttribute('aria-current', 'true');
    let scrolledColumn = 0;
    for (const column of [101, 102]) {
      const cell = document.createElement('div');
      cell.setAttribute('aria-colindex', String(column));
      cell.scrollIntoView = () => { scrolledColumn = column; };
      row.append(cell);
    }
    list.attachShadow({ mode: 'open' }).append(row);
    await new TableViewerScrollController(host).scrollColumnIntoView(list, 101);
    expect(scrolledColumn).to.equal(102);
  });

  it('settles a canceled frame without scrolling a stale row', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const list = Object.assign(document.createElement('div'), { updateComplete: Promise.resolve() });
    list.updateComplete = Promise.resolve();
    const row = document.createElement('div');
    row.setAttribute('part', 'row');
    row.setAttribute('aria-current', 'true');
    const cell = document.createElement('div');
    cell.setAttribute('part', 'cell');
    cell.setAttribute('aria-colindex', '1');
    let scrolled = false;
    cell.scrollIntoView = () => { scrolled = true; };
    row.append(cell);
    list.attachShadow({ mode: 'open' }).append(row);
    host.append(list);
    const controller = new TableViewerScrollController(host);
    const scroll = controller.scrollColumnIntoView(list, 0);
    await Promise.resolve();
    controller.cancel();
    await scroll;
    expect(scrolled).to.equal(false);
  });

  it('drops a canceled pending update even when it resolves later', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const list = Object.assign(document.createElement('div'), { updateComplete: Promise.resolve() });
    let resolveUpdate!: () => void;
    list.updateComplete = new Promise<void>((resolve) => { resolveUpdate = resolve; });
    let scrolled = false;
    const row = document.createElement('div');
    row.setAttribute('part', 'row');
    row.setAttribute('aria-current', 'true');
    const cell = document.createElement('div');
    cell.setAttribute('part', 'cell');
    cell.setAttribute('aria-colindex', '1');
    cell.scrollIntoView = () => { scrolled = true; };
    row.append(cell);
    list.attachShadow({ mode: 'open' }).append(row);
    host.append(list);
    const controller = new TableViewerScrollController(host);
    const pending = controller.scrollColumnIntoView(list, 0);
    controller.cancel();
    resolveUpdate();
    await pending;
    expect(scrolled).to.equal(false);
  });

  it('lets a newer scroll supersede an older pending update', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const oldList = Object.assign(document.createElement('div'), { updateComplete: Promise.resolve() });
    let resolveOld!: () => void;
    oldList.updateComplete = new Promise<void>((resolve) => { resolveOld = resolve; });
    host.append(oldList);
    const newList = Object.assign(document.createElement('div'), { updateComplete: Promise.resolve() });
    newList.updateComplete = Promise.resolve();
    const row = document.createElement('div');
    row.setAttribute('part', 'row');
    row.setAttribute('aria-current', 'true');
    const cell = document.createElement('div');
    cell.setAttribute('part', 'cell');
    cell.setAttribute('aria-colindex', '1');
    let scrolled = 0;
    cell.scrollIntoView = () => { scrolled++; };
    row.append(cell);
    newList.attachShadow({ mode: 'open' }).append(row);
    host.append(newList);
    const controller = new TableViewerScrollController(host);
    const older = controller.scrollColumnIntoView(oldList, 0);
    const newer = controller.scrollColumnIntoView(newList, 0);
    resolveOld();
    await Promise.all([older, newer]);
    expect(scrolled).to.equal(1);
  });
});

type Match = { row: number; col: number };
const setup = async () => {
  const host = Object.assign(await fixture<HTMLElement>(html`<div></div>`), { src: '', hasUpdated: true, requestUpdate: () => {}, updateComplete: Promise.resolve(true) });
  const events: unknown[] = [];
  const jumps: Match[] = [];
  const scheduled: Array<[() => void, string | undefined]> = [];
  let loads = 0;
  let locale = 'en';
  let superseded: string[] = [];
  const table = new TableViewerController<Match>(host as never, {
    repaint: () => {},
    emitSearch: (detail) => events.push(detail),
    emitActivate: (id) => events.push(id),
    localize: (key) => key,
    locale: () => locale,
    schedule: (callback, key) => scheduled.push([callback, key]),
    load: async () => { loads++; },
    research: async () => 0,
    jump: async (match) => { jumps.push(match); },
    teardown: () => {},
    supersededInputs: () => superseded,
  });
  return { host, table, events, jumps, scheduled, loads: () => loads, setLocale: (next: string) => { locale = next; }, supersede: (keys: string[]) => { superseded = keys; } };
};

describe('TableViewerController search limits', () => {
  const collect = async (query: string, enabled: boolean, scan: (visit: (text: string, row: number) => boolean) => void) => {
    const { table } = await setup();
    await table.runSearch(query, enabled, visit => scan((text, row) => visit(text, { row, col: 0 })));
    return { matches: table.search.matches.map(match => match.row), exact: table.search.exact };
  };
  const cells = ['Alpha', 'beta', 'ALPHA'];
  const scan = (visit: (text: string, match: number) => boolean) => {
    for (let i = 0; i < cells.length; i++) if (!visit(cells[i]!, i)) return;
  };

  it('collects locale-folded matches in scan order', async () => {
    expect(await collect('alpha', true, scan)).to.deep.equal({ matches: [0, 2], exact: true });
  });

  it('returns nothing for a blank query or a disabled scan', async () => {
    expect((await collect('  ', true, scan)).matches).to.have.lengthOf(0);
    expect((await collect('alpha', false, scan)).matches).to.have.lengthOf(0);
  });

  it('caps retained matches and reports a lower bound', async () => {
    const many = (visit: (text: string, match: number) => boolean) => {
      for (let i = 0; i < 1_500; i++) if (!visit('x', i)) return;
    };
    const result = await collect('x', true, many);
    expect(result.matches).to.have.lengthOf(1_000);
    expect(result.exact).to.equal(false);
  });

  it('rejects an oversized query without consulting the table', async () => {
    let scans = 0;
    const result = await collect('x'.repeat(VIEWER_SEARCH_QUERY_LIMIT + 1), true, () => { scans++; });
    expect(result).to.deep.equal({ matches: [], exact: false });
    expect(scans).to.equal(0);
  });

  for (const text of ['x', '\u0130']) {
    it(`keeps earlier matches and stops reading when a ${text === 'x' ? 'large ASCII' : 'locale-expanding'} cell exceeds the search budget`, async () => {
      const cells = ['hit', text.repeat(VIEWER_SEARCH_WORK_LIMIT), 'hit'];
      const visited: number[] = [];
      const result = await collect('hit', true, visit => {
        for (let index = 0; index < cells.length; index++) {
          visited.push(index);
          if (!visit(cells[index]!, index)) break;
        }
      });
      expect(result).to.deep.equal({ matches: [0], exact: false });
      expect(visited).to.deep.equal([0, 1]);
      expect(await collect('alpha', true, scan)).to.deep.equal({ matches: [0, 2], exact: true });
    });
  }

  for (const hasTail of [false, true]) {
    it(`reports ${hasTail ? 'a lower bound when another cell remains' : 'an exact result at the work boundary'}`, async () => {
      const cells = ['x'.repeat(VIEWER_SEARCH_WORK_LIMIT / 2), ...(hasTail ? ['x', 'x'] : [])];
      const visited: number[] = [];
      const result = await collect('x', true, visit => {
        for (let index = 0; index < cells.length; index++) {
          visited.push(index);
          if (!visit(cells[index]!, index)) break;
        }
      });
      expect(result).to.deep.equal({ matches: [0], exact: !hasTail });
      expect(visited).to.deep.equal(hasTail ? [0, 1] : [0]);
    });
  }
});

describe('TableViewerController', () => {
  const cells = ['Ada', 'Grace', 'ada'];
  const scan = (visit: (text: string, match: Match) => boolean) => {
    for (let i = 0; i < cells.length; i++) if (!visit(cells[i]!, { row: i + 1, col: 0 })) return;
  };

  it('publishes matches, jumps to the first and steps with wrap-around', async () => {
    const { table, events, jumps } = await setup();
    expect(await table.runSearch('ada', true, scan)).to.equal(2);
    expect(jumps).to.deep.equal([{ row: 1, col: 0 }]);
    expect(await table.step(1)).to.equal(true);
    expect(jumps.at(-1)).to.deep.equal({ row: 3, col: 0 });
    expect(await table.step(1)).to.equal(true);
    expect(jumps.at(-1)).to.deep.equal({ row: 1, col: 0 });
    expect(events.at(-1)).to.deep.include({ query: 'ada', matchCount: 2, activeIndex: 0 });
  });

  it('does not step or jump without matches, and clearing resets the active row', async () => {
    const { table, events, jumps } = await setup();
    expect(await table.step(1)).to.equal(false);
    table.setActiveRow(4);
    await table.runSearch('ada', true, scan);
    table.clearSearch();
    expect(table.activeRowKey).to.equal('');
    expect(events.at(-1)).to.deep.equal({ query: '', matchCount: 0, matchCountExact: true, activeIndex: -1 });
    expect(jumps).to.have.lengthOf(1);
  });

  it('resets search on a source change and emits the reset once after the update', async () => {
    const { table, events, scheduled } = await setup();
    await table.runSearch('ada', true, scan);
    table.willUpdate(new Map(), [], null, false); // the update of the search; the source comes later
    events.length = 0;
    table.willUpdate(new Map([['src', '']]), [], null, false);
    expect(table.search.query).to.equal('');
    table.updated(new Map([['src', '']]), { kind: 'idle' });
    expect(events).to.deep.equal([{ query: '', matchCount: 0, matchCountExact: true, activeIndex: -1 }]);
    expect(scheduled.some(([, key]) => key === undefined)).to.equal(true);
    table.updated(new Map(), { kind: 'idle' });
    expect(events).to.have.lengthOf(1);
  });

  it('does not reload or clear the search for a change to a superseded input', async () => {
    const { table, scheduled, supersede } = await setup();
    supersede(['src']);
    await table.runSearch('ada', true, scan);
    table.willUpdate(new Map(), [], null, false);
    table.willUpdate(new Map([['src', '']]), [], null, false);
    expect([table.search.query, table.search.matches.length]).to.deep.equal(['ada', 2]);
    table.updated(new Map([['src', '']]), { kind: 'loaded' });
    expect(scheduled.filter(([, key]) => key === undefined).length).to.equal(0);
    table.updated(new Map([['rows', undefined]]), { kind: 'loaded' });
    expect(scheduled.filter(([, key]) => key === undefined).length).to.equal(1);
  });

  it('keeps a column window limit across horizontal scrolling', async () => {
    const { table } = await setup();
    const key = {};
    expect(table.columnWindow(key, 200, 3).columns.length).to.equal(3);
    table.scrollColumns(key, { scrollLeft: 1280 } as HTMLElement);
    const windows = (table as unknown as { windows: Map<unknown, { columns: number[] }> }).windows;
    expect(windows.get(key)!.columns.length).to.equal(3);
  });

  it('re-runs a live query when the effective locale changes', async () => {
    const { table, scheduled, setLocale } = await setup();
    table.updated(new Map(), { kind: 'idle' });
    await table.runSearch('ada', true, scan);
    scheduled.length = 0;
    setLocale('tr');
    table.updated(new Map(), { kind: 'idle' });
    expect(scheduled.map(([, key]) => key)).to.deep.equal(['search']);
  });

  it('keeps sheet-qualified highlights only for sheet-aware viewers', async () => {
    const { table } = await setup();
    const highlights = [
      { id: 'a', anchor: { kind: 'cell-range', range: 'B2', sheet: 'Two' } },
      { id: 'b', anchor: { kind: 'cell-range', range: 'A1' } },
      { id: 'c', anchor: { kind: 'cell-range', range: 'Two!C3' } },
    ] as unknown as LyraHighlight[];
    table.willUpdate(new Map([['highlights', []]]), highlights, null, false);
    expect(table.highlights.map((entry) => entry.highlight.id)).to.deep.equal(['b']);
    table.willUpdate(new Map([['highlights', []]]), highlights, null, true);
    expect(table.highlights.map((entry) => [entry.highlight.id, entry.sheet])).to.deep.equal([['a', 'Two'], ['b', undefined], ['c', 'Two']]);
  });

  it('renders a highlighted cell with a native action that reports its highlight', async () => {
    const { host, table, events } = await setup();
    table.willUpdate(new Map([['highlights', []]]), [{ id: 'h', label: 'note', anchor: { kind: 'cell-range', range: 'A1' } }] as unknown as LyraHighlight[], 'h', false);
    const target = document.createElement('div');
    host.append(target);
    render(table.renderCell('x', 0, table.highlightsForRow(1), 'cell', 'cell', '--_c', 'h', 4), target);
    const cell = target.firstElementChild!;
    expect(cell.getAttribute('part')).to.equal('cell cell-highlight');
    expect(cell.hasAttribute('data-active')).to.equal(true);
    (cell.querySelector('button') as HTMLButtonElement).click();
    expect(events).to.deep.equal(['h']);
    expect((cell as HTMLElement).style.getPropertyValue('--_lr-table-column-divider')).to.equal('');
    render(table.renderCell('y', 3, table.highlightsForRow(1), 'columnheader', 'header-cell', '--_c', null, 4), target);
    expect(target.firstElementChild!.getAttribute('part')).to.equal('header-cell');
    expect((target.firstElementChild as HTMLElement).style.getPropertyValue('--_lr-table-column-divider')).to.equal('0');
  });

  it('formats scalar tabular source cells with locale-aware finite numbers', () => {
    expect(formatTabularSourceCell(null, 'en-US')).to.equal('');
    expect(formatTabularSourceCell(undefined, 'en-US')).to.equal('');
    expect(formatTabularSourceCell(1234.5, 'en-US')).to.equal('1,234.5');
    expect(formatTabularSourceCell(Number.NaN, 'en-US')).to.equal('NaN');
    expect(formatTabularSourceCell(true, 'en-US')).to.equal('true');
  });
});

describe('table viewer shared geometry and highlight chrome', () => {
  type Match = { row: number; col: number };
  const controller = async (repaint: () => void) => {
    const host = Object.assign(await fixture<HTMLElement>(html`<div style="inline-size: 200px"></div>`), { src: '', hasUpdated: true, requestUpdate: () => {}, updateComplete: Promise.resolve(true) });
    return new TableViewerController<Match>(host as never, {
      repaint, emitSearch: () => {}, emitActivate: () => {}, localize: (key) => key, locale: () => 'en',
      schedule: () => {}, load: async () => {}, research: async () => 0, jump: async () => {}, teardown: () => {},
      pageScroll: () => true,
    });
  };

  it('does not repaint on page scroll while a limited column window is unchanged', async () => {
    let repaints = 0;
    const table = await controller(() => { repaints++; });
    expect(table.columnWindow('limited', 500, 3).columns).to.deep.equal([0, 1, 2]);
    repaints = 0;
    const flush = (table as unknown as { flushPageScroll(): void }).flushPageScroll;
    flush();
    flush();
    expect(repaints).to.equal(0);
  });

  it('emits no invalid zero-track grid template for a table without columns', async () => {
    const table = await controller(() => {});
    const window = table.columnWindow('empty', 0);
    expect(window.columns).to.deep.equal([]);
    expect(String(window.style['grid-template-columns'])).to.not.include('repeat(0');
    const probe = await fixture<HTMLElement>(html`<div style="display: grid"></div>`);
    probe.style.setProperty('grid-template-columns', String(window.style['grid-template-columns']));
    expect(probe.style.getPropertyValue('grid-template-columns'), 'the template must be valid CSS').to.not.equal('');
  });

  it('draws the highlighted cell action focus ring inside its clipping cell', async () => {
    const el = await fixture<LyraCsvViewer>(html`<lr-csv-viewer .rows=${[['Name', 'Role'], ['Ada', 'Engineer']]}></lr-csv-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="header-row"]') !== null);
    el.highlights = [{ id: 'h', anchor: { kind: 'cell-range', range: 'A1' }, label: 'First' }];
    await el.updateComplete;
    const action = el.shadowRoot!.querySelector<HTMLElement>('[part="cell-highlight-action"]')!;
    expect(action !== null).to.equal(true);
    await focusByKeyboard(action);
    const style = getComputedStyle(action);
    expect(Number.parseFloat(style.outlineOffset)).to.be.at.most(-Number.parseFloat(style.outlineWidth));
  });

});

