import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html, render } from 'lit';
import type { LyraTable, TableColumn } from './table.class.js';
import { narrowStoryFrames } from '../../../../../../.storybook/narrow-story.js';
import '../../../density.css';

interface DemoRow {
  id: string;
  name: string;
  score: number;
}

const rows: DemoRow[] = [
  { id: 'a', name: 'Alpha', score: 92 },
  { id: 'b', name: 'Beta', score: 81 },
  { id: 'c', name: 'Gamma', score: 76 },
];

const columns: TableColumn<DemoRow>[] = [
  { key: 'name', label: 'Name', sortable: true, cell: (r) => r.name },
  { key: 'score', label: 'Score', sortable: true, align: 'end', cell: (r) => r.score },
];

const meta: Meta = {
  title: 'Table',
  component: 'lr-table',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A bounded sort/select-aware grid. Column inspection stops after the first 10,000 source positions; columns are capped at 10,000 source positions; rows, selected keys, and expanded keys are detached at assignment and capped by maxRows (10,000 by default, up to 100,000). Set maxRows before supplying rows, or reassign a new row collection after changing the cap. A localized `row-limit` notice appears when assigned rows exceed that cap. Malformed and whitespace-only controlled keys are omitted while valid off-page keys remain available for server pagination. Key properties accept any iterable and read as frozen arrays, and consumers reassign collections after changes. Unique nonempty column and row keys are first-wins before render, counts, focus, actions, and events. A bare table projects at most 100 rows per page; sortable headers emit a cancelable lr-sort-request followed by lr-sort only when accepted. Built-in filter/loading/empty/error/more/column-toggle copy localizes only while its optional override is omitted; supplied strings, including empty strings, render verbatim. `error` reports a failed load without discarding grid context — the header, filter, and pagination chrome stay mounted, unlike the no-rows empty states; `loading` beats `error` beats every empty branch.',
      },
    },
  },
};

export const PersistentSortIndicators: StoryObj = {
  render: () => html`<lr-table aria-label="Sortable results" sort-indicators="all"
    .columns=${columns} .rows=${rows}></lr-table>`,
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`<lr-table .columns=${columns} .rows=${rows}></lr-table>`,
};

export const RowMinimumAndDensity: Story = {
  render: () => html`
    <div data-lr-theme-scope style="display: grid; gap: 1rem; --lr-theme-table-row-height: 3rem">
      ${(['compact', 'comfortable', 'touch'] as const).map(density => html`
        <section data-lr-density=${density}>
          <h3>${density}</h3>
          <lr-table aria-label=${`${density} rows`} .columns=${columns} .rows=${rows}></lr-table>
        </section>
      `)}
    </div>
  `,
};

/** The opt-in theme-level scrollbar hooks retheme the base scrollport, plus every other internal
 *  scroll container in the library, from one declaration on an ancestor. */
export const ThemedScrollbar: Story = {
  name: 'Themed scrollbar (theme-level cssprops)',
  parameters: {
    docs: {
      description: {
        story:
          'Setting `--lr-theme-scrollbar-width` and `--lr-theme-scrollbar-gutter` on an ancestor retunes the `base` scrollport -- and, set on `:root`, every other internal scroll container in the library (`lr-virtual-list`, `lr-scroller`, `lr-carousel`, `lr-time-input`, `lr-emoji-picker`, `lr-code-block`, `lr-code-editor`) at once.',
      },
    },
  },
  render: () => html`
    <div style="--lr-theme-scrollbar-width: thin; --lr-theme-scrollbar-gutter: stable;">
      <lr-table style="--lr-table-max-height: 12rem" .columns=${columns} .rows=${rows}></lr-table>
    </div>
  `,
};

/** One surface and radius token recolour and round the whole table, sticky column included. */
export const SurfaceAndRadius: Story = {
  render: () => html`
    <div style="--lr-table-surface: var(--lr-color-surface-raised); --lr-table-radius: 1rem; inline-size: 16rem">
      <lr-table scroll-mode="auto" .columns=${[{ ...columns[0], sticky: 'start' as const }, ...columns.slice(1)]} .rows=${rows}></lr-table>
    </div>
  `,
};

export const ResizableColumns: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Drag a separator, or focus it and use ArrowLeft/ArrowRight (10px), Shift+Arrow (50px), Home, and End. The numeric ARIA range stays in CSS pixels while the current value is localized for assistive technology.',
      },
    },
  },
  render: () => html`
    <lr-table
      lang="ar-EG"
      .strings=${{ resizeValuePixels: 'العرض {value} بكسل' }}
      .columns=${[
        { ...columns[0]!, width: '192px', minWidth: '128px', maxWidth: '320px', resizable: true },
        { ...columns[1]!, resizable: true },
      ]}
      .rows=${rows}
      @lr-column-resize-request=${(event: CustomEvent) => console.log(event.detail)}
    ></lr-table>
  `,
};

export const Empty: Story = {
  render: () => html`<lr-table .columns=${columns} .rows=${[]}></lr-table>`,
};

export const NoColumnsConfigured: Story = {
  render: () => html`<lr-table .columns=${[]} .rows=${rows}></lr-table>`,
};

export const EmptyStateAddressability: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The built-in empty state carries `part="empty"` and re-exports its inner parts as `empty-heading`/`empty-description`/`empty-icon`/`empty-actions`/`empty-base`, so it can be restyled without replacing it. `empty-size` overrides each branch’s built-in density. The `empty` slot replaces it wholesale on the two data-empty branches; the no-columns branch keeps its own configuration-problem copy.',
      },
    },
  },
  render: () => html`
    <style>
      .styled-empty::part(empty-heading) {
        color: var(--lr-color-danger);
      }
    </style>
    <lr-table class="styled-empty" .columns=${columns} .rows=${[]} empty-heading="Nothing to show"></lr-table>
    <lr-table .columns=${columns} .rows=${[]} empty-size="s"></lr-table>
    <lr-table .columns=${columns} .rows=${[]}>
      <div slot="empty" style="padding: 1rem; text-align: center">
        <p>No scores recorded yet.</p>
        <button type="button">Import a spreadsheet</button>
      </div>
    </lr-table>
  `,
};

export const ErrorState: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`error` replaces `<tbody>`’s row content with a built-in failed-load state while keeping the header, filter, and pagination chrome mounted around it — unlike the no-rows empty states, which replace that chrome too. `loading` beats `error` beats every empty branch. The built-in retry button emits a cancelable `lr-retry-request`; the default action clears `error`, and `preventDefault()` leaves it set for a consumer that owns its own retry timing.',
      },
    },
  },
  render: () =>
    html`<lr-table
      caption="Scores"
      error
      error-description="Check your connection and try again."
      .columns=${columns}
      .rows=${rows}
      @lr-retry-request=${(event: CustomEvent) => console.log('retry requested', event)}
    ></lr-table>`,
};

