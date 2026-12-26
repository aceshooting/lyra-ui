import '../../../translations/de/data.js';
import '../../../translations/de/shared.js';
import '../../../translations/sv/data.js';
import '../../../translations/sv/shared.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { render } from 'lit';
import '../../lr-table.js';
import type { LyraTable, TableColumn } from '../../lr-table.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

type Row = { id: string; name: string };
const rows: Row[] = [{ id: 'ä', name: 'ä' }, { id: 'z', name: 'z' }];
const columns: TableColumn<Row>[] = [{ key: 'name', label: 'Name', sortable: true, editTrigger: 'double-click', editValue: (row) => row.name, cell: (row) => row.name }];
const rowKey = (row: Row) => row.id;


describe('table live derived rows and responsive bands', () => {
  it('treats removed query and deprecated filter-text as absence and recovers without changing null readback', async () => {
    const element = await fixture<LyraTable<Row>>(html`<lr-table caption="Names" query="z" .rows=${rows} .columns=${columns} .rowKey=${rowKey}></lr-table>`);
    expect(element.shadowRoot!.querySelectorAll('tbody tr[data-row-key]').length).to.equal(1);
    element.removeAttribute('query');
    await element.updateComplete;
    expect(element.query as unknown).to.equal(null);
    expect(element.shadowRoot!.querySelectorAll('tbody tr[data-row-key]').length).to.equal(2);
    element.setAttribute('query', 'z');
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('tbody tr[data-row-key]')?.textContent).to.contain('z');
    element.setAttribute('query', '');
    await element.updateComplete;
    expect(element.query).to.equal('');
    expect(element.shadowRoot!.querySelectorAll('tbody tr[data-row-key]').length).to.equal(2);

    const warnings = await captureDeprecationWarnings(
      [{ tag: 'lr-table', kind: 'property', name: 'filterText' }],
      async () => {
        const legacy = await fixture<LyraTable<Row>>(html`<lr-table caption="Names" filter-text="z" .rows=${rows} .columns=${columns} .rowKey=${rowKey}></lr-table>`);
        expect(legacy.shadowRoot!.querySelectorAll('tbody tr[data-row-key]').length).to.equal(1);
        legacy.removeAttribute('filter-text');
        await legacy.updateComplete;
        expect(legacy.filterText as unknown).to.equal(null);
        expect(legacy.shadowRoot!.querySelectorAll('tbody tr[data-row-key]').length).to.equal(2);
      },
    );
    expect(warnings.length).to.equal(1);
  });

  for (const inherited of [false, true]) {
    it(`refreshes activation and focused page identity after ${inherited ? 'inherited' : 'own'} locale recollation`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`<div lang="de"><lr-table caption="Names"
        .rows=${rows} .columns=${columns} .rowKey=${rowKey} sort-key="name" .pageSize=${1}
      ></lr-table></div>`);
      const element = wrapper.querySelector<LyraTable<Row>>('lr-table')!;
      if (!inherited) element.lang = 'de';
      await element.updateComplete;
      const pagerLabel = () => element.shadowRoot!.querySelector('lr-pagination')?.shadowRoot?.querySelector('nav')?.getAttribute('aria-label');
      await waitUntil(() => pagerLabel() === 'Seitennavigation');
      const displayed = () => element.shadowRoot!.querySelector<HTMLElement>('tbody tr[data-row-key]')!;
      expect(displayed().textContent).to.contain('ä');
      const activated: Row[] = [];
      element.addEventListener('lr-row-activate', (event) => activated.push((event as CustomEvent<{ row: Row }>).detail.row));
      displayed().click();
      expect(activated[0] === rows[0]).to.equal(true);
      displayed().focus();
      (inherited ? wrapper : element).lang = 'sv';
      await waitUntil(() => displayed().textContent?.includes('z') === true);
      await waitUntil(() => pagerLabel() === 'Sidnumrering');
      expect(activated.length).to.equal(1);
      expect(element.shadowRoot!.activeElement?.getAttribute('data-row-key')).to.equal(displayed().getAttribute('data-row-key'));
      await sendKeys({ press: 'Enter' });
      expect(activated[1] === rows[1]).to.equal(true);
      displayed().click();
      expect(activated[2] === rows[1]).to.equal(true);
      const cell = displayed().querySelector<HTMLElement>('[part="cell"]')!;
      cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }));
      await element.updateComplete;
      const editor = cell.querySelector<HTMLInputElement>('[part="cell-editor"]');
      expect(editor?.value).to.equal('z');
      expect(editor?.getAttribute('aria-label')).to.equal('Redigera Name');
      const edits: Row[] = [];
      element.addEventListener('lr-cell-edit', (event) => edits.push((event as CustomEvent<{ row: Row }>).detail.row));
      editor!.value = 'Renamed';
      editor!.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
      expect(edits[0] === rows[1]).to.equal(true);
    });
  }

  // recomputeHiddenPriorityColumns() (table.class.ts) hides a `priority` column only once
  // [part='base']'s measured content actually overflows it -- never at a fixed container width --
  // so, unlike the fixed-breakpoint predecessor this replaced, a fixture needs cells that genuinely
  // overflow at the widths under test, not just a narrow container over trivially short content (a
  // single character per cell never overflows any of these widths, which is why this fixture used
  // to hide columns by width alone and no longer does). `forcedWidthHeaderCell` mirrors
  // table.test.ts's own helper (a `headerCell` always renders, unlike `cell()`, so it gives a
  // deterministic, cross-engine measured width) to force 'medium'/'low' to a real width, so hiding
  // is driven by actual overflow. The forced widths and the three container widths below
  // deliberately match table.test.ts's own already cross-engine-verified priority-column fixtures
  // (300/350px forced, 320/700/1000px containers), re-derived from that overflow rather than the
  // old 900px/640px fixed breakpoints, and independently re-verified identical in Chromium, Firefox
  // and WebKit, in both directions: full-hide at 320px, 'low' only at 700px, neither at 1000px.
  // table.styles.ts's `[data-priority='...']` hide rule matches every th/td/footer-td sharing that
  // value under `[part='base']` uniformly, so header, body and footer must always agree on
  // whichever tiers are actually hidden -- that alignment, not the specific widths, is the
  // contract this test protects.
  function forcedWidthHeaderCell(px: number, label: string) {
    return () => html`<span style="display:inline-block;inline-size:${px}px">${label}</span>`;
  }
  for (const direction of ['ltr', 'rtl']) {
    for (const width of [320, 700, 1000]) {
      it(`aligns footer priorities with header and body at ${width}px in ${direction}`, async () => {
        const priorityColumns: TableColumn<Row>[] = [
          { key: 'high', label: 'high', cell: () => 'high', footer: () => 'Total' },
          { key: 'medium', label: 'medium', priority: 'medium', headerCell: forcedWidthHeaderCell(300, 'medium'), cell: (row) => row.name, footer: () => 'Total' },
          { key: 'low', label: 'low', priority: 'low', headerCell: forcedWidthHeaderCell(350, 'low'), cell: (row) => row.name, footer: () => 'Total' },
        ];
        const element = await fixture<LyraTable<Row>>(html`<lr-table caption="Names"
          style=${`inline-size: ${width}px`} dir=${direction} .rows=${rows} .columns=${priorityColumns}
          .rowKey=${rowKey} .expandedContent=${() => html`Details`}
        ></lr-table>`);
        await waitUntil(() => element.getBoundingClientRect().width === width);
        for (const priority of ['high', 'medium', 'low']) {
          const cells = [...element.shadowRoot!.querySelectorAll<HTMLElement>(`[data-col-key="${priority}"]`)].filter((cell) => cell.matches('th,td'));
          const expected = (priority === 'low' && width < 1000) || (priority === 'medium' && width < 700) ? 'none' : 'table-cell';
          expect(cells.map((cell) => getComputedStyle(cell).display)).to.deep.equal(Array(cells.length).fill(expected));
          expect(cells.some((cell) => cell.getAttribute('part') === 'footer-cell')).to.equal(true);
        }
        expect([...element.shadowRoot!.querySelectorAll<HTMLElement>('tfoot td:not([data-col-key])')].map((cell) => getComputedStyle(cell).display)).to.deep.equal(['table-cell']);
        element.priorityColumnsVisible = true;
        await element.updateComplete;
        expect([...element.shadowRoot!.querySelectorAll<HTMLElement>('th[data-col-key],td[data-col-key]')].every((cell) => getComputedStyle(cell).display === 'table-cell')).to.equal(true);
      });
    }
  }
});

