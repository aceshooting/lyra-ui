import { html, nothing, type TemplateResult } from 'lit';
import type { LyraPageResult } from '../../../data-sources.js';
import { formatLocaleNumber } from '../../../internal/locale-number.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import { SourcePageController, resolveSourceSelection, sourceFailure } from '../../../internal/source-page-controller.js';
import { normalizeSourcePageNumber, normalizeSourcePageSize, SourceQueryInputs } from '../../../internal/source-paging.js';
import type { TableSortDirection } from '../table/table.class.js';
import {
  MAX_TAG_FACETS,
  projectSourceDocument,
  type DocumentLibrarySource,
  type DocumentLibrarySourceQuery,
  type LibraryDocument,
  type LyraDocumentLibraryEventMap,
} from './document-library-support.js';
import type { LibraryDocumentSortKey } from './document-library-types.js';

export interface DocumentLibraryPageSourceHost extends LyraElement<LyraDocumentLibraryEventMap> {
  readonly dataSource: DocumentLibrarySource | undefined;
  sourcePageNumber: number;
  readonly sourcePageSize: number;
  readonly query: string;
  tagFilter: readonly string[];
  readonly sortKey: LibraryDocumentSortKey;
  readonly sortDir: TableSortDirection;
  readonly filter?: (document: LibraryDocument, query: string) => boolean;
}

export interface DocumentLibraryPageSourceHooks {
  readonly locale: () => string;
  readonly localize: LyraElement<LyraDocumentLibraryEventMap>['localize'];
  readonly emit: LyraElement<LyraDocumentLibraryEventMap>['emit'];
  readonly isSourceMode: () => boolean;
  readonly explicitRefresh: () => number;
  readonly ensurePageScope: () => void;
  readonly readSelectedIds: () => readonly string[];
  readonly writeSelectedIds: (ids: readonly string[]) => void;
  readonly selectionCountText: () => string;
  readonly announce: (text: string) => void;
}

/** Coordinates counted page-source requests, tag facets, and global selection resolution. */
export class DocumentLibraryPageSourceController {
  epoch = 0;
  syncing = false;
  inputs?: readonly unknown[];
  readonly queryInputs = new SourceQueryInputs();
  failure: unknown;
  result?: LyraPageResult<LibraryDocument>;
  rows: LibraryDocument[] = [];
  tags: string[] = [];
  facetLabels = new Map<string, string>();
  selectionInputs?: readonly unknown[];
  selectionEvent?: readonly string[];
  lifecycleVersion = 0;
  filterEvent = false;
  selectionAnnouncement = '';
  announcementInitialized = false;

  readonly pages: SourcePageController<LibraryDocument, DocumentLibrarySourceQuery>;

  constructor(
    private readonly host: DocumentLibraryPageSourceHost,
    private readonly hooks: DocumentLibraryPageSourceHooks,
  ) {
    this.pages = new SourcePageController<LibraryDocument, DocumentLibrarySourceQuery>(host, {
      normalizeRecord: (record, isCurrent) => projectSourceDocument(record, isCurrent),
      validateMetadata: (result, query) => {
        if (
          !result.tags ||
          query.tagFilter.length > MAX_TAG_FACETS ||
          result.tags.unavailableSelected.some((key) => !query.tagFilter.includes(key))
        )
          throw new TypeError('Invalid document source facets');
      },
      onChange: () => {
        this.host.requestUpdate('sourceStateVersion', null);
      },
    });
  }

  get total(): number | null {
    return this.hooks.isSourceMode() ? this.pages.state.result?.total ?? null : null;
  }

  invalidateSelection(): void {
    this.lifecycleVersion += 1;
    this.selectionInputs = undefined;
    this.selectionEvent = undefined;
    this.filterEvent = false;
    this.announcementInitialized = false;
  }

  resetForCursor(): void {
    this.pages.bind(undefined);
    this.inputs = undefined;
    this.selectionInputs = undefined;
    this.rows = [];
    this.tags = [];
    this.result = undefined;
    this.selectionEvent = undefined;
    this.filterEvent = false;
  }

  retry(): void {
    if (!this.hooks.isSourceMode()) return;
    this.inputs = undefined;
    this.sync();
    this.host.requestUpdate('sourceStateVersion', null);
  }

  connect(): void {
    if (this.hooks.isSourceMode()) {
      this.selectionInputs = undefined;
      this.syncSelection();
    }
  }

  adopted(): void {
    this.pages.adopted();
  }

  sync(): void {
    if (!this.pages || this.syncing) return;
    this.syncing = true;
    try {
      if (!this.hooks.isSourceMode()) {
        if (this.inputs) this.pages.bind(undefined);
        this.inputs = undefined;
        this.queryInputs.clear();
        this.selectionInputs = undefined;
        this.selectionEvent = undefined;
        this.filterEvent = false;
        this.result = undefined;
        this.rows = [];
        this.tags = [];
        this.failure = undefined;
        return;
      }
      this.hooks.ensurePageScope();
      const source = this.host.dataSource!;
      const epoch = this.epoch + this.hooks.explicitRefresh();
      const size = normalizeSourcePageSize(this.host.sourcePageSize);
      let page = normalizeSourcePageNumber(this.host.sourcePageNumber, size);
      const queryInputs = [
        this.host.query,
        this.host.tagFilter,
        this.host.sortKey,
        this.host.sortDir,
        this.host.filter,
        size,
      ];
      if (this.queryInputs.changed(queryInputs)) {
        page = 1;
        this.host.sourcePageNumber = 1;
      }
      const revision = source.revision;
      const locale = this.hooks.locale();
      const inputs = [source, revision, epoch, locale, ...queryInputs, page];
      if (this.inputs && inputs.every((value, index) => value === this.inputs![index])) return;
      if (this.inputs && inputs.slice(0, 3).some((value, index) => value !== this.inputs![index])) {
        this.selectionEvent = undefined;
        this.filterEvent = false;
      }
      this.inputs = inputs;
      this.failure = undefined;
      this.rows = [];
      this.tags = [];
      this.result = undefined;
      this.pages.bind({ source, revision, epoch, locale });
      if (this.host.tagFilter.length > MAX_TAG_FACETS) throw new RangeError('Too many source facets');
      const query: DocumentLibrarySourceQuery = Object.freeze({
        searchTerm: this.host.query ?? '',
        tagFilter: this.host.tagFilter,
        sortKey: this.host.sortKey,
        sortDir: this.host.sortDir,
        filter: this.host.filter,
      });
      void this.pages.request(query, page, size);
      this.syncSelection();
    } catch (error) {
      this.pages.bind(undefined);
      this.rows = [];
      this.tags = [];
      this.result = undefined;
      this.failure = sourceFailure(error);
    } finally {
      this.syncing = false;
    }
  }