export const AnnounceMountedError: Story = {
  name: 'Announce a mounted error',
  parameters: {
    docs: {
      description: {
        story:
          'A table created to report a reload that just failed mounts already carrying `error`, so there is no `error` transition for the live region to catch. `announce` opts that one mount pass in: the `error-heading` text is sent once to the shared light-DOM assertive sink, through the same path a later `error` transition uses. Leave it off for a table that is simply part of the page being loaded — its built-in error state already reads in document order. The composed `[part="error"]` `<lr-empty>` is deliberately left unannounced so the failure is spoken once, not twice.',
      },
    },
  },
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-s); justify-items: start;">
      <lr-button
        @click=${(event: Event) => {
          const host = (event.currentTarget as HTMLElement).parentElement!;
          host.querySelector('lr-table')?.remove();
          const table = document.createElement('lr-table');
          table.setAttribute('announce', '');
          table.setAttribute('error', '');
          table.setAttribute('caption', 'Scores');
          table.setAttribute('error-heading', 'Could not load rows');
          table.setAttribute('error-description', 'Check your connection and try again.');
          (table as unknown as { columns: unknown }).columns = columns;
          host.append(table);
        }}
      >Reload (fails)</lr-button>
    </div>
  `,
};

const titledColumns: TableColumn<DemoRow>[] = [
  {
    key: 'name',
    label: 'Name',
    cellTitle: (r) => `Row id ${r.id} — ${r.name}`,
    cell: (r) => r.name,
  },
  { key: 'score', label: 'Score', align: 'end', cell: (r) => r.score },
];

export const CellTitles: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`columns[].cellTitle(row)` sets the generated `<td>`’s native `title`, symmetrical with `cellStyle`. Returning `undefined` or an empty string omits the attribute entirely (an empty `title=""` would suppress an ancestor’s tooltip), and the attribute is suppressed while that cell is being edited. Use it only for a longer form of what the cell already shows — some screen readers announce a `<td title>` as the cell’s accessible name.',
      },
    },
  },
  render: () => html`<lr-table .columns=${titledColumns} .rows=${rows} .rowKey=${(r: DemoRow) => r.id}></lr-table>`,
};

const cellPartColumns: TableColumn<DemoRow>[] = [
  {
    key: 'name',
    label: 'Name',
    cellPart: () => 'cell-two-line',
    cell: (r) => html`${r.name}<span part="cell-secondary">Account ${r.id.toUpperCase()}, reviewed quarterly with the regional owner</span>`,
  },
  {
    key: 'score',
    label: 'Score',
    align: 'end',
    cellPart: (r) => (r.score < 80 ? 'cell-below-target' : undefined),
    cell: (r) => html`${r.score}<span class="lr-visually-hidden"> points</span>`,
  },
];

export const CellContentParts: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`cell()` templates render inside the table’s shadow root, so class rules from the page or the component that owns the table never reach them. `columns[].cellPart(row)` wraps the resting content in a block `[part~="cell-content"]` that also carries the returned names, and a `part` attribute written inside the template is a table part too. Style both from outside with `lr-table::part(...)`. The Score cell uses `.lr-visually-hidden` to give screen readers the unit.',
      },
    },
  },
  render: () => html`
    <style>
      .cell-part-demo lr-table::part(cell-two-line) {
        max-inline-size: 16rem;
      }
      .cell-part-demo lr-table::part(cell-secondary) {
        display: block;
        overflow: hidden;
        color: var(--lr-color-text-quiet);
        font-size: var(--lr-font-size-sm);
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .cell-part-demo lr-table::part(cell-below-target) {
        color: var(--lr-color-danger-on-quiet, var(--lr-color-danger));
        font-weight: var(--lr-font-weight-semibold);
      }
    </style>
    <div class="cell-part-demo">
      <lr-table aria-label="Accounts" .columns=${cellPartColumns} .rows=${rows} .rowKey=${(r: DemoRow) => r.id}></lr-table>
    </div>
  `,
};

export const FixedLayout: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`layout="fixed"` forces `table-layout: fixed` with no column widths declared, so columns share the width evenly instead of sizing to their content. It is a floor, not an override: the default `layout="auto"` still resolves to fixed as soon as a column declares a `width` or a drag-resize starts. Under `fixed` with no widths the first row decides every column’s width, and `minWidth`/`maxWidth` are ignored.',
      },
    },
  },
  render: () => html`
    <lr-table
      layout="fixed"
      .columns=${[
        { key: 'name', label: 'Name', cell: (r: DemoRow) => r.name },
        { key: 'score', label: 'Score', align: 'end', cell: (r: DemoRow) => r.score },
        { key: 'note', label: 'Note', cell: () => 'A deliberately long note that would otherwise widen its column.' },
      ]}
      .rows=${rows}
      .rowKey=${(r: DemoRow) => r.id}
    ></lr-table>
  `,
};

const responsiveScrollColumns: TableColumn<DemoRow>[] = [
  { key: 'name', label: 'Long localized account name', cell: (row) => row.name },
  { key: 'score', label: 'Current quality score', align: 'end', cell: (row) => row.score },
  { key: 'id', label: 'Persistent external identifier', cell: (row) => row.id },
];

export const ResponsiveScroll: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`scroll-mode="auto"` leaves the table in ordinary page flow while these columns fit, so a sticky header can follow the page. Narrow the canvas to 320px and the same rendered table becomes its own horizontal scrollport instead of widening the page. The existing `self` default and explicit `page` mode remain unchanged.',
      },
    },
  },
  render: () => html`
    <div style="inline-size: min(100%, 60rem)">
      <lr-table
        scroll-mode="auto"
        aria-label="Accounts"
        .columns=${responsiveScrollColumns}
        .rows=${rows}
      ></lr-table>
    </div>
  `,
};

const shellRows: DemoRow[] = Array.from({ length: 40 }, (_, i) => ({ id: `r${i}`, name: `Account ${i + 1}`, score: (i * 37) % 100 }));
const shellColumns: TableColumn<DemoRow>[] = [
  { key: 'name', label: 'Account', cell: (r) => r.name, footer: (all) => `${all.length} accounts` },
  { key: 'score', label: 'Score', align: 'end', cell: (r) => r.score },
];

export const StickyHeaderBelowAppBar: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'An app shell with its own sticky top bar. The bordered box stands in for the page scrollport. With `scroll-mode="page"` the header row pins to that scrollport, and `--lr-table-sticky-header-offset` (the bar\'s height) keeps it clear of the bar instead of sliding under it. `--lr-table-sticky-footer-offset` does the same at the bottom edge for the footer row. A table that scrolls itself ignores both offsets.',
      },
    },
  },
  render: () => html`
    <div style="block-size: 24rem; overflow: auto; border: 1px solid var(--lr-color-border-subtle)">
      <header style="position: sticky; top: 0; z-index: 2; box-sizing: border-box; block-size: 53px; display: flex; align-items: center; padding-inline: 1rem; background: var(--lr-color-surface-raised); border-block-end: 1px solid var(--lr-color-border-subtle)">
        App bar
      </header>
      <div style="padding: 1rem">
        <lr-table
          scroll-mode="page"
          aria-label="Accounts"
          style="--lr-table-sticky-header-offset: 53px"
          .columns=${shellColumns}
          .rows=${shellRows}
        ></lr-table>
      </div>
    </div>
  `,
};

export const SelectedRowColor: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-table-row-selected-bg` recolors the `aria-selected` row on its own. Shadow Parts forbids an attribute selector after `::part()`, so `::part(row)[aria-selected]` is invalid CSS — without this property the only way to restyle the selected row was to override the library-wide `--lr-color-brand-quiet` token. Unset, it renders exactly as before.',
      },
    },
  },
  render: () => html`
    <lr-table
      style="--lr-table-row-selected-bg: var(--lr-color-success-quiet)"
      selection-mode="single"
      .columns=${columns}
      .rows=${rows}
      .rowKey=${(r: DemoRow) => r.id}
      .selectedRowKeys=${new Set(['b'])}
    ></lr-table>
  `,
};

