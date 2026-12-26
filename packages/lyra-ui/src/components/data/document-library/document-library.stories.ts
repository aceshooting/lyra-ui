import { html, nothing } from "lit";
import type { Meta, StoryObj } from "@storybook/web-components-vite";
import "../../lr-document-library.js";
import type { LibraryDocument } from "./document-library.class.js";

const meta: Meta = {
  title: "DocumentLibrary",
  component: "lr-document-library",
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "A bounded searchable document inventory with unique nonempty first-wins document ids, controlled searchTerm, canonical sort request/commit events, and detached clone-owned readonly collections (including Date values). Documents, nested tags, selected ids, and tag filters are synchronously capped at 10,000 entries; reassign each collection after changing it. Selection/open events expose documentIds/documentId, and the view is built on lr-table, lr-chip-group, lr-input, lr-combobox, and lr-file-icon.",
      },
    },
  },
};
export default meta;
type Story = StoryObj;

const documents: LibraryDocument[] = [
  {
    id: "d1",
    name: "Alpha Overview.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    version: "v10",
    owner: "Jordan Lee",
    tags: ["onboarding", "handbook"],
    freshness: "fresh",
    updatedAt: "2024-06-01T00:00:00.000Z",
  },
  {
    id: "d2",
    name: "Zeta Runbook.pdf",
    mimeType: "application/pdf",
    version: "v2",
    owner: "Priya Nair",
    tags: ["ops", "runbook"],
    freshness: "stale",
    updatedAt: "2024-01-05T00:00:00.000Z",
  },
  {
    id: "d3",
    name: "Mid Spec.md",
    mimeType: "text/markdown",
    version: "v1",
    owner: "Alex Chen",
    tags: ["spec"],
    freshness: "aging",
    updatedAt: "2024-03-15T00:00:00.000Z",
  },
  {
    id: "d4",
    name: "Quarterly Metrics.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    version: "v5",
    owner: "Jordan Lee",
    tags: ["ops", "metrics"],
    freshness: "fresh",
    updatedAt: "2024-06-10T00:00:00.000Z",
  },
];

export const Default: Story = {
  render: () =>
    html`<lr-document-library .documents=${documents}></lr-document-library>`,
};

export const LimitedInventory: Story = {
  render: () => html`<lr-document-library max-documents="2" .documents=${documents}></lr-document-library>`,
};

export const WithSelection: Story = {
  render: () =>
    html`<lr-document-library
      .documents=${documents}
      .selectedDocumentIds=${["d1", "d4"]}
    ></lr-document-library>`,
};

export const ControlledSearchAndSort: Story = {
  parameters: {
    docs: {
      description: {
        story:
          "The public search-term/sort-key/sort-dir axes drive the initial view. Header activation emits a cancelable lr-sort-request followed by a committed lr-sort carrying the same sortKey/sortDir vocabulary.",
      },
    },
  },
  render: () => {
    const report = (event: CustomEvent): void => {
      const output = (event.currentTarget as HTMLElement).parentElement?.querySelector("output");
      if (output) output.textContent = `${event.type}: ${JSON.stringify(event.detail)}`;
    };
    return html`
      <div style="display:grid;gap:var(--lr-space-s)">
        <lr-document-library
          .documents=${documents}
          search-term="ops"
          sort-key="updatedAt"
          sort-dir="desc"
          @lr-sort-request=${report}
          @lr-sort=${report}
        ></lr-document-library>
        <output aria-live="polite">Activate a sortable header</output>
      </div>
    `;
  },
};

/** Search, tag, and checkbox native/prefixed value events plus the tag combobox's show/hide
 * lifecycle stop inside the component. Interact with the inventory; the log receives only the
 * documented library-level filter and selection events. */
export const TranslatedHostEvents: Story = {
  render: () => {
    const report = (event: Event): void => {
      const output = (event.currentTarget as HTMLElement).querySelector(
        "output"
      );
      if (output) output.textContent = `Received ${event.type}`;
    };
    return html`
      <div
        style="display:grid;gap:var(--lr-space-s)"
        @lr-filter-change=${report}
        @lr-selection-change=${report}
        @input=${report}
        @lr-input=${report}
        @lr-change=${report}
        @change=${report}
        @lr-show=${report}
        @lr-after-show=${report}
        @lr-hide=${report}
        @lr-after-hide=${report}
      >
        <lr-document-library .documents=${documents}></lr-document-library>
        <output aria-live="polite"
          >Interact with a library filter or checkbox</output
        >
      </div>
    `;
  },
};

export const Empty: Story = {
  render: () => html`<lr-document-library></lr-document-library>`,
};

export const LoadFailed: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Listen for lr-retry-request to start a new load. Call preventDefault() to keep the error visible while the host controls retry timing.',
      },
    },
  },
  name: "Load failed (error)",
  render: () => html`<lr-document-library
    error
    error-description="Check your connection and retry."
    .documents=${documents}
  ></lr-document-library>`,
};

export const NarrowAllocation: Story = {
  name: "Document inventory at a 320px allocation",
  parameters: {
    docs: {
      description: {
        story:
          "At a 320px allocation, the low-priority tags/freshness/updated columns hide (via lr-table's own priority mechanism) and only select/type/name stay visible, mirroring lr-table's own narrow-container story.",
      },
    },
  },
  render: () => html`
    <div style="inline-size:320px; max-inline-size:100%;">
      <lr-document-library .documents=${documents}></lr-document-library>
    </div>
  `,
};