  syncSelection(): void {
    if (!this.hooks.isSourceMode() || this.failure) return;
    const ids = this.hooks.readSelectedIds();
    const source = this.host.dataSource;
    const epoch = this.epoch + this.hooks.explicitRefresh();
    const inputs = [source, source?.revision, epoch, ids];
    if (this.selectionInputs && inputs.every((value, index) => value === this.selectionInputs![index])) return;
    this.selectionInputs = inputs;
    const owner = this.host.ownerDocument;
    const lifecycle = this.lifecycleVersion;
    void resolveSourceSelection(this.pages, ids).then((records) => {
      if (
        !records ||
        lifecycle !== this.lifecycleVersion ||
        !this.host.isConnected ||
        this.host.ownerDocument !== owner ||
        this.host.dataSource !== source ||
        epoch !== this.epoch + this.hooks.explicitRefresh() ||
        this.hooks.readSelectedIds() !== ids
      )
        return;
      const retained = new Set(records.map((record) => record.key));
      const accepted = Object.freeze(ids.filter((id) => retained.has(id)));
      if (accepted.length !== ids.length) {
        this.hooks.writeSelectedIds(accepted);
        this.selectionInputs = undefined;
      }
      if (this.selectionEvent === ids) {
        this.selectionEvent = undefined;
        this.hooks.announce(this.hooks.selectionCountText());
        const documentIds = Object.freeze([...this.hooks.readSelectedIds()]);
        this.hooks.emit('lr-selection-change', Object.freeze({ documentIds, selectedRowKeys: documentIds }));
      }
      this.host.requestUpdate('sourceStateVersion', null);
    });
  }

  acceptPage(): void {
    const result = this.pages.state.result;
    if (!result) {
      // The page controller dropped the page (a real reconnect or adoption replays the request, or
      // it failed): the previous page's rows and facets must not stay on screen meanwhile.
      if (this.result) {
        this.result = undefined;
        this.rows = [];
        this.tags = [];
        this.facetLabels = new Map();
      }
      return;
    }
    if (result === this.result) return;
    this.result = result;
    this.rows = result.rows.map((record) => record.value);
    this.tags = result.tags!.values.map((facet) => facet.key);
    this.facetLabels = new Map(result.tags!.values.map((facet) => [facet.key, facet.label]));
    const removed = new Set(result.tags!.unavailableSelected);
    if (this.host.tagFilter.some((key) => removed.has(key))) {
      this.host.tagFilter = this.host.tagFilter.filter((key) => !removed.has(key));
      return;
    }
    if (this.host.sourcePageNumber !== this.pages.state.pageNumber) {
      this.syncing = true;
      this.host.sourcePageNumber = this.pages.state.pageNumber;
      this.syncing = false;
      this.inputs = this.inputs ? [...this.inputs.slice(0, -1), this.pages.state.pageNumber] : undefined;
    }
    if (this.filterEvent) {
      this.filterEvent = false;
      this.hooks.announce(
        this.hooks.localize('viewerSearchMatchCount', undefined, {
          count: formatLocaleNumber(this.hooks.locale(), result.total),
          pluralCount: result.total,
        }),
      );
      this.hooks.emit(
        'lr-filter-change',
        Object.freeze({
          query: this.host.query ?? '',
          searchTerm: this.host.query ?? '',
          tags: Object.freeze([...this.host.tagFilter]),
          matchCount: result.total,
        }),
      );
    }
  }

  announceSelectionStatus(): void {
    const status =
      this.hooks.isSourceMode() && this.pages.state.selectionError
        ? this.hooks.localize('sourceSelectionFailed')
        : this.hooks.isSourceMode() && this.pages.state.selectionPending
          ? this.hooks.localize('sourceSelectionLoading')
          : '';
    if (this.announcementInitialized && status && status !== this.selectionAnnouncement) {
      this.hooks.announce(status);
    }
    this.announcementInitialized = true;
    this.selectionAnnouncement = status;
  }

  renderSelectionStatus(): TemplateResult | typeof nothing {
    if (
      !this.hooks.isSourceMode() ||
      (!this.pages.state.selectionPending && !this.pages.state.selectionError)
    )
      return nothing;
    return html`<p part="selection-status">${this.hooks.localize(
      this.pages.state.selectionPending ? 'sourceSelectionLoading' : 'sourceSelectionFailed',
    )}${this.pages.state.selectionError
      ? html` <button type="button" part="selection-retry" @click=${() => {
          this.selectionInputs = undefined;
          this.syncSelection();
        }}>${this.hooks.localize('retry')}</button>`
      : nothing}</p>`;
  }
}