export const ActiveSort: Story = {
  render: () => html`<lr-table .columns=${columns} .rows=${rows} sort-key="score" sort-dir="desc"></lr-table>`,
};

const stickySortableColumns: TableColumn<DemoRow>[] = [
  { key: 'name', label: 'Name', sortable: true, sticky: 'start', cell: (r) => r.name },
  { key: 'score', label: 'Score', sortable: true, align: 'end', cell: (r) => r.score },
];

export const StickySortedHeaderColor: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-table-header-sorted-bg` reaches a `sticky` column\'s own header cell too. Sorting the pinned "Name" column shows the same tint the non-sticky "Score" header gets when sorted -- before this fix, a sticky sortable header always painted the plain surface color instead, because its opaque background rule out-specified the sorted rule regardless of source order.',
      },
    },
  },
  render: () => html`
    <lr-table
      style="--lr-table-header-sorted-bg: var(--lr-color-success-quiet)"
      .columns=${stickySortableColumns}
      .rows=${rows}
      sort-key="name"
      sort-dir="asc"
    ></lr-table>
  `,
};

export const SortTransaction: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Activate a sortable header to see the canonical frozen request/commit vocabulary. Preventing lr-sort-request would leave sort state unchanged and suppress the commit.',
      },
    },
  },
  render: () => {
    const report = (event: CustomEvent): void => {
      const output = (event.currentTarget as HTMLElement).parentElement?.querySelector('output');
      if (output) output.textContent = `${event.type}: ${JSON.stringify(event.detail)}`;
    };
    return html`
      <div style="display:grid;gap:var(--lr-space-s)">
        <lr-table
          aria-label="Transactional sorting"
          .columns=${columns}
          .rows=${rows}
          @lr-sort-request=${report}
          @lr-sort=${report}
        ></lr-table>
        <output aria-live="polite">Activate a sortable header</output>
      </div>
    `;
  },
};

export const SelectedRow: Story = {
  render: () => html`
    <lr-table
      selection-mode="single"
      .columns=${columns}
      .rows=${rows}
      .selectedRowKeys=${new Set(['b'])}
    ></lr-table>
  `,
};

export const ControlledCollectionFocus: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The first button focuses the final roving row and then removes it from the controlled `rows` array. Focus clamps to the nearest surviving row, so ArrowUp/ArrowDown keep working. Reordering while a keyed row survives preserves that logical row; moving focus outside before an update prevents restoration.',
      },
    },
  },
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-s);">
      <div style="display: flex; gap: var(--lr-space-xs); flex-wrap: wrap;">
        <button
          type="button"
          @click=${(event: Event) => {
            const table = (event.currentTarget as HTMLElement)
              .closest('div')
              ?.parentElement?.querySelector('lr-table') as HTMLElement & {
              rows: readonly DemoRow[];
              shadowRoot: ShadowRoot;
            };
            const renderedRows = table?.shadowRoot.querySelectorAll<HTMLElement>('[part="row"]');
            renderedRows?.[renderedRows.length - 1]?.focus();
            if (table) table.rows = table.rows.slice(0, -1);
          }}
        >
          Focus and remove last row
        </button>
        <button
          type="button"
          @click=${(event: Event) => {
            const table = (event.currentTarget as HTMLElement)
              .closest('div')
              ?.parentElement?.querySelector('lr-table') as (HTMLElement & { rows: readonly DemoRow[] }) | null;
            if (table) table.rows = rows;
          }}
        >
          Reset rows
        </button>
      </div>
      <lr-table
        aria-label="Controlled collection focus"
        .columns=${columns}
        .rows=${rows}
        .rowKey=${(row: DemoRow) => row.id}
      ></lr-table>
    </div>
  `,
};

export const LoadMore: Story = {
  render: () => html`<lr-table .columns=${columns} .rows=${rows} has-more more-label="Load more rows"></lr-table>`,
};

export const IncrementalLoading: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Activate Load more by keyboard or pointer. The consumer sets loadingMore synchronously, leaving existing rows and the focused action in place while the next page arrives. The busy action ignores repeated activation. Initial loading remains separate.',
      },
    },
  },
  render: () => {
    let page = 0;
    return html`<lr-table aria-label="Incrementally loaded scores" .columns=${columns} .rows=${rows} has-more
      @lr-load-more=${async (event: Event) => {
        const table = event.currentTarget as LyraTable<DemoRow>;
        table.loadingMore = true;
        try {
          await new Promise((resolve) => setTimeout(resolve, 1200));
          page++;
          table.rows = [...table.rows, { id: `page-${page}`, name: `Next row ${page}`, score: 70 - page }];
          table.hasMore = page < 3;
        } finally {
          table.loadingMore = false;
        }
      }}></lr-table>`;
  },
};

export const Filterable: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Typing publishes only the table-level `lr-filter-change` contract; the internal native `input` and `change` events stay contained.',
      },
    },
  },
  render: () =>
    html`<lr-table filterable .columns=${columns} .rows=${rows} .rowKey=${(r: DemoRow) => r.id}></lr-table>`,
};

export const Paginated: Story = {
  render: () =>
    html`<lr-table
      page-size="2"
      .columns=${columns}
      .rows=${[...rows, { id: 'd', name: 'Delta', score: 68 }, { id: 'e', name: 'Epsilon', score: 64 }]}
      .rowKey=${(r: DemoRow) => r.id}
    ></lr-table>`,
};

/** Rows entering the page take over the DOM of rows leaving it. `recycle-rows` extends that to rows with
 *  custom elements such as this badge, for templates that bind all of their state; `without-row-reuse`
 *  turns reuse off. */
export const RecycledRows: Story = {
  render: () =>
    html`<lr-table
      recycle-rows
      filterable
      page-size="25"
      .columns=${[columns[0]!, { ...columns[1]!, sortValue: (r: DemoRow) => r.score, cell: (r: DemoRow) => html`<lr-badge>${r.score}</lr-badge>` }]}
      .rows=${Array.from({ length: 1000 }, (_, index) => ({ id: `r${index}`, name: `Row ${index + 1}`, score: (index * 37) % 100 }))}
      .rowKey=${(r: DemoRow) => r.id}
    ></lr-table>`,
};

/** `unknown-total` forwards `<lr-pagination>`'s own indeterminate mode for a server API that never
 *  returns a total item count, only whether one more page exists (`has-next`). The nested pager
 *  renders previous/next plus a page-number field, no numbered page list, no item-range summary. */