interface ScoreRow {
  id: string;
  name: string;
  score: number;
}

const scoreRows: ScoreRow[] = [
  { id: 'a', name: 'Alpha', score: 30 },
  { id: 'b', name: 'Beta', score: 10 },
  { id: 'c', name: 'Gamma', score: 20 },
];

const scoreColumns: TableColumn<ScoreRow>[] = [
  { key: 'name', label: 'Name', sortable: true, sortValue: (row) => row.name, cell: (row) => row.name },
  {
    key: 'score',
    label: 'Score',
    sortable: true,
    align: 'end',
    sortValue: (row) => row.score,
    cell: (row) => row.score,
  },
];

describe('viewRows / pageRows', () => {
  it('reflect filtering and sorting while ignoring pagination, and pageRows reflects only the current page', async () => {
    const element = await fixture<LyraTable<ScoreRow>>(html`<lr-table
      caption="Scores"
      .rows=${scoreRows}
      .columns=${scoreColumns}
      .rowKey=${(row: ScoreRow) => row.id}
      sort-key="score"
      sort-dir="asc"
      page-size="1"
    ></lr-table>`);
    await element.updateComplete;
    // Sorted ascending by score (10, 20, 30) regardless of pageSize=1.
    expect(element.viewRows.map((row) => row.id)).to.deep.equal(['b', 'c', 'a']);
    expect(element.pageRows.map((row) => row.id)).to.deep.equal(['b']);

    element.page = 2;
    await element.updateComplete;
    expect(element.pageRows.map((row) => row.id)).to.deep.equal(['c']);
    // Pagination never affects viewRows.
    expect(element.viewRows.map((row) => row.id)).to.deep.equal(['b', 'c', 'a']);

    element.query = 'Gamma';
    await element.updateComplete;
    expect(element.viewRows.map((row) => row.id)).to.deep.equal(['c']);
    expect(element.pageRows.map((row) => row.id)).to.deep.equal(['c']);
  });

  it('return frozen defensive copies that cannot corrupt internal state', async () => {
    const element = await fixture<LyraTable<ScoreRow>>(html`<lr-table
      caption="Scores"
      .rows=${scoreRows}
      .columns=${scoreColumns}
      .rowKey=${(row: ScoreRow) => row.id}
    ></lr-table>`);
    await element.updateComplete;

    const view = element.viewRows;
    expect(Object.isFrozen(view)).to.equal(true);
    expect(() => {
      (view as ScoreRow[])[0] = scoreRows[1]!;
    }).to.throw();
    expect(() => {
      (view as unknown as ScoreRow[]).push(scoreRows[0]!);
    }).to.throw();

    const page = element.pageRows;
    expect(Object.isFrozen(page)).to.equal(true);
    expect(() => {
      (page as ScoreRow[])[0] = scoreRows[1]!;
    }).to.throw();

    // The failed mutation attempts above must not have reached the table's own state -- a fresh
    // read still reports the untouched, unsorted (no sortKey set) input order.
    expect(element.viewRows.map((row) => row.id)).to.deep.equal(['a', 'b', 'c']);
    expect(element.pageRows.map((row) => row.id)).to.deep.equal(['a', 'b', 'c']);
    expect(element.rows).to.deep.equal(scoreRows);
  });
});

interface MixedSortRow {
  id: string;
  label: string;
  updated: number;
}

const mixedSortRows: MixedSortRow[] = [
  { id: 'a', label: 'Bravo', updated: 2 },
  { id: 'b', label: 'Alpha', updated: 1 },
];

const mixedSortColumns: TableColumn<MixedSortRow>[] = [
  { key: 'label', label: 'Label', sortable: true, sortValue: (row) => row.label, cell: (row) => row.label },
  {
    key: 'updated',
    label: 'Updated',
    sortable: true,
    // Opts this one numeric column into a descending first activation while every other column
    // (and the element-level default below) stays ascending.
    defaultSortDir: 'desc',
    sortValue: (row) => row.updated,
    cell: (row) => row.updated,
  },
];

describe('columns[].defaultSortDir', () => {
  it('wins over the element-level defaultSortDir the first time the column becomes active', async () => {
    const element = await fixture<LyraTable<MixedSortRow>>(html`<lr-table
      caption="Mixed"
      .rows=${mixedSortRows}
      .columns=${mixedSortColumns}
      .rowKey=${(row: MixedSortRow) => row.id}
      default-sort-dir="asc"
    ></lr-table>`);
    await element.updateComplete;
    const header = element.shadowRoot!.querySelector<HTMLElement>('th[data-col-key="updated"]')!;
    header.click();
    await element.updateComplete;
    expect(element.sortKey).to.equal('updated');
    expect(element.sortDir).to.equal('desc');
  });

  it('falls back to the element-level defaultSortDir for a column that omits its own', async () => {
    const element = await fixture<LyraTable<MixedSortRow>>(html`<lr-table
      caption="Mixed"
      .rows=${mixedSortRows}
      .columns=${mixedSortColumns}
      .rowKey=${(row: MixedSortRow) => row.id}
      default-sort-dir="desc"
    ></lr-table>`);
    await element.updateComplete;
    const header = element.shadowRoot!.querySelector<HTMLElement>('th[data-col-key="label"]')!;
    header.click();
    await element.updateComplete;
    expect(element.sortKey).to.equal('label');
    expect(element.sortDir).to.equal('desc');
  });

  it('leaves repeat-activation toggle behavior on the same column unchanged', async () => {
    const element = await fixture<LyraTable<MixedSortRow>>(html`<lr-table
      caption="Mixed"
      .rows=${mixedSortRows}
      .columns=${mixedSortColumns}
      .rowKey=${(row: MixedSortRow) => row.id}
      default-sort-dir="asc"
    ></lr-table>`);
    await element.updateComplete;
    const header = element.shadowRoot!.querySelector<HTMLElement>('th[data-col-key="updated"]')!;
    header.click();
    await element.updateComplete;
    expect(element.sortDir).to.equal('desc'); // column-level default on first activation
    header.click();
    await element.updateComplete;
    expect(element.sortDir).to.equal('asc'); // plain toggle, ignoring defaultSortDir entirely
    header.click();
    await element.updateComplete;
    expect(element.sortDir).to.equal('desc'); // toggles back
  });
});