/** Undefined optional tags are omitted; removing the query shows the complete inventory. */
export const OptionalTagsAndSearchRemoval: Story = {
  render: () => html`
    <div>
      <button type="button" @click=${(event: Event) => (event.currentTarget as HTMLElement).parentElement!.querySelector('lr-document-library')!.removeAttribute('search-term')}>Clear search attribute</button>
      <lr-document-library search-term="Alpha" .documents=${[
        { id: 'alpha', name: 'Alpha', tags: undefined },
        { id: 'beta', name: 'Beta' },
      ]}></lr-document-library>
    </div>
  `,
};

/** `size` puts the toolbar's own search field and tag filter on the library's one control ladder
 *  together, by forwarding the tier to the composed `<lr-input>` and `<lr-combobox>` -- the only
 *  way to reach controls that resolve their tier inside their own shadow roots. Both spellings of
 *  every tier are accepted, and the two controls stay on the same tier as each other so the
 *  toolbar row never goes ragged. Leaving `size` unset keeps both on their own `m` default, which
 *  is the library shown last. */
export const SearchSizeTiers: Story = {
  name: 'Size tiers',
  render: () => html`
    <div style="display:grid; gap:var(--lr-space-l);">
      ${(['s', 'm', 'l', undefined] as const).map(
        (size) => html`
          <lr-document-library
            size=${size ?? nothing}
            .documents=${documents}
          ></lr-document-library>
        `
      )}
    </div>
  `,
};

/** Distinct tag facets stop at 500; the visible notice counts the remaining tags. */
export const BoundedTagFacets: Story = {
  render: () => html`<lr-document-library
    .documents=${Array.from({ length: 600 }, (_, index) => ({ id: `document-${index}`, name: `Document ${index}`, tags: [`tag-${String(index).padStart(3, '0')}`] }))}
  ></lr-document-library>`,
};

/** Generated logical rows demonstrate paging without allocating the inventory. */
const millionDocumentSource: import('./document-library.class.js').DocumentLibrarySource = {
  revision: 1,
  async query({ pageNumber, pageSize, query, signal }) {
    await new Promise(resolve => setTimeout(resolve, 40));
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const term = query.searchTerm.trim();
    const index = /^\d+$/.test(term) ? Number(term) : -1;
    const total = term ? (index >= 0 && index < 1_000_000 ? 1 : 0) : 1_000_000;
    const rows = Array.from({ length: Math.min(pageSize, Math.max(0, total - (pageNumber - 1) * pageSize)) }, (_, offset) => {
      const order = term ? index : query.sortDir === 'desc' ? 999_999 - (pageNumber - 1) * pageSize - offset : (pageNumber - 1) * pageSize + offset;
      return { key: `document-${order}`, order, value: { id: `document-${order}`, name: `Document ${order}`, tags: ['published'] } };
    });
    return { total, rows, tags: { total: 1, values: [{ key: 'published', label: 'Published', count: 1_000_000 }], unavailableSelected: [] } };
  },
  async lookup(keys) { return keys.map(key => { const order = Number(key.slice(9)); return { key, order, value: { id: key, name: `Document ${order}`, tags: ['published'] } }; }); },
  async locate(key, query) { const order = Number(key.slice(9)); return query.searchTerm.trim() ? (String(order) === query.searchTerm.trim() ? 0 : null) : query.sortDir === 'desc' ? 999_999 - order : order; },
};
export const MillionSource: Story = {
  render: () => html`<p>Browse one million generated documents. Search by an exact document number, from 0 to 999999.</p><lr-document-library .dataSource=${millionDocumentSource}></lr-document-library>`,
};

/** A host adapter returns opaque batches directly; it need not invent numeric page positions. */
export const OpaqueCursorBatches: Story = {
  parameters: { docs: { description: { story:
    'Unknown totals stay unknown. Next follows an opaque continuation; Previous refetches a retained batch. The second batch fails once so Retry repeats it. Changing the listing scope clears selected-ID intent. No facet catalogue is inferred from rows.',
  } } },
  render: () => {
    const providers = new Map<string, import('./document-library.class.js').DocumentLibraryCursorSource>();
    for (const scope of ['handbook', 'reports']) {
      let retry = true;
      const first = { id: `${scope}-overview`, name: `${scope} overview`, tags: ['reference'] };
      const final = { id: `${scope}-notes`, name: `${scope} notes`, tags: ['notes'] };
      providers.set(scope, {
        scope, revision: 'initial',
        query: async ({ cursor, query, signal }) => {
          if (signal.aborted) throw new Error('Request aborted');
          if (cursor === ' continuation / + ? = ' && retry) { retry = false; throw new Error('Temporary load failure'); }
          // This demonstration adapter supports the initial query only; unsupported query changes
          // fail explicitly instead of filtering a partial batch as though it were the whole source.
          if (query.searchTerm || query.tagFilter.length || query.filter || query.sortKey !== 'name' || query.sortDir !== 'asc') throw new Error('Unsupported demonstration query');
          if (cursor === null) return { rows: [{ key: first.id, value: first }], nextCursor: ' continuation / + ? = ' };
          if (cursor === ' continuation / + ? = ') return { rows: [], nextCursor: ' terminal / + ? = ' };
          if (cursor === ' terminal / + ? = ') return { rows: [{ key: final.id, value: final }], nextCursor: null };
          throw new Error('Unknown continuation');
        },
      });
    }
    return html`<div>
      <label>Listing <select @change=${(event: Event) => {
        const select = event.currentTarget as HTMLSelectElement;
        const library = select.closest('div')?.querySelector<import('./document-library.class.js').LyraDocumentLibrary>('lr-document-library');
        if (library) library.cursorSource = providers.get(select.value);
      }}><option value="handbook">Handbook</option><option value="reports">Reports</option></select></label>
      <lr-document-library .cursorSource=${providers.get('handbook')} .sourcePageSize=${2}></lr-document-library>
    </div>`;
  },
};
