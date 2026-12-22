import { html, nothing, type TemplateResult } from 'lit';
import type { LyraCursorNavigationState } from '../../../data-sources.js';
import { activeElementIn } from '../../../internal/active-element.js';
import { readDateEpochMs } from '../../../internal/dom-guards.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import { SourceCursorController } from '../../../internal/source-cursor-controller.js';
import { sourcePageScope } from '../../../internal/source-page-scope.js';
import { normalizeSourcePageSize } from '../../../internal/source-paging.js';
import type { TableSortCommitDetail, TableSortDirection, TableSortRequestDetail } from '../table/table.class.js';
import { cursorIds } from './document-library-cursor.js';
import {
  cursorQuery,
  MAX_LIBRARY_COLLECTION_ENTRIES,
  MAX_TAG_FACETS,
  projectSourceValue,
  type DocumentLibraryCursorSource,
  type DocumentLibrarySource,
  type DocumentLibrarySourceQuery,
  type LibraryDocument,
  type LyraDocumentLibraryEventMap,
} from './document-library-support.js';
import type { LibraryDocumentSortKey } from './document-library-types.js';

export interface DocumentLibraryCursorHost extends LyraElement<LyraDocumentLibraryEventMap> {
  readonly cursorSource: DocumentLibraryCursorSource | undefined;
  readonly dataSource: DocumentLibrarySource | undefined;
  readonly sourcePageSize: number;
  readonly searchTerm: string;
  readonly tagFilter: readonly string[];
  sortKey: LibraryDocumentSortKey;
  sortDir: TableSortDirection;
  readonly filter?: (document: LibraryDocument, query: string) => boolean;
  readonly loading: boolean;
  error: boolean;
}

export interface DocumentLibraryCursorHooks {
  readonly locale: () => string;
  readonly localize: LyraElement<LyraDocumentLibraryEventMap>['localize'];
  readonly emit: LyraElement<LyraDocumentLibraryEventMap>['emit'];
  readonly explicitRefresh: () => number;
  readonly ensurePageScope: () => void;
  readonly resetCountedSource: () => void;
  readonly readSelection: () => { current: readonly string[]; source: unknown };
  readonly writeSelection: (ids: readonly string[]) => void;
  readonly readTagFilter: () => { current: readonly string[]; source: unknown };
  readonly writeTagFilter: (tags: readonly string[]) => void;
  readonly announce: (text: string) => void;
}

/** Coordinates opaque-cursor batch loading, bounded history navigation, retry, and cursor sorting. */
export class DocumentLibraryCursorController {
  epoch = 0;
  bindingVersion = 0;
  selectionVersion = 0;
  inputs?: readonly unknown[];
  scope?: string;
  rows: LibraryDocument[] = [];
  readonly documents = new WeakSet<LibraryDocument>();
  readonly batches = new WeakSet<LibraryDocument[]>();
  acceptedRows?: object;
  selectionInvalid = false;
  tagInvalid = false;
  request: Promise<boolean> = Promise.resolve(false);
  announceTransition = false;
  retryActive = false;
  sortVersion = 0;
  sortBatch = false;
  sortProposal?: {
    readonly version: number;
    readonly binding: number;
    readonly owner: Document;
    readonly table: EventTarget | null;
    readonly key: LibraryDocumentSortKey;
    readonly direction: TableSortDirection;
  };

  readonly pages: SourceCursorController<LibraryDocument, DocumentLibrarySourceQuery>;

  constructor(
    private readonly host: DocumentLibraryCursorHost,
    private readonly hooks: DocumentLibraryCursorHooks,
  ) {
    this.pages = new SourceCursorController<LibraryDocument, DocumentLibrarySourceQuery>(host, {
      normalizeRecord: (key, raw, current) => {
        const projected = projectSourceValue(key, raw, current);
        const epoch = readDateEpochMs(projected.value.updatedAt);
        if (epoch !== undefined) {
          const updatedAt = Number.isFinite(epoch) ? new Date(epoch).toISOString() : '';
          return {
            value: Object.freeze({ ...projected.value, updatedAt }),
            textUnits: projected.textUnits + updatedAt.length,
          };
        }
        return projected;
      },
      onChange: () => {
        this.host.requestUpdate('sourceStateVersion', null);
      },
    });
  }

  get active(): boolean {
    return this.host.cursorSource !== undefined;
  }

  get navigation(): LyraCursorNavigationState {
    const state = this.pages.state.navigation;
    if (!this.active) return state;
    if (this.host.error || this.host.loading) {
      return Object.freeze({
        ...state,
        status: this.host.error ? 'error' : 'loading',
        canGoBack: false,
        canGoForward: false,
        atEnd: false,
      });
    }
    return state;
  }