const plainInertLabelColumns: TableColumn<Row>[] = [{ key: 'name', label: 'Name', cell: (row) => row.name }];
const priorityInertLabelColumns: TableColumn<Row>[] = [
  { key: 'name', label: 'Name', cell: (row) => row.name },
  { key: 'id', label: 'Id', priority: 'low', cell: (row) => row.id },
];

describe('inert revealColumnsLabel/columnsHideLabel dev warning', () => {
  let originalWarn: typeof console.warn;
  let originalIssuedWarnings: Set<string> | undefined;
  let warnings: unknown[][];
  beforeEach(() => {
    originalWarn = console.warn;
    warnings = [];
    console.warn = (...args: unknown[]) => warnings.push(args);
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    originalIssuedWarnings = runtime.litIssuedWarnings;
    runtime.litIssuedWarnings = new Set();
  });
  afterEach(() => {
    console.warn = originalWarn;
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
    else runtime.litIssuedWarnings = originalIssuedWarnings;
  });

  it('warns once when the labels are set but no column declares priority', async () => {
    const element = await fixture<LyraTable<Row>>(html`<lr-table
      caption="Names"
      reveal-columns-label="Show columns"
      columns-hide-label="Hide columns"
      .rows=${rows}
      .columns=${plainInertLabelColumns}
      .rowKey=${rowKey}
    ></lr-table>`);
    await element.updateComplete;
    expect(warnings.length).to.equal(1);
    expect(String(warnings[0]![0])).to.include('revealColumnsLabel');
    expect(String(warnings[0]![0])).to.include('priority');

    // A later, unrelated render must not repeat the page-bounded warning.
    element.rows = [...rows];
    await element.updateComplete;
    expect(warnings.length).to.equal(1);
  });

  it('does not warn when a priority column exists', async () => {
    const element = await fixture<LyraTable<Row>>(html`<lr-table
      caption="Names"
      reveal-columns-label="Show columns"
      columns-hide-label="Hide columns"
      .rows=${rows}
      .columns=${priorityInertLabelColumns}
      .rowKey=${rowKey}
    ></lr-table>`);
    await element.updateComplete;
    expect(warnings.length).to.equal(0);
  });

  it('does not warn when neither label is set, even with no priority column', async () => {
    const element = await fixture<LyraTable<Row>>(html`<lr-table
      caption="Names"
      .rows=${rows}
      .columns=${plainInertLabelColumns}
      .rowKey=${rowKey}
    ></lr-table>`);
    await element.updateComplete;
    expect(warnings.length).to.equal(0);
  });
});

// Regression: willUpdate()'s persisted priorityColumnsVisible restore used to run with no guard at
// all, so a storage-key mount silently clobbered an explicit priority-columns-visible/
// .priorityColumnsVisible=${true} declaration with stale localStorage state.
//
// Every fixture here declares `priorityInertLabelColumns`, not the file-level `columns`: a
// `storage-key`/`priority-columns-visible` table whose columns declare no `priority` is the exact
// inert configuration the dev diagnostic further down warns about, so the file-level columns would
// make each of these mounts log a warning nobody in this block asserts. A leaked console warning is
// not merely noise -- the strict-console runner wrapper trips once per file, so one leaked here
// disarms the detection for every test after it.
describe('storage-key persistence of priorityColumnsVisible', () => {
  it('keeps an explicitly declared priority-columns-visible over a conflicting persisted value', async () => {
    const key = 'table-priority-columns-explicit-attr';
    localStorage.setItem(`lr-table:${key}`, JSON.stringify({ priorityColumnsVisible: false }));
    try {
      const element = await fixture<LyraTable<Row>>(html`<lr-table
        caption="Names"
        storage-key=${key}
        priority-columns-visible
        .rows=${rows}
        .columns=${priorityInertLabelColumns}
        .rowKey=${rowKey}
      ></lr-table>`);
      expect(element.priorityColumnsVisible).to.equal(true);
    } finally {
      localStorage.removeItem(`lr-table:${key}`);
    }
  });

  it('keeps an explicit .priorityColumnsVisible property binding over a conflicting persisted value', async () => {
    const key = 'table-priority-columns-explicit-prop';
    localStorage.setItem(`lr-table:${key}`, JSON.stringify({ priorityColumnsVisible: false }));
    try {
      const element = await fixture<LyraTable<Row>>(html`<lr-table
        caption="Names"
        storage-key=${key}
        .priorityColumnsVisible=${true}
        .rows=${rows}
        .columns=${priorityInertLabelColumns}
        .rowKey=${rowKey}
      ></lr-table>`);
      expect(element.priorityColumnsVisible).to.equal(true);
    } finally {
      localStorage.removeItem(`lr-table:${key}`);
    }
  });

  /**
   * Regression: the restore was guarded on the property's own current value ("still `false`, so
   * nobody set it"), which cannot see a controlled binding that deliberately assigns the default.
   * A consumer pinning the columns hidden was silently overridden by a stale stored `true`.
   */
  it('keeps an explicit priorityColumnsVisible=false binding over a persisted true', async () => {
    const key = 'table-priority-columns-explicit-false';
    localStorage.setItem(`lr-table:${key}`, JSON.stringify({ priorityColumnsVisible: true }));
    try {
      const element = await fixture<LyraTable<Row>>(html`<lr-table
        caption="Names"
        storage-key=${key}
        .priorityColumnsVisible=${false}
        .rows=${rows}
        .columns=${priorityInertLabelColumns}
        .rowKey=${rowKey}
      ></lr-table>`);
      expect(element.priorityColumnsVisible).to.equal(false);
    } finally {
      localStorage.removeItem(`lr-table:${key}`);
    }
  });

  it('restores a persisted priority-columns-visible when the consumer declares nothing', async () => {
    const key = 'table-priority-columns-restore';
    localStorage.setItem(`lr-table:${key}`, JSON.stringify({ priorityColumnsVisible: true }));
    try {
      const element = await fixture<LyraTable<Row>>(html`<lr-table
        caption="Names"
        storage-key=${key}
        .rows=${rows}
        .columns=${priorityInertLabelColumns}
        .rowKey=${rowKey}
      ></lr-table>`);
      expect(element.priorityColumnsVisible).to.equal(true);
    } finally {
      localStorage.removeItem(`lr-table:${key}`);
    }
  });
});