export const ServerPaginationUnknownTotal: Story = {
  name: 'Server pagination, unknown total',
  render: () => {
    const serverPages: readonly DemoRow[][] = [rows.slice(0, 2), rows.slice(2)];
    return html`<lr-table
      pagination-mode="server"
      unknown-total
      page-size="2"
      page="1"
      has-next
      .columns=${columns}
      .rows=${serverPages[0]!}
      .rowKey=${(r: DemoRow) => r.id}
      @lr-page-change=${(event: CustomEvent<{ page: number }>) => {
        const table = event.currentTarget as HTMLElement & { page: number; rows: DemoRow[]; hasNext: boolean };
        const page = event.detail.page;
        table.page = page;
        table.rows = serverPages[page - 1] ?? [];
        table.hasNext = page < serverPages.length;
      }}
    ></lr-table>`;
  },
};

export const Loading: Story = {
  render: () => html`<lr-table loading .columns=${columns} .rows=${rows}></lr-table>`,
};

export const RefreshingRows: Story = {
  render: () => html`<lr-table aria-label="Refreshing scores" loading loading-appearance="refresh"
    .columns=${columns} .rows=${rows}></lr-table>`,
};

export const CompareTwoRows: Story = {
  render: () => html`<lr-table aria-label="Compare two rows" selection-mode="multiple" max-selected="2"
    .columns=${columns} .rows=${rows}></lr-table>`,
};

export const LoadingBeforeSchema: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Loading takes precedence while the column schema is unresolved. Even when skeleton appearance is requested, the table shows its spinner until columns arrive instead of flashing the no-columns empty state; once columns are supplied, the same loading state can render the schema-shaped skeleton.',
      },
    },
  },
  render: () => html`<lr-table loading loading-appearance="skeleton" .columns=${[]}></lr-table>`,
};

export const LoadingSkeleton: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`loading-appearance="skeleton"` keeps the real `<colgroup>`/`<thead>` (plus any filter and pagination chrome) and fills the body with placeholder rows, so the grid holds its shape on a cold load instead of flashing a spinner. Declare `columns[].width` or `layout="fixed"` to keep column widths pixel-identical once real rows land. Placeholder count comes from `skeleton-rows`, else the page size, else 3; both explicit and derived counts are capped at 20. Each post-mount transition into loading is announced once through the shared light-DOM polite sink.',
      },
    },
  },
  render: () => html`<lr-table
    loading
    loading-appearance="skeleton"
    layout="fixed"
    .columns=${columns}
    .rows=${[]}
  ></lr-table>`,
};

const editableStoryColumns: TableColumn<DemoRow>[] = [
  {
    key: 'name',
    label: 'Name',
    editTrigger: 'double-click',
    editValue: (r) => r.name,
    cell: (r) => r.name,
  },
  {
    key: 'score',
    label: 'Score',
    editTrigger: 'double-click',
    editType: 'number',
    editMin: 0,
    editMax: 100,
    editStep: 1,
    editValue: (r) => r.score,
    cell: (r) => r.score,
  },
];

export const EditableCells: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Double-click a cell to edit it, or use the keyboard: focus a row, ArrowRight onto its editable cell (ArrowLeft returns to the row), then F2 or Enter to open the editor. Enter commits and Escape cancels, either way returning focus to the cell; Enter on the row itself still only activates the row. Draft native `input`/`change` events stay internal; a commit publishes the documented `lr-cell-edit` transaction.',
      },
    },
  },
  render: () =>
    html`<lr-table
      .columns=${editableStoryColumns}
      .rows=${rows}
      .rowKey=${(r: DemoRow) => r.id}
      @lr-cell-edit=${(event: CustomEvent) => console.log(event.detail)}
    ></lr-table>`,
};

interface RateRow {
  id: string;
  tier: string;
  rate: number;
  note: string;
}

// Consumer-owned rows, mutated only in response to `lr-cell-edit` -- the table
// itself never writes back into `rows`. A settings/rate grid is exactly the
// case `editTrigger: 'always'` exists for: every row in the column is meant to be
// typed into, so requiring a double-click per cell first is pure friction.
let rateRows: RateRow[] = [
  { id: 'a', tier: 'Standard', rate: 0.12, note: 'per request' },
  { id: 'b', tier: 'Priority', rate: 0.34, note: 'per request' },
  { id: 'c', tier: 'Batch', rate: 0.05, note: 'per 1k requests' },
];

const rateColumns: TableColumn<RateRow>[] = [
  { key: 'tier', label: 'Tier', cell: (r) => r.tier },
  {
    key: 'rate',
    label: 'Rate (USD)',
    align: 'end',
    editTrigger: 'always',
    editType: 'number',
    editValue: (r) => r.rate,
    cell: (r) => r.rate,
  },
  { key: 'note', label: 'Billed', cell: (r) => r.note },
];

function renderRateTable(): unknown {
  return html`<lr-table
    aria-label="Pricing tiers"
    .columns=${rateColumns}
    .rows=${rateRows}
    .rowKey=${(r: RateRow) => r.id}
    @lr-cell-edit=${(e: CustomEvent<{ row: RateRow; value: string | number }>) => {
      rateRows = rateRows.map((row) => (row.id === e.detail.row.id ? { ...row, rate: Number(e.detail.value) } : row));
      // Storybook's `render()` return value isn't reactive on its own -- force a
      // re-render the same way ExpandableRows below does.
      const root = (e.currentTarget as HTMLElement).parentElement;
      if (root) render(renderRateTable(), root);
    }}
  ></lr-table>`;
}

export const AlwaysOnEditors: Story = {
  parameters: {
    docs: {
      description: {
        story:
          "`editTrigger: 'always'` renders a persistent editor in every body cell of that column, from first paint. Tab between editors to see the neutral border change to the focus accent. Set `--lr-table-cell-editor-border-color` and `--lr-table-cell-editor-focus-border-color` to theme those states. Each editor is a plain tab stop outside the header/row roving-tabindex model, so Tab walks the column while arrow keys still navigate the grid from a row's own tab stop (and move the caret once you are inside a field). Enter commits and keeps focus; blurring after a change commits too; Escape has nothing to cancel back to, so it is left for an ancestor dialog/popover. The value binds as a content attribute, so an out-of-band `rows` update never overwrites a draft the user is still typing.",
      },
    },
  },
  render: () => html`<div>${renderRateTable()}</div>`,
};

export const GroupedRows: Story = {
  render: () =>
    html`<lr-table
      .columns=${columns}
      .rows=${rows}
      .groupBy=${(r: DemoRow) => (r.score > 80 ? 'Passing' : 'Needs review')}
      .groupLabel=${(key: string | number, grouped: readonly DemoRow[]) => html`<strong>${key}</strong> (${grouped.length})`}
    ></lr-table>`,
};