  onSourceAssigned(value: DocumentLibraryCursorSource | undefined): void {
    this.epoch += 1;
    if (value === undefined) {
      this.selectionInvalid = false;
      this.tagInvalid = false;
    }
  }

  connect(): void {
    if (this.active) {
      this.inputs = undefined;
      this.sync();
    }
  }

  disconnect(): void {
    this.bindingVersion += 1;
    this.inputs = undefined;
    this.rows = [];
    this.pages.invalidate();
    this.announceTransition = false;
  }

  adopted(): void {
    this.bindingVersion += 1;
    this.inputs = undefined;
    this.rows = [];
    this.pages.invalidate();
    this.sync();
  }

  next(): Promise<boolean> {
    if (!this.active || !this.navigation.canGoForward) return Promise.resolve(false);
    if (!this.prepareTransition()) return Promise.resolve(false);
    return this.pages.next();
  }

  previous(): Promise<boolean> {
    if (!this.active || !this.navigation.canGoBack) return Promise.resolve(false);
    if (!this.prepareTransition()) return Promise.resolve(false);
    return this.pages.previous();
  }

  restart(): Promise<boolean> {
    if (
      !this.active ||
      this.host.dataSource !== undefined ||
      this.host.loading ||
      this.host.error ||
      !this.host.isConnected
    )
      return Promise.resolve(false);
    if (!this.prepareTransition()) return Promise.resolve(false);
    const transaction = this.bindingVersion + 1;
    this.epoch += 1;
    this.sync();
    if (this.bindingVersion !== transaction) return Promise.resolve(false);
    this.announceTransition = true;
    return this.request;
  }

  prepareTransition(): boolean {
    const transaction = this.bindingVersion;
    const owner = this.host.ownerDocument;
    this.rehomeFocus();
    if (transaction !== this.bindingVersion || !this.host.isConnected || this.host.ownerDocument !== owner)
      return false;
    this.announceTransition = true;
    this.rows = [];
    this.acceptedRows = undefined;
    return true;
  }

  rehomeFocus(): void {
    const table = this.host.renderRoot?.querySelector<HTMLElement>('[part="table"]');
    const active = activeElementIn(table?.shadowRoot);
    if (active) {
      this.host.renderRoot.querySelector<HTMLElement>('[part="cursor-navigation"]')?.focus();
    }
  }

  sync(): void {
    if (!this.pages) return;
    const source = this.host.cursorSource;
    if (source === undefined && this.inputs?.[0] === undefined) return;
    const inputs = [
      source,
      this.host.dataSource,
      this.epoch,
      this.hooks.explicitRefresh(),
      this.hooks.locale(),
      this.host.searchTerm,
      this.host.tagFilter,
      this.host.sortKey,
      this.host.sortDir,
      this.host.filter,
      normalizeSourcePageSize(this.host.sourcePageSize),
      this.host.loading,
      this.host.error,
    ];
    if (this.inputs && inputs.every((value, index) => value === this.inputs![index])) return;
    const transaction = ++this.bindingVersion;
    const selectionVersion = this.selectionVersion;
    const current = (): boolean => transaction === this.bindingVersion && this.host.cursorSource === source;
    this.inputs = inputs;
    this.announceTransition = false;
    this.rehomeFocus();
    if (!current()) return;
    this.rows = [];
    this.acceptedRows = undefined;
    this.pages.invalidate();
    if (!current()) return;
    if (source === undefined) {
      this.selectionInvalid = false;
      this.tagInvalid = false;
      return;
    }
    // Retire the counted route before a cursor request can acquire its shared page permit.
    this.hooks.resetCountedSource();
    if (!current()) return;
    try {
      if (
        this.host.dataSource !== undefined ||
        source === null ||
        (typeof source !== 'object' && typeof source !== 'function')
      )
        throw new TypeError('Conflicting or invalid cursor source');
      const revision = source.revision;
      if (!current()) return;
      const scope = source.scope;
      if (!current()) return;
      if (typeof scope !== 'string' || scope.length === 0 || scope.length > 8192)
        throw new TypeError('Invalid cursor scope');
      if (this.scope !== undefined && this.scope !== scope && selectionVersion === this.selectionVersion) {
        this.selectionVersion += 1;
        this.hooks.writeSelection(Object.freeze([]));
        this.selectionInvalid = false;
      }
      if (!current()) return;
      this.scope = scope;
      if (this.selectionInvalid || this.tagInvalid) throw new TypeError('Invalid cursor input');
      const selectedVersion = this.selectionVersion;
      const selState = this.hooks.readSelection();
      let selected: readonly string[];
      try {
        selected = cursorIds(
          selState.source ?? selState.current,
          MAX_LIBRARY_COLLECTION_ENTRIES,
          () => current() && selectedVersion === this.selectionVersion,
        );
      } catch (error) {
        if (!current()) return;
        if (selectedVersion === this.selectionVersion) {
          // Marks the selection as the cause, so the next valid assignment retries the source.
          this.selectionInvalid = true;
          throw error;
        }
        // A controlled assignment made by reflection already admitted its own detached snapshot.
        selected = this.hooks.readSelection().current;
      }
      const tagState = this.hooks.readTagFilter();
      const query = cursorQuery(
        {
          searchTerm: this.host.searchTerm ?? '',
          tagFilter: (tagState.source ?? tagState.current) as readonly string[],
          sortKey: this.host.sortKey,
          sortDir: this.host.sortDir,
          filter: this.host.filter,
        } as DocumentLibrarySourceQuery,
        current,
      );
      if (!current()) return;
      if (this.selectionInvalid) throw new TypeError('Invalid cursor selection');
      if (selectedVersion === this.selectionVersion) {
        this.hooks.writeSelection(selected);
      }
      this.hooks.writeTagFilter(query.tagFilter);
      // Keep the fingerprints aligned with the owned snapshots without scheduling another query.
      this.inputs = [
        source,
        this.host.dataSource,
        this.epoch,
        this.hooks.explicitRefresh(),
        this.hooks.locale(),
        this.host.searchTerm,
        query.tagFilter,
        this.host.sortKey,
        this.host.sortDir,
        this.host.filter,
        normalizeSourcePageSize(this.host.sourcePageSize),
        this.host.loading,
        this.host.error,
      ];
      this.hooks.ensurePageScope();
      this.pages.bind({ source, revision, scope, epoch: transaction, locale: this.hooks.locale() });
      if (!current()) return;
      if (this.host.loading || this.host.error || !this.host.isConnected) return;
      this.request = this.pages.request(query, normalizeSourcePageSize(this.host.sourcePageSize));
    } catch {
      if (current()) {
        this.pages.fail();
        this.request = Promise.resolve(false);
      }
    }
  }