interface FailedLoadRow {
  id: string;
  name: string;
}

const failedLoadColumns: TableColumn<FailedLoadRow>[] = [{ key: 'name', label: 'Name', cell: (row) => row.name }];
const failedLoadRowKey = (row: FailedLoadRow) => row.id;

function manyFailedLoadRows(count: number): FailedLoadRow[] {
  return Array.from({ length: count }, (_, index) => ({ id: String(index), name: `Row ${index}` }));
}

function assertiveSinkTexts(doc: Document = document): string[] {
  const sink = doc.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`);
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

// `error` mirrors the built-in empty state's shape (see AGENTS.md's i18n testing convention and
// the `empty` slot's own coverage in table.test.ts) but must keep the surrounding <thead>, filter,
// and pagination chrome mounted rather than replacing them -- that is the whole point of the
// feature request this covers.
describe('error state', () => {
  it('renders the error row in the body while keeping header, filter, and pagination chrome mounted', async () => {
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      filterable
      page-size="2"
      error
      .rows=${manyFailedLoadRows(10)}
      .columns=${failedLoadColumns}
      .rowKey=${failedLoadRowKey}
    ></lr-table>`);
    await element.updateComplete;

    expect(element.shadowRoot!.querySelector('[part="base"]')).to.exist;
    expect(element.shadowRoot!.querySelector('thead')).to.exist;
    expect(element.shadowRoot!.querySelector('[part="filter"]')).to.exist;
    expect(element.shadowRoot!.querySelector('lr-pagination')).to.exist;

    const errorRows = element.shadowRoot!.querySelectorAll('[part="error-row"]');
    expect(errorRows.length).to.equal(1);
    expect(element.shadowRoot!.querySelectorAll('tbody tr[data-row-key]').length).to.equal(0);
    const cell = errorRows[0]!.querySelector('[part="error-cell"]')!;
    expect(cell.getAttribute('colspan')).to.equal('1');
    expect(cell.querySelector('lr-empty[part="error"]')).to.exist;
    expect(cell.querySelector('[part="retry-button"]')).to.exist;
  });

  it('keeps the surrounding chrome mounted even in the non-filterable/no-rows shape that otherwise fully replaces it', async () => {
    // Without `error`, this exact shape (non-filterable, zero rows) is the one branch that returns
    // the built-in `<lr-empty>` as the shadow root's own root, with no [part="base"]/<thead> at
    // all -- precisely the "lose the header, pagination and filter context" complaint this feature
    // fixes.
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      error
      .rows=${[]}
      .columns=${failedLoadColumns}
      .rowKey=${failedLoadRowKey}
    ></lr-table>`);
    await element.updateComplete;

    expect(element.shadowRoot!.querySelector('[part="base"]')).to.exist;
    expect(element.shadowRoot!.querySelector('thead')).to.exist;
    expect(element.shadowRoot!.querySelector('[part="error-row"]')).to.exist;
  });

  it('shows the failed-load state, not the no-columns configuration message, when the load that would have supplied the columns is what failed', async () => {
    // The real shape of a cold load failure: the fetch that would have supplied both columns and
    // rows rejected, so `columns` is still empty. Reporting that as a *configuration* problem
    // blames the consumer for a network error and, worse, hides the retry affordance -- the one
    // control that recovers from it. `error` is documented to beat every empty branch including
    // "no columns", and that ordering only matters in exactly this case.
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      error
      .rows=${[]}
      .columns=${[]}
      .rowKey=${failedLoadRowKey}
    ></lr-table>`);
    await element.updateComplete;

    const noColumns = element.shadowRoot!.querySelector('lr-empty[part="empty"]');
    expect(noColumns == null, 'the no-columns configuration message must not win over `error`').to.equal(true);
    const failed = element.shadowRoot!.querySelector('lr-empty[part="error"]');
    expect(failed != null, 'expected the built-in failed-load state').to.equal(true);
    expect(failed!.querySelector('[part="retry-button"]') != null, 'expected the retry affordance').to.equal(true);
  });

  it('lets the error slot override the built-in failed-load content', async () => {
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      error
      .rows=${manyFailedLoadRows(2)}
      .columns=${failedLoadColumns}
      .rowKey=${failedLoadRowKey}
    ><div slot="error">Custom failure UI</div></lr-table>`);
    await element.updateComplete;

    const slot = element.shadowRoot!.querySelector('slot[name="error"]') as HTMLSlotElement;
    expect(slot != null, 'expected an `error` slot while `error` is set').to.equal(true);
    expect(slot.assignedElements().map((node) => node.textContent)).to.deep.equal(['Custom failure UI']);
    // Slotted content replaces the fallback: the built-in <lr-empty> generates no boxes.
    const builtIn = element.shadowRoot!.querySelector('[part~="error"]') as HTMLElement;
    expect(builtIn.getClientRects().length).to.equal(0);
  });

  it('emits a cancelable lr-retry-request and only clears `error` when the default action runs', async () => {
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      error
      .rows=${manyFailedLoadRows(2)}
      .columns=${failedLoadColumns}
      .rowKey=${failedLoadRowKey}
    ></lr-table>`);
    await element.updateComplete;
    const retryButton = element.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!;

    let received: CustomEvent | undefined;
    const vetoListener = (event: Event): void => {
      received = event as CustomEvent;
      event.preventDefault();
    };
    element.addEventListener('lr-retry-request', vetoListener);
    retryButton.click();
    expect(received?.cancelable).to.equal(true);
    expect(received?.defaultPrevented).to.equal(true);
    expect(element.error, 'a vetoed retry must not clear error').to.equal(true);
    element.removeEventListener('lr-retry-request', vetoListener);

    retryButton.click();
    expect(element.error, 'the default action clears error').to.equal(false);
  });

  it('lets `loading` take precedence over `error`', async () => {
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      loading
      error
      .rows=${manyFailedLoadRows(2)}
      .columns=${failedLoadColumns}
      .rowKey=${failedLoadRowKey}
    ></lr-table>`);
    await element.updateComplete;

    expect(element.shadowRoot!.querySelector('[part="loading"] lr-spinner')).to.exist;
    expect(
      element.shadowRoot!.querySelector('[part="error-row"]') === null,
      'error-row should not render while loading takes precedence'
    ).to.be.true;
    expect(
      element.shadowRoot!.querySelector('lr-empty[part="error"]') === null,
      'the error empty-state should not render while loading takes precedence'
    ).to.be.true;
  });

  it('lets `error` take precedence over the no-rows empty branch', async () => {
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      error
      .rows=${[]}
      .columns=${failedLoadColumns}
      .rowKey=${failedLoadRowKey}
    ></lr-table>`);
    await element.updateComplete;

    expect(element.shadowRoot!.querySelector('[part="error-row"]')).to.exist;
    expect(
      element.shadowRoot!.querySelector('lr-empty[part="empty"]') === null,
      'the no-rows empty branch should not render while error takes precedence'
    ).to.be.true;
  });

  it('spans the error row colspan across the expand-toggle and row-total structural columns too', async () => {
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      error
      .rows=${manyFailedLoadRows(2)}
      .columns=${failedLoadColumns}
      .rowKey=${failedLoadRowKey}
      .expandedContent=${() => html`Details`}
      .rowTotal=${() => 1}
    ></lr-table>`);
    await element.updateComplete;

    const cell = element.shadowRoot!.querySelector('[part="error-cell"]')!;
    expect(cell.getAttribute('colspan')).to.equal('3');
  });

  it("forwards the error lr-empty's inner parts through error-prefixed exportparts", async () => {
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      error
      .rows=${manyFailedLoadRows(2)}
      .columns=${failedLoadColumns}
      .rowKey=${failedLoadRowKey}
    ></lr-table>`);
    await element.updateComplete;

    const exported = element.shadowRoot!.querySelector('[part~="error"]')!.getAttribute('exportparts') ?? '';
    expect(exported).to.contain('base:error-base');
    expect(exported).to.contain('icon:error-icon');
    expect(exported).to.contain('heading:error-heading');
    expect(exported).to.contain('description:error-description');
    expect(exported).to.contain('actions:error-actions');
  });

  it('lets `errorHeading`/`errorDescription` override the built-in copy verbatim', async () => {
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      error
      error-heading="Network unavailable"
      error-description="Check your connection and retry."
      .rows=${manyFailedLoadRows(2)}
      .columns=${failedLoadColumns}
      .rowKey=${failedLoadRowKey}
    ></lr-table>`);
    await element.updateComplete;

    const empty = element.shadowRoot!.querySelector('lr-empty[part="error"]')!;
    expect(empty.getAttribute('heading')).to.equal('Network unavailable');
    expect(empty.getAttribute('description')).to.equal('Check your connection and retry.');
  });

  // Depends on the GENERATED DEFAULT-STRING SLICE in table.class.ts importing `tableLoadFailed`
  // and `retry` -- until that regeneration lands, these two assertions read the raw key names
  // instead of the English text (see resolveLyraString()'s `key` terminal fallback).
  it('renders the built-in English fallback heading and retry label with no locale registered', async () => {
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      error
      .rows=${manyFailedLoadRows(2)}
      .columns=${failedLoadColumns}
      .rowKey=${failedLoadRowKey}
    ></lr-table>`);
    await element.updateComplete;

    const empty = element.shadowRoot!.querySelector('lr-empty[part="error"]')!;
    expect(empty.getAttribute('heading')).to.equal('Could not load data');
    const retryButton = element.shadowRoot!.querySelector('[part="retry-button"]')!;
    expect(retryButton.textContent!.trim()).to.equal('Retry');
  });

  it('reaches the DOM through a `.strings` override for the failed-load heading and retry label', async () => {
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      error
      .strings=${{ tableLoadFailed: 'Échec du chargement', retry: 'Réessayer' }}
      .rows=${manyFailedLoadRows(2)}
      .columns=${failedLoadColumns}
      .rowKey=${failedLoadRowKey}
    ></lr-table>`);
    await element.updateComplete;

    const empty = element.shadowRoot!.querySelector('lr-empty[part="error"]')!;
    expect(empty.getAttribute('heading')).to.equal('Échec du chargement');
    const retryButton = element.shadowRoot!.querySelector('[part="retry-button"]')!;
    expect(retryButton.textContent!.trim()).to.equal('Réessayer');
  });

  // Same dependency as the English-fallback test above: silent until the slice import includes
  // `tableLoadFailed`.
  it('announces a post-mount error transition on the assertive sink, staying silent on first mount', async () => {
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      error
      .rows=${manyFailedLoadRows(2)}
      .columns=${failedLoadColumns}
      .rowKey=${failedLoadRowKey}
    ></lr-table>`);
    await element.updateComplete;
    expect(assertiveSinkTexts(), 'declarative error state must stay silent on first mount').to.deep.equal([]);

    element.error = false;
    await element.updateComplete;
    element.error = true;
    await element.updateComplete;
    expect(assertiveSinkTexts()).to.deep.equal(['Could not load data']);
  });

  it('announces the failed-load state it mounts with once `announce` opts in', async () => {
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      error
      announce
      error-heading="Could not load rows"
      .rows=${manyFailedLoadRows(2)}
      .columns=${failedLoadColumns}
      .rowKey=${failedLoadRowKey}
    ></lr-table>`);
    await element.updateComplete;

    expect(element.announce).to.equal(true);
    expect(
      assertiveSinkTexts(),
      'an opted-in table created to report a failure speaks the caller-supplied heading at mount'
    ).to.deep.equal(['Could not load rows']);

    // The later transition path still works, and still routes through the same sink.
    element.error = false;
    await element.updateComplete;
    element.error = true;
    await element.updateComplete;
    expect(assertiveSinkTexts()).to.deep.equal(['Could not load rows', 'Could not load rows']);
  });

  it('keeps `announce` inert when the table mounts without `error`, and never replays it on reconnect', async () => {
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      announce
      error-heading="Could not load rows"
      .rows=${manyFailedLoadRows(2)}
      .columns=${failedLoadColumns}
      .rowKey=${failedLoadRowKey}
    ></lr-table>`);
    await element.updateComplete;
    expect(assertiveSinkTexts(), 'no error at mount means nothing to announce').to.deep.equal([]);

    const parent = element.parentNode!;
    element.remove();
    parent.appendChild(element);
    element.error = true;
    await element.updateComplete;
    expect(
      assertiveSinkTexts(),
      'a reconnected table announces the real transition once, not a replayed mount state'
    ).to.deep.equal(['Could not load rows']);
  });

  it('leaves the composed error `lr-empty` unannounced so the failure is spoken once', async () => {
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      error
      announce
      error-heading="Could not load rows"
      error-description="Retry in a moment."
      .rows=${manyFailedLoadRows(2)}
      .columns=${failedLoadColumns}
      .rowKey=${failedLoadRowKey}
    ></lr-table>`);
    await element.updateComplete;
    const composedEmpty = element.shadowRoot!.querySelector(
      'lr-empty[part="error"]'
    ) as HTMLElement & { updateComplete: Promise<unknown> };
    await composedEmpty.updateComplete;
    await Promise.resolve();
    await Promise.resolve();

    expect(
      composedEmpty.hasAttribute('announce'),
      'forwarding announce to the composed empty state would double-speak the failure'
    ).to.equal(false);
    expect(assertiveSinkTexts()).to.deep.equal(['Could not load rows']);
    const politeSink = document.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
    );
    expect(politeSink === null ? 0 : politeSink.childElementCount).to.equal(0);
  });

  it('is accessible in the error state', async () => {
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      error
      .rows=${manyFailedLoadRows(2)}
      .columns=${failedLoadColumns}
      .rowKey=${failedLoadRowKey}
    ></lr-table>`);
    await element.updateComplete;
    await expect(element).to.be.accessible();
  });

  it('lets `error` take precedence over the filterable no-rows empty branch too', async () => {
    // Distinct from the non-filterable "no-rows empty branch" test above: `filterable` routes
    // through render()'s later `tableContent` ternary (inside the full grid shell) rather than the
    // earlier whole-component-replacing empty branch, so it exercises a separate `!this.error`
    // guard than the one already covered.
    const element = await fixture<LyraTable<FailedLoadRow>>(html`<lr-table
      caption="Rows"
      filterable
      error
      .rows=${[]}
      .columns=${failedLoadColumns}
      .rowKey=${failedLoadRowKey}
    ></lr-table>`);
    await element.updateComplete;

    expect(element.shadowRoot!.querySelector('[part="base"]')).to.exist;
    expect(element.shadowRoot!.querySelector('thead')).to.exist;
    expect(element.shadowRoot!.querySelector('[part="filter"]')).to.exist;
    expect(element.shadowRoot!.querySelector('[part="error-row"]')).to.exist;
    expect(
      element.shadowRoot!.querySelector('lr-empty[part="empty"]') === null,
      'the filterable no-rows empty branch should not render while error takes precedence'
    ).to.be.true;
  });
});