export const GroupSubtotals: Story = {
  parameters: {
    docs: {
      description: {
        story:
          "`groupFooter` adds a subtotal row after each group's last row. `true` reuses every column's `footer(rows)` with that group's rows; a callback returns the cells keyed by column key instead. Subtotal rows stay at their group's end when sorting and are never selectable or focusable.",
      },
    },
  },
  render: () =>
    html`<lr-table
      aria-label="Scores by group"
      style="--lr-table-group-footer-bg: var(--lr-color-surface-raised); --lr-table-group-footer-padding: var(--lr-space-s)"
      .columns=${columns.map((col) =>
        col.key === 'score'
          ? { ...col, footer: (grouped: readonly DemoRow[]) => `Avg ${Math.round(grouped.reduce((sum, r) => sum + r.score, 0) / Math.max(grouped.length, 1))}` }
          : col
      )}
      .rows=${rows}
      .groupBy=${(r: DemoRow) => (r.score > 80 ? 'Passing' : 'Needs review')}
      .groupFooter=${true}
    ></lr-table>`,
};

interface LedgerDay {
  id: string;
  date: string;
  week: number;
  hours: number;
  pay: number;
}

const ledgerDays: LedgerDay[] = [
  { id: 'd1', date: 'Mon 2 Mar', week: 1, hours: 8, pay: 160 },
  { id: 'd2', date: 'Tue 3 Mar', week: 1, hours: 7.5, pay: 150 },
  { id: 'd3', date: 'Wed 4 Mar', week: 1, hours: 9, pay: 180 },
  { id: 'd4', date: 'Mon 9 Mar', week: 2, hours: 8, pay: 160 },
  { id: 'd5', date: 'Tue 10 Mar', week: 2, hours: 6, pay: 120 },
  { id: 'd6', date: 'Mon 16 Mar', week: 3, hours: 8.5, pay: 170 },
];

const ledgerHours = (days: readonly LedgerDay[]): number => days.reduce((total, day) => total + day.hours, 0);
const ledgerPay = (days: readonly LedgerDay[]): string =>
  new Intl.NumberFormat('en', { style: 'currency', currency: 'USD' }).format(days.reduce((total, day) => total + day.pay, 0));

const ledgerColumns: TableColumn<LedgerDay>[] = [
  { key: 'date', label: 'Day', cell: (day) => day.date, footer: () => 'Month total' },
  { key: 'hours', label: 'Hours', align: 'end', sortable: true, cell: (day) => day.hours, footer: ledgerHours },
  { key: 'pay', label: 'Pay', align: 'end', cell: (day) => ledgerPay([day]), footer: ledgerPay },
];

export const FooterOnlyGroups: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`without-group-headers` drops the header row `groupBy` inserts before each group while keeping every other grouping behavior: a day-by-day payroll ledger shows a weekly subtotal row after each week, and the column footers still total the month after the last week. Name each group inside its subtotal row, since no header row names it. Sorting reorders days within their week.',
      },
    },
  },
  render: () =>
    html`<lr-table
      aria-label="March payroll ledger"
      without-group-headers
      .columns=${ledgerColumns}
      .rows=${ledgerDays}
      .rowKey=${(day: LedgerDay) => day.id}
      .groupBy=${(day: LedgerDay) => day.week}
      .groupFooter=${(week: string | number, days: readonly LedgerDay[]) => ({
        date: html`<strong>Week ${week} subtotal</strong>`,
        hours: ledgerHours(days),
        pay: ledgerPay(days),
      })}
    ></lr-table>`,
};

interface DetailRow extends DemoRow {
  region: string;
  updated: string;
}

const detailRows: DetailRow[] = [
  { id: 'a', name: 'Alpha', score: 92, region: 'EU-West', updated: '2 min ago' },
  { id: 'b', name: 'Beta', score: 81, region: 'US-East', updated: '5 min ago' },
  { id: 'c', name: 'Gamma', score: 76, region: 'AP-South', updated: '1 hr ago' },
];

// Narrow the story's own container, so the `priority`-hidden columns below actually overflow and
// hide without needing to shrink the whole Storybook viewport. `region`/`updated`'s headers carry an
// explicit forced width (rather than relying on 'US-East'/'5 min ago' alone) so this demo's overflow
// -- hiding is driven by real measured overflow of [part='base'], never a fixed container width --
// reproduces the same way regardless of the browser's own font metrics.
const priorityColumns: TableColumn<DetailRow>[] = [
  { key: 'name', label: 'Name', sortable: true, sticky: 'start', cell: (r) => r.name },
  { key: 'score', label: 'Score', sortable: true, align: 'end', cell: (r) => r.score },
  {
    key: 'region',
    label: 'Region',
    priority: 'medium',
    headerCell: () => html`<span style="display:inline-block;inline-size:180px">Region</span>`,
    cell: (r) => r.region,
    footer: () => 'All regions',
  },
  {
    key: 'updated',
    label: 'Updated',
    priority: 'low',
    headerCell: () => html`<span style="display:inline-block;inline-size:200px">Updated</span>`,
    cell: (r) => r.updated,
    footer: () => 'Latest updates',
  },
];

export const PriorityAndSticky: Story = {
  parameters: { docs: { description: { story: 'Priority columns hide their header, body, and footer cells together once the table actually overflows this narrow container. Reveal columns to restore all three bands.' } } },
  render: () =>
    html`<div style="max-width: 420px;">
      <lr-table .columns=${priorityColumns} .rows=${detailRows}></lr-table>
    </div>`,
};

// Same `priority` columns as PriorityAndSticky, but at a container width wide enough that the
// table's content never actually overflows it — demonstrates that
// `[part='reveal-columns-button']` correctly stays absent (rather than rendering as a permanent
// no-op control) when nothing is really hidden.
export const PriorityWideContainerNoButton: Story = {
  render: () =>
    html`<div style="max-width: 960px;">
      <lr-table .columns=${priorityColumns} .rows=${detailRows}></lr-table>
    </div>`,
};

// `priority-columns-visible` restores a previously-persisted reveal preference up
// front, instead of always starting collapsed.
export const PriorityColumnsRevealed: Story = {
  render: () =>
    html`<div style="max-width: 420px;">
      <lr-table .columns=${priorityColumns} .rows=${detailRows} priority-columns-visible></lr-table>
    </div>`,
};

// A real control inside cell() owns its click/Enter activation, while a passive custom element
// remains part of the row activation surface.
const actionColumns: TableColumn<DemoRow>[] = [
  { key: 'name', label: 'Name', cell: (r) => r.name },
  {
    key: 'score',
    label: 'Score',
    align: 'end',
    cell: (r) => html`<lr-format-number value=${r.score}></lr-format-number>`,
  },
  {
    key: 'actions',
    label: 'Actions',
    cell: (r) => html`<button type="button" @click=${() => alert(`Editing ${r.name}`)}>Edit</button>`,
  },
];

export const RowActions: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'With `row-activation`, clicking a row or pressing Enter or Space on the focused row opens its record. The native Edit button owns its own action, while the passive `<lr-format-number>` remains part of the row click surface. Open-shadow controls are recognized through the event composed path. An opaque closed-shadow control can mark its host `data-table-interactive`.',
      },
    },
  },
  render: () => html`
    <lr-table row-activation aria-label="Records" .columns=${actionColumns} .rows=${rows}
      @lr-row-activate=${(event: CustomEvent<{ row: DemoRow }>) => {
        const output = (event.currentTarget as HTMLElement).nextElementSibling;
        if (output) output.textContent = `Opened ${event.detail.row.name}`;
      }}></lr-table>
    <output></output>
  `,
};