  acceptPage(): void {
    const state = this.pages.state;
    if (state.navigation.status !== 'ready' || this.host.loading || this.host.error) {
      this.rows = [];
      this.acceptedRows = undefined;
      return;
    }
    if (this.acceptedRows !== state.rows) {
      this.acceptedRows = state.rows;
      this.rows = state.rows.map((record) => record.value);
      this.batches.add(this.rows);
      for (const document of this.rows) this.documents.add(document);
    }
  }

  writeSelection(value: readonly string[]): void {
    const version = ++this.selectionVersion;
    const binding = this.bindingVersion;
    const current = (): boolean => version === this.selectionVersion && binding === this.bindingVersion;
    try {
      const snapshot = cursorIds(value, MAX_LIBRARY_COLLECTION_ENTRIES, current);
      if (!current()) return;
      const previous = this.hooks.readSelection().current;
      this.hooks.writeSelection(snapshot);
      const recovering = this.selectionInvalid;
      this.selectionInvalid = false;
      if (recovering) {
        this.inputs = undefined;
        this.sync();
      }
      this.host.requestUpdate('selectedDocumentIds', previous);
    } catch {
      if (current()) {
        this.selectionInvalid = true;
        this.pages.fail();
        this.host.requestUpdate('sourceStateVersion', null);
      }
    }
  }

  writeTagFilter(value: readonly string[]): void {
    const version = ++this.bindingVersion;
    try {
      const snapshot = cursorIds(value, MAX_TAG_FACETS, () => version === this.bindingVersion);
      if (version !== this.bindingVersion) return;
      const previous = this.hooks.readTagFilter().current;
      this.hooks.writeTagFilter(snapshot);
      const recovering = this.tagInvalid;
      this.tagInvalid = false;
      if (recovering) {
        this.inputs = undefined;
        this.sync();
      }
      this.host.requestUpdate('tagFilter', previous);
    } catch {
      if (version === this.bindingVersion) {
        this.tagInvalid = true;
        this.pages.fail();
        this.host.requestUpdate('sourceStateVersion', null);
      }
    }
  }

  handleRetry(): void {
    if (this.retryActive || this.host.loading || !this.host.isConnected) return;
    this.retryActive = true;
    const transaction = this.bindingVersion;
    const owner = this.host.ownerDocument;
    try {
      const proposal = this.hooks.emit('lr-retry-request', null, { cancelable: true });
      if (
        proposal.defaultPrevented ||
        transaction !== this.bindingVersion ||
        !this.host.isConnected ||
        this.host.ownerDocument !== owner
      )
        return;
      if (!this.prepareTransition()) return;
      if (this.host.error) this.host.error = false;
      else if (this.pages.state.navigation.status === 'error') void this.pages.retry();
    } finally {
      this.retryActive = false;
    }
  }