describe('inert priority-column configuration dev warning and public toggle availability', () => {
  let originalWarn: typeof console.warn;
  let originalIssuedWarnings: Set<string> | undefined;
  let warnings: unknown[][];
  beforeEach(() => {
    originalWarn = console.warn;
    warnings = [];
    console.warn = (...args: unknown[]) => warnings.push(args);
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    originalIssuedWarnings = runtime.litIssuedWarnings;
    runtime.litIssuedWarnings = new Set();
  });
  afterEach(() => {
    console.warn = originalWarn;
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
    else runtime.litIssuedWarnings = originalIssuedWarnings;
  });

  it('warns when storage-key is set but no column declares priority', async () => {
    const key = 'table-inert-storage-key';
    const element = await fixture<LyraTable<Row>>(html`<lr-table
      caption="Names"
      storage-key=${key}
      .rows=${rows}
      .columns=${plainInertLabelColumns}
      .rowKey=${rowKey}
    ></lr-table>`);
    await element.updateComplete;
    localStorage.removeItem(`lr-table:${key}`);

    expect(warnings.length).to.equal(1);
    expect(String(warnings[0]![0])).to.include('storageKey');
    expect(String(warnings[0]![0])).to.include('priority');
  });

  it('warns when priority-columns-visible is declared but no column declares priority', async () => {
    const element = await fixture<LyraTable<Row>>(html`<lr-table
      caption="Names"
      priority-columns-visible
      .rows=${rows}
      .columns=${plainInertLabelColumns}
      .rowKey=${rowKey}
    ></lr-table>`);
    await element.updateComplete;

    expect(warnings.length).to.equal(1);
    expect(String(warnings[0]![0])).to.include('priorityColumnsVisible');
  });

  it('does not warn for either member once a priority column exists', async () => {
    const key = 'table-inert-storage-key-priority';
    const element = await fixture<LyraTable<Row>>(html`<lr-table
      caption="Names"
      storage-key=${key}
      priority-columns-visible
      .rows=${rows}
      .columns=${priorityInertLabelColumns}
      .rowKey=${rowKey}
    ></lr-table>`);
    await element.updateComplete;
    localStorage.removeItem(`lr-table:${key}`);

    expect(warnings.length).to.equal(0);
  });

  it('exposes priorityColumnsToggleAvailable as a public read-only counterpart of the rendered toggle', async () => {
    const element = await fixture<LyraTable<Row>>(html`<lr-table
      caption="Names"
      style="display: block; width: 300px;"
      .rows=${rows}
      .columns=${plainInertLabelColumns}
      .rowKey=${rowKey}
    ></lr-table>`);
    await element.updateComplete;
    expect(element.priorityColumnsToggleAvailable).to.equal(false);

    // priorityInertLabelColumns' single-character content never overflows 300px, so
    // priorityColumnsToggleAvailable (like every priority-column hide) is now measured-overflow
    // driven, not width-driven -- a local column set with a forced measured width (mirroring
    // table.test.ts's own `forcedWidthHeaderCell` helper: a `headerCell` always renders, unlike
    // `cell()`, giving a deterministic, cross-engine measured width) is needed to actually
    // exercise the toggle becoming available.
    const overflowingPriorityColumns: TableColumn<Row>[] = [
      { key: 'name', label: 'Name', cell: (row) => row.name },
      {
        key: 'id',
        label: 'Id',
        priority: 'low',
        headerCell: () => html`<span style="display:inline-block;inline-size:350px">Id</span>`,
        cell: (row) => row.id,
      },
    ];
    element.columns = overflowingPriorityColumns;
    await waitUntil(() => element.priorityColumnsToggleAvailable === true, 'toggle never became available');
    expect(
      element.shadowRoot!.querySelector('[part="reveal-columns-button"]') !== null,
      'the reveal button renders exactly while priorityColumnsToggleAvailable is true'
    ).to.equal(true);

    // Read-only: an assignment attempt must not flip the derived state.
    expect(() => {
      (element as unknown as { priorityColumnsToggleAvailable: boolean }).priorityColumnsToggleAvailable = false;
    }).to.throw();
    expect(element.priorityColumnsToggleAvailable).to.equal(true);
  });
});