const narrowPriorityActionColumns: TableColumn<DetailRow>[] = [
  {
    key: 'name',
    label: 'Very long localized resource name',
    sticky: 'start',
    cell: (row) => row.name,
  },
  { key: 'score', label: 'Quality score', align: 'end', cell: (row) => row.score },
  { key: 'region', label: 'Deployment region', priority: 'medium', cell: (row) => row.region },
  { key: 'updated', label: 'Last synchronization timestamp', priority: 'low', cell: (row) => row.updated },
  {
    key: 'actions',
    label: 'Actions',
    cell: (row) => html`<button type="button" @click=${() => alert(`Editing ${row.name}`)}>Review</button>`,
  },
];

export const NarrowPriorityActions: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Paired LTR/RTL allocations at the default 20rem (320px) contract exercise priority hiding, a sticky long label, and row actions together.',
      },
    },
  },
  render: () =>
    narrowStoryFrames(
      (direction) => html`
        <lr-table
          aria-label=${direction === 'rtl' ? 'موارد النشر' : 'Bereitstellungsressourcen'}
          .columns=${narrowPriorityActionColumns}
          .rows=${[
            {
              ...detailRows[0]!,
              name:
                direction === 'rtl'
                  ? 'موردمترجملطويلجداًوغيرقابلللالتفاف'
                  : 'SehrLangerNichtUmbrechbarerRessourcenname',
            },
            detailRows[1]!,
          ]}
        ></lr-table>
      `
    ),
};

// expandedRowKeys is consumer-owned, unlike self-managed selection/client sorting. This story
// uses a plain module-level Set + a manual re-render to demonstrate the
// wiring a real consumer would do with their own framework's state.
let expandableExpandedKeys: readonly (string | number)[] = [];

function renderExpandableRows(): unknown {
  return html`<lr-table
    style="font-family: monospace; --lr-font-size-md-sm: 20px"
    .columns=${detailColumns}
    .rows=${detailRows}
    .rowKey=${(r: DetailRow) => r.id}
    .expandedContent=${(r: DetailRow) =>
      html`<div style="padding: 4px 8px;"><strong>${r.name}</strong> — region ${r.region}, updated ${r.updated}</div>`}
    .expandedRowKeys=${expandableExpandedKeys}
    @lr-row-expand-toggle=${(e: CustomEvent<{ rowKey: string | number }>) => {
      const key = e.detail.rowKey;
      // Bind a new array: the table ignores a collection it already has, even a changed one.
      expandableExpandedKeys = expandableExpandedKeys.includes(key)
        ? expandableExpandedKeys.filter((expanded) => expanded !== key)
        : [...expandableExpandedKeys, key];
      // Re-render this story's own root -- Storybook's `render()` return
      // value isn't reactive on its own, so force one by re-invoking it via
      // the same pattern lite-chart.stories.ts's own interactive stories use.
      const root = (e.currentTarget as HTMLElement).parentElement;
      if (root) render(renderExpandableRows(), root);
    }}
  ></lr-table>`;
}

const detailColumns: TableColumn<DetailRow>[] = [
  { key: 'name', label: 'Name', cell: (r) => r.name },
  { key: 'score', label: 'Score', align: 'end', cell: (r) => r.score },
];

export const ExpandableRows: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The row-expand control inherits table typography, so its 1em chevron scales with the surrounding text. The visually empty toggle-column header has the localized accessible name Details.',
      },
    },
  },
  render: () => html`<div>${renderExpandableRows()}</div>`,
};

// canExpand opts a specific row out of the toggle entirely (e.g. an
// unconfigured provider with nothing to show) -- its leading cell renders
// empty instead of a button, and its key being in expandedRowKeys (it isn't,
// here) would still not render a panel for it.
export const ExpandableRowsWithOptOut: Story = {
  render: () =>
    html`<lr-table
      .columns=${detailColumns}
      .rows=${detailRows}
      .rowKey=${(r: DetailRow) => r.id}
      .expandedContent=${(r: DetailRow) => html`<div style="padding: 4px 8px;">${r.name} details</div>`}
      .canExpand=${(r: DetailRow) => r.id !== 'c'}
      .expandedRowKeys=${new Set(['a'])}
    ></lr-table>`,
};

// expansionMode mirrors selectionMode: 'single'/'multiple' let the table own expandedRowKeys behind
// the cancelable lr-row-expand-request, so no host wiring is needed to make the chevrons work.
export const SelfManagedExpansion: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'expansion-mode="multiple" updates expandedRowKeys itself on each accepted activation. Use "single" to keep at most one panel open, or leave it unset (the default "none") to own the set yourself from lr-row-expand-toggle. A listener calling preventDefault() on lr-row-expand-request takes one change back.',
      },
    },
  },
  render: () =>
    html`<lr-table
      aria-label="Self-managed expansion"
      expansion-mode="multiple"
      .columns=${detailColumns}
      .rows=${detailRows}
      .rowKey=${(r: DetailRow) => r.id}
      .expandedContent=${(r: DetailRow) => html`<div style="padding: 4px 8px;">${r.name} details</div>`}
    ></lr-table>`,
};

export const SingleExpansion: Story = {
  render: () =>
    html`<lr-table
      aria-label="One panel at a time"
      expansion-mode="single"
      .columns=${detailColumns}
      .rows=${detailRows}
      .rowKey=${(r: DetailRow) => r.id}
      .expandedContent=${(r: DetailRow) => html`<div style="padding: 4px 8px;">${r.name} details</div>`}
    ></lr-table>`,
};

interface PivotRow {
  id: string;
  project: string;
  mon: number;
  tue: number;
  wed: number;
}

const pivotColumns: TableColumn<PivotRow>[] = [
  { key: 'project', label: 'Project', cell: (r) => r.project },
  {
    key: 'mon',
    label: 'Mon',
    align: 'end',
    heatValue: (r) => r.mon,
    footer: (rs) => rs.reduce((sum, r) => sum + r.mon, 0),
    cell: (r) => r.mon,
  },
  {
    key: 'tue',
    label: 'Tue',
    align: 'end',
    heatValue: (r) => r.tue,
    footer: (rs) => rs.reduce((sum, r) => sum + r.tue, 0),
    cell: (r) => r.tue,
  },
  {
    key: 'wed',
    label: 'Wed',
    align: 'end',
    heatValue: (r) => r.wed,
    footer: (rs) => rs.reduce((sum, r) => sum + r.wed, 0),
    cell: (r) => r.wed,
  },
];

const pivotRows: PivotRow[] = [
  { id: 'a', project: 'Alpha', mon: 2, tue: 5, wed: 1 },
  { id: 'b', project: 'Beta', mon: 6, tue: 1, wed: 4 },
  { id: 'c', project: 'Gamma', mon: 0, tue: 3, wed: 7 },
];

interface BarRow { id: string; model: string; requests: number | null }