  handleSortRequest(
    event: CustomEvent<TableSortRequestDetail>,
    detail: { readonly phase: 'request'; readonly sortKey: LibraryDocumentSortKey; readonly sortDir: TableSortDirection },
  ): void {
    const version = ++this.sortVersion;
    const binding = this.bindingVersion;
    const owner = this.host.ownerDocument;
    this.sortProposal = undefined;
    if (!this.host.isConnected) {
      event.preventDefault();
      return;
    }
    const proposal = this.hooks.emit('lr-sort-request', detail, { cancelable: true });
    if (
      proposal.defaultPrevented ||
      version !== this.sortVersion ||
      binding !== this.bindingVersion ||
      !this.host.isConnected ||
      this.host.ownerDocument !== owner ||
      !sourcePageScope(this.host)?.isCurrent()
    ) {
      event.preventDefault();
      return;
    }
    this.sortProposal = {
      version,
      binding,
      owner,
      table: event.currentTarget,
      key: detail.sortKey,
      direction: detail.sortDir,
    };
  }

  handleSortCommit(event: CustomEvent<TableSortCommitDetail>): void {
    const proposal = this.sortProposal;
    this.sortProposal = undefined;
    if (
      !proposal ||
      proposal.version !== this.sortVersion ||
      proposal.binding !== this.bindingVersion ||
      proposal.table !== event.currentTarget ||
      proposal.key !== event.detail.sortKey ||
      proposal.direction !== event.detail.sortDir ||
      !this.host.isConnected ||
      proposal.owner !== this.host.ownerDocument ||
      !sourcePageScope(this.host)?.isCurrent()
    )
      return;
    this.sortBatch = true;
    try {
      this.host.sortKey = proposal.key;
      if (proposal.binding !== this.bindingVersion || !this.host.isConnected || proposal.owner !== this.host.ownerDocument)
        return;
      this.host.sortDir = proposal.direction;
    } finally {
      this.sortBatch = false;
    }
    if (proposal.binding !== this.bindingVersion || !this.host.isConnected || proposal.owner !== this.host.ownerDocument)
      return;
    const expected =
      proposal.binding +
      (this.inputs?.[7] !== this.host.sortKey || this.inputs?.[8] !== this.host.sortDir ? 1 : 0);
    this.sync();
    if (
      this.bindingVersion !== expected ||
      !this.host.isConnected ||
      proposal.owner !== this.host.ownerDocument ||
      this.host.sortKey !== proposal.key ||
      this.host.sortDir !== proposal.direction
    )
      return;
    this.announceTransition = true;
    this.hooks.emit(
      'lr-sort',
      Object.freeze({ phase: 'commit', sortKey: proposal.key, sortDir: proposal.direction } as const),
    );
  }

  announceAfterUpdate(): void {
    if (!this.active) return;
    const state = this.pages.state;
    if (this.announceTransition && (state.navigation.status === 'error' || state.navigation.atEnd)) {
      this.announceTransition = false;
      this.hooks.announce(
        this.hooks.localize(
          state.navigation.status === 'error'
            ? 'documentLibraryCursorFailed'
            : 'documentLibraryCursorEnd',
        ),
      );
    }
    if (state.navigation.status === 'ready') this.announceTransition = false;
  }

  renderNavigation(): TemplateResult {
    const navigation = this.navigation;
    const blocked = this.host.loading || this.host.error || this.host.dataSource !== undefined;
    return html`<nav part="cursor-navigation" tabindex="-1" aria-label=${this.hooks.localize('documentLibraryCursorNavigation')}>
      <button type="button" part="cursor-previous" aria-disabled=${String(!navigation.canGoBack)}
        @click=${() => { void this.previous(); }}>${this.hooks.localize('previous')}</button>
      <button type="button" part="cursor-next" aria-disabled=${String(!navigation.canGoForward)}
        @click=${() => { void this.next(); }}>${this.hooks.localize('next')}</button>
      <button type="button" part="cursor-restart" aria-disabled=${String(blocked)}
        @click=${() => { void this.restart(); }}>${this.hooks.localize('documentLibraryCursorRestart')}</button>
      <span part="cursor-status">${navigation.atEnd
        ? html`<span>${this.hooks.localize('documentLibraryCursorEnd')}</span>`
        : nothing}${navigation.historyTruncated
        ? html`<span>${this.hooks.localize('documentLibraryCursorHistoryLimit')}</span>`
        : nothing}</span>
    </nav>`;
  }
}