describe('table collection rebinding', () => {
  it('ignores a parent re-render that rebinds the same rows, columns and key sets', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const selected = new Set(['z']);
    const expanded = new Set<string>();
    const template = () => html`<lr-table caption="Names" selection-mode="multiple" .rows=${rows}
      .columns=${columns} .rowKey=${rowKey} .selectedRowKeys=${selected} .expandedRowKeys=${expanded}></lr-table>`;
    render(template(), container);
    const element = container.querySelector('lr-table') as LyraTable<Row>;
    // Let measurement-driven follow-up renders settle first.
    for (let frame = 0; frame < 3; frame += 1) {
      await element.updateComplete;
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    expect(element.isUpdatePending, 'settled before the rebind').to.equal(false);
    render(template(), container);
    expect(element.isUpdatePending).to.equal(false);
    container.remove();
  });
});

describe('table row budget', () => {
  it('reports rows beyond the 10,000-row snapshot through rowsTruncated', async () => {
    const many: Row[] = Array.from({ length: 10_002 }, (_, index) => ({ id: `r${index}`, name: `Row ${index}` }));
    const element = await fixture<LyraTable<Row>>(html`<lr-table caption="Many" .rows=${many} .columns=${columns} .rowKey=${rowKey}></lr-table>`);
    expect(element.rows.length).to.equal(10_000);
    expect(element.rowsTruncated).to.equal(true);
    expect(element.shadowRoot!.querySelector('[part="row-limit"]')?.textContent?.trim()).to.equal(
      'Only the first 10,000 rows are shown.',
    );
    element.strings = { tableRowLimit: 'Showing {count} rows only.' };
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('[part="row-limit"]')?.textContent?.trim()).to.equal(
      'Showing 10,000 rows only.',
    );
    element.rows = many.slice(0, 5);
    expect(element.rowsTruncated).to.equal(false);
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('[part="row-limit"]') === null).to.equal(true);
  });
});