// A `barValue` column draws an inline data bar sized by each value's share of the column maximum.
export const DataBarColumn: Story = {
  render: () => html`
    <lr-table
      aria-label="Requests per model"
      style="max-inline-size: 32rem"
      .rowKey=${(r: BarRow) => r.id}
      .columns=${[
        { key: 'model', label: 'Model', cell: (r: BarRow) => r.model },
        { key: 'requests', label: 'Requests', barValue: (r: BarRow) => r.requests, cell: (r: BarRow) => r.requests ?? '-' },
      ] as TableColumn<BarRow>[]}
      .rows=${[
        { id: 'a', model: 'Sonnet', requests: 1355 },
        { id: 'b', model: 'Opus', requests: 476 },
        { id: 'c', model: 'Haiku', requests: 37 },
        { id: 'd', model: 'Fable', requests: 30 },
        { id: 'e', model: 'Tiny', requests: 1 },
        { id: 'f', model: 'Unknown', requests: null },
      ] as BarRow[]}
    ></lr-table>
  `,
};

// Demonstrates heat-tint mode (a shared scale across every hour-bucket column) and rowTotal/grandTotal
// together on a small project-by-day table.
export const PivotWithTotalsAndHeatTint: Story = {
  render: () =>
    html`<lr-table
      .columns=${pivotColumns}
      .rows=${pivotRows}
      .rowKey=${(r: PivotRow) => r.id}
      .rowTotal=${(r: PivotRow) => r.mon + r.tue + r.wed}
      .grandTotal=${(rs: readonly PivotRow[]) => rs.reduce((sum, r) => sum + r.mon + r.tue + r.wed, 0)}
    ></lr-table>`,
};

export const AncestorThemeHooks: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Heat-tint endpoints inherit from the theme wrapper. Each cell chooses a readable foreground for its position on the ramp. The resize handles also inherit their minimum width and hover and press colors.',
      },
    },
  },
  render: () => html`
    <div
      style="--lr-table-heat-tint-lo: var(--lr-color-success-quiet); --lr-table-heat-tint-hi: var(--lr-color-success); --lr-table-resize-min-width: var(--lr-size-8rem); --lr-table-resize-handle-hover-bg: var(--lr-color-warning); --lr-table-resize-handle-hover-opacity: 0.45; --lr-table-resize-handle-active-bg: var(--lr-color-danger); --lr-table-resize-handle-active-opacity: 0.8"
    >
      <lr-table
        .columns=${pivotColumns.map((column) => ({ ...column, resizable: true }))}
        .rows=${pivotRows}
        .rowKey=${(row: PivotRow) => row.id}
      ></lr-table>
    </div>
  `,
};

export const LiveLocalePage: Story = {
  parameters: { docs: { description: { story: 'Switch German and Swedish collation while keeping the same source rows. The current page remains activatable and editable; locale changes emit no row action.' } } },
  render: () => html`
    <div>
      <lr-button @click=${(event: Event) => {
        const table = (event.currentTarget as HTMLElement).parentElement?.querySelector('lr-table');
        if (table) table.lang = table.lang === 'de' ? 'sv' : 'de';
      }}>Switch locale</lr-button>
      <lr-table lang="de" caption="Locale-sorted names" sort-key="name" page-size="1"
        .rowKey=${(row: { id: string }) => row.id}
        .rows=${[{ id: 'ä', name: 'ä' }, { id: 'z', name: 'z' }]}
        .columns=${[{ key: 'name', label: 'Name', sortable: true, cell: (row: { name: string }) => row.name, editTrigger: 'double-click', editValue: (row: { name: string }) => row.name }]}
        @lr-row-activate=${(event: CustomEvent<{ row: { name: string } }>) => {
          const output = (event.currentTarget as HTMLElement).parentElement?.querySelector('output');
          if (output) output.textContent = `Activated ${event.detail.row.name}`;
        }}
      ></lr-table>
      <output aria-live="polite">Activate the displayed row</output>
    </div>
  `,
};

/** The built-in pager's options and parts: item-range summary at the start, controls at the end. */
export const PaginationSummaryAndParts: Story = {
  name: 'Pagination summary, format and parts',
  render: () => html`
    <style>
      .pagination-parts-demo::part(pagination-page-count) { color: var(--lr-color-text); }
    </style>
    <div style="display:grid;gap:var(--lr-space-l)">
      <lr-table aria-label="Compact pager with summary" class="pagination-parts-demo" page-size="1"
        pagination-with-summary .columns=${columns} .rows=${rows}></lr-table>
      <lr-table aria-label="Standard pager with summary" page-size="1" pagination-with-summary
        pagination-format="standard" .columns=${columns} .rows=${rows}></lr-table>
    </div>
  `,
};

/** A per-row actions menu in a sticky column: the open menu stays above the rows that follow. */
export const StickyRowActionsMenu: Story = {
  name: 'Row actions menu in a sticky column',
  render: () => html`
    <lr-table aria-label="Accounts with row actions"
      .columns=${[
        { key: 'name', label: 'Name', cell: (row: DemoRow) => row.name },
        { key: 'score', label: 'Score', align: 'end', cell: (row: DemoRow) => row.score },
        {
          key: 'actions',
          label: 'Actions',
          sticky: 'end',
          cell: (row: DemoRow) => html`<lr-dropdown placement="bottom-end">
            <lr-button slot="trigger" size="s" aria-label=${`Actions for ${row.name}`}>Actions</lr-button>
            <lr-menu aria-label=${`Actions for ${row.name}`}>
              <lr-menu-item>Open</lr-menu-item>
              <lr-menu-item>Rename</lr-menu-item>
              <lr-menu-item>Duplicate</lr-menu-item>
              <lr-menu-item>Archive</lr-menu-item>
            </lr-menu>
          </lr-dropdown>`,
        },
      ] as TableColumn<DemoRow>[]}
      .rows=${rows}></lr-table>
  `,
};


/** The admission ceiling is independent of the bounded DOM page size. */
export const RaisedRowLimit: StoryObj = {
  render: () => html`<lr-table
    caption="Extended client collection"
    max-rows="20000"
    page-size="100"
    .rowKey=${(row: DemoRow) => row.id}
    .columns=${columns}
    .rows=${Array.from({ length: 12_000 }, (_, index) => ({
      id: String(index), name: `Record ${index + 1}`, score: index % 100,
    }))}
  ></lr-table>`,
};

export const ReviewBeforePaging: Story = {
  name: 'Veto a page change while reviewing rows',
  render: () => html`
    <label><input type="checkbox" checked /> Keep this page open</label>
    <lr-table aria-label="Scores" pagination-mode="client" page-size="1"
      .columns=${columns} .rows=${rows}
      @lr-before-page-change=${(event: Event) => {
        const table = event.currentTarget as HTMLElement;
        if (table.previousElementSibling?.querySelector('input')?.checked) event.preventDefault();
      }}
    ></lr-table>`,
};

const linkedColumns: TableColumn<DemoRow>[] = [
  { key: 'name', label: 'Name', href: (r) => `#/accounts/${r.id}`, cell: (r) => r.name },
  { key: 'score', label: 'Score', align: 'end', cell: (r) => r.score },
];

/** `columns[].href(row)` renders each name as a real link; the header and rule tokens quiet the chrome. */
export const RowLinksAndQuietHeader: Story = {
  render: () => html`<lr-table
    aria-label="Accounts"
    style="--lr-table-header-font-weight: var(--lr-font-weight-normal); --lr-table-header-color: var(--lr-color-text-quiet); --lr-table-cell-border-color: var(--lr-color-border)"
    .columns=${linkedColumns}
    .rows=${rows}
    .rowKey=${(r: DemoRow) => r.id}
  ></lr-table>`,
};

/** `stack="auto"` turns each row into a card of label/value pairs in a narrow allocation. */
export const StackedOnNarrowAllocations: Story = {
  render: () => html`<div style="inline-size: 320px">
    <lr-table aria-label="Accounts" stack="auto" .columns=${columns} .rows=${rows} .rowKey=${(r: DemoRow) => r.id}></lr-table>
  </div>`,
};

const wrappedStackColumns: TableColumn<DemoRow>[] = [
  { key: 'name', label: 'Name', stackSpan: 'full', rowHeader: true, cell: (r) => r.name },
  { key: 'csv', label: 'CSV download', stackLabel: false, cell: (r) => html`<a download="score.csv" href=${'data:text/csv,' + r.score}>Download CSV</a>` },
  { key: 'text', label: 'Text download', stackLabel: false, cell: (r) => html`<a download="score.txt" href=${'data:text/plain,' + r.score}>Download text</a>` },
];

export const StackedWithInlineActions: Story = {
  render: () => html`<div style="inline-size: 320px">
    <lr-table caption="Account scores" stack="auto" stack-layout="wrap" stack-header="hidden"
      .columns=${wrappedStackColumns} .rows=${rows} .rowKey=${(r: DemoRow) => r.id}></lr-table>
  </div>`,
};

const statusColumns: TableColumn<DemoRow>[] = [
  { key: 'name', label: 'Name', rowHeader: true, cell: (r) => r.name },
  { key: 'score', label: 'Score', sortable: true, align: 'end', cell: (r) => r.score },
];

/** `stack-header="sortable"` keeps only the sortable headers above the cards; the caption spans them. */
export const StackedWithCompactSortStrip: Story = {
  render: () => html`<div style="inline-size: 390px">
    <lr-table caption="Quarterly accounts" stack="always" stack-header="sortable"
      .columns=${statusColumns} .rows=${rows} .rowKey=${(r: DemoRow) => r.id}></lr-table>
  </div>`,
};

/** Inside a container whose header already shows the title, `caption-display="hidden"` keeps the
 *  caption as the grid's accessible name without painting it a second time. */
export const HiddenCaptionInWidget: Story = {
  render: () => html`<lr-widget label="Quarterly accounts">
    <lr-table caption="Quarterly accounts" caption-display="hidden"
      .columns=${statusColumns} .rows=${rows} .rowKey=${(r: DemoRow) => r.id}></lr-table>
  </lr-widget>`,
};

/** `rowHeader` names each row from its first cell, `without-header-row` drops the column headings,
 *  and `rowAttributes` adds a `data-*` hook for row styling. */
export const RowHeadersWithoutHeaderRow: Story = {
  render: () => html`<lr-table caption="Account summary" without-header-row
    .columns=${statusColumns} .rows=${rows} .rowKey=${(r: DemoRow) => r.id}
    .rowAttributes=${(r: DemoRow) => ({ 'data-tier': r.score >= 80 ? 'high' : 'standard' })}></lr-table>`,
};

/** Auto layout: `minWidth` is honoured, and a select-editor column reserves its widest option label (`reserveEditWidth`), so the editor never clips or shifts the layout. */
export const SelectEditorColumnSizing: Story = {
  render: () => html`<lr-table caption="Status editing" style="--lr-table-cell-editor-radius: var(--lr-radius-pill)"
    .columns=${[
      { key: 'name', label: 'Name', minWidth: '10rem', cell: (r: DemoRow) => r.name },
      { key: 'id', label: 'Status', editTrigger: 'double-click', editType: 'select', editValue: () => 'on', cell: () => 'On',
        editOptions: [{ value: 'on', label: 'On' }, { value: 'paused', label: 'Paused until further notice' }] },
    ] as TableColumn<DemoRow>[]} .rows=${rows} .rowKey=${(r: DemoRow) => r.id}></lr-table>`,
};

const wrapColumns: TableColumn<DemoRow>[] = [
  { key: 'id', label: 'Reference', wrap: 'nowrap', cell: (r) => `ACC-2026-${r.id.toUpperCase()}-0001` },
  { key: 'name', label: 'Notes', wrap: 'wrap', width: '8rem', cell: (r) => `${r.name}-account-review-notes-without-spaces` },
  { key: 'score', label: 'Score', sortable: true, align: 'end', cell: (r) => r.score },
];

/** `columns[].wrap` per column, with the frame, line-height and sort-icon alignment tokens. */
export const ColumnWrapAndFrameTokens: Story = {
  render: () => html`<lr-table caption="Accounts" sort-key="score"
    style="--lr-table-caption-text-transform: uppercase; --lr-table-caption-letter-spacing: var(--lr-size-0-04em); --lr-table-border: var(--lr-border-width-thin) solid var(--lr-color-border); --lr-table-cell-line-height: 1.3; --lr-table-sort-icon-vertical-align: text-bottom; --lr-table-header-text-transform: uppercase; --lr-table-header-letter-spacing: var(--lr-size-0-04em); --lr-table-sort-icon-color: var(--lr-color-brand)"
    .columns=${wrapColumns} .rows=${rows} .rowKey=${(r: DemoRow) => r.id}></lr-table>`,
};

/** Detail cells, pagination and narrow-table actions can each follow a surface theme. */
export const DetailAndFooterTokens: Story = {
  render: () => html`
    <style>
      .table-footer-tokens {
        --lr-table-expanded-cell-bg: var(--lr-color-surface-raised);
        --lr-table-pagination-padding: var(--lr-space-s) var(--lr-space-m);
        --lr-table-more-button-hover-bg: var(--lr-color-surface-raised);
        --lr-table-more-button-border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
        --lr-table-reveal-columns-hover-bg: var(--lr-color-brand-quiet);
        --lr-table-reveal-columns-border: var(--lr-border-width-thin) solid var(--lr-color-brand);
      }
    </style>
    <lr-table
      class="table-footer-tokens"
      aria-label="Accounts and details"
      page-size="1"
      pagination-with-summary
      .columns=${columns}
      .rows=${rows}
      .rowKey=${(row: DemoRow) => row.id}
      .expandedRowKeys=${new Set([rows[0]!.id])}
      .expandedContent=${(row: DemoRow) => html`Details for ${row.name}`}
    ></lr-table>
    ${narrowStoryFrames((direction) => html`
      <lr-table
        class="table-footer-tokens"
        aria-label=${direction === 'rtl' ? 'موارد النشر' : 'Deployment resources'}
        has-more
        .columns=${narrowPriorityActionColumns}
        .rows=${detailRows}
      ></lr-table>
    `)}
  `,
};

export const HeaderSpacing: Story = {
  render: () => html`<lr-table aria-label="Scores" .rows=${rows} .columns=${columns}
    style="--lr-table-header-cell-padding:var(--lr-space-l) var(--lr-space-s);--lr-table-header-white-space:normal">
  </lr-table>`,
};