describe('table row budget wording', () => {
  it('chooses the row wording from the numeric retained count', async () => {
    const element = await fixture<LyraTable<Row>>(html`<lr-table caption="Few" max-rows="1"
      .rows=${[{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]} .columns=${columns} .rowKey=${rowKey}></lr-table>`);
    const notice = () => element.shadowRoot!.querySelector('[part="row-limit"]')?.textContent?.trim();
    expect(notice()).to.equal('Only the first 1 row is shown.');
    element.maxRows = 2;
    element.rows = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
    await element.updateComplete;
    expect(notice()).to.equal('Only the first 2 rows are shown.');
  });
});

describe('table modified arrows', () => {
  it('leaves Alt+Arrow on a row to the browser', async () => {
    const element = await fixture<LyraTable<Row>>(html`<lr-table caption="Names" .rows=${rows} .columns=${columns} .rowKey=${rowKey}></lr-table>`);
    const row = element.shadowRoot!.querySelector<HTMLElement>('tbody tr[data-row-key]')!;
    row.focus();
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, composed: true, cancelable: true });
    row.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(false);
  });
});

describe('table filtered to zero rows', () => {
  it('says "No matches" when rows exist but the filter excludes them all, and "No data" when empty', async () => {
    const element = await fixture<LyraTable<Row>>(html`<lr-table caption="Names" filterable query="nothing-matches"
      .rows=${rows} .columns=${columns} .rowKey=${rowKey}></lr-table>`);
    const heading = () => element.shadowRoot!.querySelector('lr-empty')?.getAttribute('heading');
    expect(heading()).to.equal('No matches');
    element.rows = [];
    await element.updateComplete;
    expect(heading()).to.equal('No data');
  });
});

describe('table render-time derived work', () => {
  it('does not recompute the heat domain or re-validate unchanged cell styles on a focus-move render', async () => {
    type Scored = { id: string; name: string; score: number };
    const scored: Scored[] = Array.from({ length: 200 }, (_, index) => ({ id: `s${index}`, name: `Row ${index}`, score: index }));
    let heatReads = 0;
    const heatColumns: TableColumn<Scored>[] = [
      { key: 'name', label: 'Name', cell: (row) => row.name, cellStyle: () => ({ fontWeight: '600' }) },
      { key: 'score', label: 'Score', cell: (row) => row.score, heatValue: (row) => { heatReads += 1; return row.score; } },
    ];
    const originalSupports = CSS.supports;
    let supportsCalls = 0;
    CSS.supports = ((...args: [string, string?]) => {
      supportsCalls += 1;
      return (originalSupports as (...values: [string, string?]) => boolean).apply(CSS, args);
    }) as typeof CSS.supports;
    try {
      const element = await fixture<LyraTable<Scored>>(html`<lr-table caption="Scores" page-size="50" .rows=${scored}
        .columns=${heatColumns} .rowKey=${(row: Scored) => row.id}></lr-table>`);
      const firstRow = element.shadowRoot!.querySelector<HTMLElement>('tbody tr[data-row-key]')!;
      firstRow.focus();
      await element.updateComplete;
      heatReads = 0;
      supportsCalls = 0;
      firstRow.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
      await element.updateComplete;
      // Only the rendered page's own tint reads remain: 50 rows, not 200 domain reads on top.
      expect(heatReads).to.be.at.most(50);
      expect(supportsCalls).to.equal(0);
    } finally {
      CSS.supports = originalSupports;
    }
  });
});

describe('table structure and boundary hardening', () => {
  type Scored = { id: string; name: string; score: number };
  const scored: Scored[] = [{ id: 'a', name: 'Alpha', score: 1 }, { id: 'b', name: 'Beta', score: 5 }, { id: 'c', name: 'Gamma', score: 9 }];
  const scoredKey = (row: Scored) => row.id;

  it('keeps explicit grid roles on every row and cell while stacked', async () => {
    const stackColumns: TableColumn<Scored>[] = [
      { key: 'name', label: 'Name', cell: (row) => row.name, footer: () => 'Total' },
      { key: 'score', label: 'Score', cell: (row) => row.score, footer: (all) => all.length },
    ];
    const element = await fixture<LyraTable<Scored>>(html`<lr-table caption="Scores" stack="always" .rows=${scored}
      .columns=${stackColumns} .rowKey=${scoredKey} .rowTotal=${(row: Scored) => row.score}
      .grandTotal=${() => 15} .expandedContent=${(row: Scored) => row.name}></lr-table>`);
    const missingRoles = (): string[] => {
      const table = element.shadowRoot!.querySelector('[part="table"]')!;
      const rowParts = [...table.querySelectorAll('tr')].filter((row) => row.getAttribute('role') !== 'row')
        .map((row) => `row:${row.getAttribute('part')}`);
      const cellParts = [...table.querySelectorAll('td, th')]
        .filter((cell) => !['gridcell', 'columnheader', 'rowheader'].includes(cell.getAttribute('role') ?? ''))
        .map((cell) => `cell:${cell.getAttribute('part')}`);
      return [...rowParts, ...cellParts];
    };
    expect(element.shadowRoot!.querySelectorAll('tfoot td').length).to.be.greaterThan(0);
    expect(missingRoles()).to.deep.equal([]);
    const headerRoles = [...element.shadowRoot!.querySelectorAll('thead th')].map((cell) => cell.getAttribute('role'));
    expect(new Set(headerRoles)).to.deep.equal(new Set(['columnheader']));
    element.loadingAppearance = 'skeleton';
    element.loading = true;
    await element.updateComplete;
    expect(element.shadowRoot!.querySelectorAll('[data-skeleton-row]').length).to.be.greaterThan(0);
    expect(missingRoles()).to.deep.equal([]);
  });

  it('re-admits rows from a revoked source when maxRows changes instead of throwing', async () => {
    const element = await fixture<LyraTable<Scored>>(html`<lr-table caption="Scores" .columns=${[{ key: 'name', label: 'Name', cell: (row: Scored) => row.name }]}></lr-table>`);
    const { proxy, revoke } = Proxy.revocable([...scored], {});
    element.rows = proxy;
    revoke();
    let thrown = '';
    try {
      element.maxRows = 2;
    } catch (error) {
      thrown = String(error);
    }
    await element.updateComplete;
    expect(thrown).to.equal('');
    expect(element.rows.length).to.equal(2);
    expect(element.shadowRoot!.querySelectorAll('tbody tr[data-row-key]').length).to.equal(2);
  });

  it('omits non-finite numeric row identities and selection keys', async () => {
    type Keyed = { id: number; name: string };
    const keyed: Keyed[] = [{ id: Number.NaN, name: 'nan' }, { id: Number.POSITIVE_INFINITY, name: 'inf' }, { id: 1, name: 'one' }];
    const element = await fixture<LyraTable<Keyed>>(html`<lr-table caption="Keys" selection-mode="multiple"
      .columns=${[{ key: 'name', label: 'Name', cell: (row: Keyed) => row.name }]} .rows=${keyed}
      .rowKey=${(row: Keyed) => row.id}></lr-table>`);
    element.selectedRowKeys = new Set([Number.NaN, Number.NEGATIVE_INFINITY, 1]);
    await element.updateComplete;
    const rendered = [...element.shadowRoot!.querySelectorAll<HTMLElement>('tbody tr[data-row-key]')].map((row) => row.dataset['rowKey']);
    expect(rendered).to.deep.equal(['number:1']);
    expect([...element.selectedRowKeys]).to.deep.equal([1]);
  });

  it('does not overwrite measured sticky offsets after disconnecting mid-update', async () => {
    const stickyColumns: TableColumn<Scored>[] = [
      { key: 'name', label: 'Name', sticky: 'start', width: '120px', cell: (row) => row.name },
      { key: 'score', label: 'Score', sticky: 'start', width: '80px', cell: (row) => row.score },
    ];
    const element = await fixture<LyraTable<Scored>>(html`<lr-table caption="Scores" .rows=${scored}
      .columns=${stickyColumns} .rowKey=${scoredKey}></lr-table>`);
    const header = () => element.shadowRoot!.querySelector<HTMLElement>('th[data-col-key="score"]')!;
    await waitUntil(() => header().style.getPropertyValue('--lr-table-sticky-offset') !== '');
    const measured = header().style.getPropertyValue('--lr-table-sticky-offset');
    expect(measured).to.not.equal('0px');
    element.addController({ hostUpdated: () => { if (element.isConnected) element.remove(); } });
    element.caption = 'Scores again';
    await element.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(header().style.getPropertyValue('--lr-table-sticky-offset')).to.equal(measured);
  });

  it('pins the footer and group-footer cells of a sticky column with its header', async () => {
    const stickyColumns: TableColumn<Scored>[] = [
      { key: 'name', label: 'Name', sticky: 'start', width: '160px', cell: (row) => row.name, footer: () => 'Total' },
      ...Array.from({ length: 6 }, (_, index): TableColumn<Scored> => ({ key: `s${index}`, label: `S${index}`, width: '160px', cell: (row) => row.score, footer: () => 'x' })),
    ];
    const element = await fixture<LyraTable<Scored>>(html`<lr-table caption="Scores" style="inline-size: 20rem" .rows=${scored}
      .columns=${stickyColumns} .rowKey=${scoredKey} .groupBy=${(row: Scored) => row.id} .groupFooter=${true}></lr-table>`);
    const footer = element.shadowRoot!.querySelector<HTMLElement>('[part="footer-cell"][data-col-key="name"]')!;
    const groupFooter = element.shadowRoot!.querySelector<HTMLElement>('[part="group-footer-cell"][data-col-key="name"]')!;
    expect([getComputedStyle(footer).position, getComputedStyle(groupFooter).position]).to.deep.equal(['sticky', 'sticky']);
    const base = element.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    base.scrollLeft = 200;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const header = element.shadowRoot!.querySelector<HTMLElement>('th[data-col-key="name"]')!;
    expect(Math.round(footer.getBoundingClientRect().left)).to.equal(Math.round(header.getBoundingClientRect().left));
    expect(Math.round(groupFooter.getBoundingClientRect().left)).to.equal(Math.round(header.getBoundingClientRect().left));
  });

  it('hides column resize handles while stacked', async () => {
    const element = await fixture<LyraTable<Scored>>(html`<lr-table caption="Scores" stack="always" .rows=${scored}
      .columns=${[{ key: 'name', label: 'Name', sticky: 'start', resizable: true, cell: (row: Scored) => row.name }]}
      .rowKey=${scoredKey}></lr-table>`);
    const handle = element.shadowRoot!.querySelector<HTMLElement>('[part="resize-handle"]')!;
    expect(getComputedStyle(handle).display).to.equal('none');
    element.stack = 'never';
    await element.updateComplete;
    expect(getComputedStyle(handle).display).to.not.equal('none');
  });

  it('drops the editable-cell and filter-clear transitions under forced colors', async () => {
    await setForcedColors('active');
    try {
      const element = await fixture<LyraTable<Row>>(html`<lr-table caption="Names" filterable query="z"
        .rows=${rows} .columns=${columns} .rowKey=${rowKey}></lr-table>`);
      if (!matchMedia('(forced-colors: active)').matches) return;
      const cell = element.shadowRoot!.querySelector<HTMLElement>('[part="cell"][data-editable]')!;
      const clear = element.shadowRoot!.querySelector<HTMLElement>('[part="filter-clear"]')!;
      expect([getComputedStyle(cell).transitionProperty, getComputedStyle(clear).transitionProperty]).to.deep.equal(['none', 'none']);
    } finally {
      await setForcedColors('none');
    }
  });

  it('falls back to the data domain for a non-finite heat bound and survives a throwing heatValue', async () => {
    const heatColumns: TableColumn<Scored>[] = [
      { key: 'name', label: 'Name', cell: (row) => row.name },
      {
        key: 'score', label: 'Score', cell: (row) => row.score,
        heatValue: (row) => { if (row.id === 'b') throw new Error('bad heat'); return row.score; },
      },
    ];
    const element = await fixture<LyraTable<Scored>>(html`<lr-table caption="Scores" .rows=${scored}
      .columns=${heatColumns} .rowKey=${scoredKey} .heatTintScale=${{ min: Number.NaN, max: 9 }}></lr-table>`);
    const shares = [...element.shadowRoot!.querySelectorAll<HTMLElement>('td[data-col-key="score"]')]
      .map((cell) => cell.style.getPropertyValue('--lr-table-heat-t'));
    expect(shares).to.deep.equal(['0.00%', '', '100.00%']);
  });
});
