import type { ReactiveControllerHost } from 'lit';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { DebounceController } from '../../../internal/debounce-controller.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-warning.js';
import { sanitizeComboboxOptionHtml } from './combobox-option-html.js';
import { MAX_SOURCE_ROWS, normalizeSourceResult } from './combobox-source-rows.js';
import type {
  ComboboxSource,
  ComboboxSourceRow,
  ComboboxStaleResults,
} from './combobox-types.js';

interface ComboboxSourceRequest {
  readonly query: string;
  readonly token: number;
  readonly owner: Window & typeof globalThis;
  readonly source: ComboboxSource | null;
}

export interface ComboboxSourceBindings {
  readonly open: () => boolean;
  readonly server: () => boolean;
  readonly source: () => ComboboxSource | null;
  readonly staleResults: () => ComboboxStaleResults;
  readonly sourceDelay: () => number;
  /** Whether the public `loading` is set, by the host or by a server request. */
  readonly getLoading: () => boolean;
  readonly setLoading: (next: boolean) => void;
  readonly isUpdatePending: () => boolean;
  readonly queryText: () => string;
  readonly meetsMinimumQuery: (query: string) => boolean;
  readonly enforceMinimumQuery: (preserveDraft: boolean) => void;
  readonly localizeMessage: (key: 'comboboxLoadError' | 'comboboxRichContentUnavailable') => string;
  readonly emitOptionsRequest: (detail: { query: string; signal: AbortSignal }) => void;
  readonly emitSourceError: (error: unknown, query: string) => void;
  readonly onSourceRowsApplied: (rows: readonly ComboboxSourceRow[]) => void;
  readonly onSourceSettled: () => void;
  readonly syncSourceState: (state: ComboboxSourceSnapshot) => void;
}

export interface ComboboxSourceSnapshot {
  readonly sourceLoading: boolean;
  readonly sourceFailed: boolean;
  readonly sourceEverSettled: boolean;
  readonly asyncRows: ComboboxSourceRow[];
  readonly rowHtml: ReadonlyMap<ComboboxSourceRow, string>;
  readonly rowHtmlUnavailable: boolean;
}

/** Coordinates debounced async `source` / `dataSource` / `server` requests, cancellation, HTML sanitization, and error announcements. */
export class ComboboxSourceController {
  private readonly announcements: AnnouncementSinkController;
  private readonly debounce: DebounceController<ComboboxSourceRequest>;
  private token = 0;
  private abort?: AbortController;
  private activeQuery?: string;
  private resultMeta?: { query: string; source: ComboboxSource };
  private _total = 0;
  private _truncated = false;
  private _warmed = false;
  private _refreshQueued = false;
  private _loading = false;
  /** A server request set the public `loading` and the host has not written it since. */
  private ownsServerLoading = false;
  private writingLoading = false;
  private _failed = false;
  private _everSettled = false;
  private _rows: ComboboxSourceRow[] = [];
  private _rowHtml: ReadonlyMap<ComboboxSourceRow, string> = new Map();
  private _rowHtmlUnavailable = false;

  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement,
    private readonly bindings: ComboboxSourceBindings,
  ) {
    this.announcements = new AnnouncementSinkController(host, { eager: ['assertive'] });
    this.debounce = new DebounceController<ComboboxSourceRequest>(
      0,
      (request) => this.executeRequest(request),
      () => host.ownerDocument.defaultView,
    );
  }

  get sourceDebounce(): DebounceController<ComboboxSourceRequest> { return this.debounce; }
  get currentToken(): number { return this.token; }
  get total(): number { return this._total; }
  get truncated(): boolean { return this._truncated; }
  get warmed(): boolean { return this._warmed; }
  set warmed(next: boolean) { this._warmed = next; }
  get refreshQueued(): boolean { return this._refreshQueued; }
  set refreshQueued(next: boolean) { this._refreshQueued = next; }

  get serverRequests(): boolean {
    return this.bindings.server() && !this.bindings.source();
  }

  get hidesStaleResults(): boolean {
    return Boolean(this.bindings.source()) && this.bindings.staleResults() === 'loading';
  }

  get resultsMatchQuery(): boolean {
    return this.resultMeta?.source === this.bindings.source() && this.resultMeta?.query === this.bindings.queryText();
  }

  get rowsAreStale(): boolean {
    return this.hidesStaleResults && !this.resultsMatchQuery;
  }

  get errorShown(): boolean {
    return this._failed && !this.rowsAreStale;
  }

  get pending(): boolean {
    if (this.bindings.getLoading() || this._loading) return true;
    if (!this.rowsAreStale) return false;
    const request = this.debounce.pendingValue;
    return request?.source === this.bindings.source() && request?.query === this.bindings.queryText();
  }

  private pushState(): void {
    this.bindings.syncSourceState({
      sourceLoading: this._loading,
      sourceFailed: this._failed,
      sourceEverSettled: this._everSettled,
      asyncRows: this._rows,
      rowHtml: this._rowHtml,
      rowHtmlUnavailable: this._rowHtmlUnavailable,
    });
  }

  /** Detach before aborting so synchronous abort listeners see settled state. */
  detach(): AbortController | undefined {
    this.debounce.cancel();
    const active = this.abort;
    this.abort = undefined;
    this.activeQuery = undefined;
    this.token += 1;
    return active;
  }

  /** Runs for every write of the public `loading`. One by the host makes the state its own. */
  loadingAssigned(): void {
    if (!this.writingLoading) this.ownsServerLoading = false;
  }

  private writeLoading(next: boolean): void {
    this.writingLoading = true;
    try {
      this.bindings.setLoading(next);
    } finally {
      this.writingLoading = false;
    }
  }

  /** Ends loading for a request that is cancelled without a replacement. */
  private stopLoading(): void {
    this._loading = false;
    if (!this.ownsServerLoading) return;
    this.ownsServerLoading = false;
    this.writeLoading(false);
  }

  adopted(): void {
    const active = this.detach();
    this.stopLoading();
    this.pushState();
    active?.abort();
    this.announcements.adopted();
  }

  disconnected(): void {
    const active = this.detach();
    this.stopLoading();
    this.pushState();
    active?.abort();
  }

  /** Returns the replaced request for the caller to abort, last: a listener may start a new search. */
  resetForSourceChange(): AbortController | undefined {
    const active = this.detach();
    this.stopLoading();
    this._failed = false;
    this._everSettled = false;
    this.resultMeta = undefined;
    this._rows = [];
    this._rowHtml = new Map();
    this._rowHtmlUnavailable = false;
    this._total = 0;
    this._truncated = false;
    this._warmed = false;
    this.pushState();
    return active;
  }

  clearOnClose(queryChanged: boolean): void {
    const query = this.bindings.queryText();
    // A replacement search can inherit loading from the request it aborted before its delay began.
    const requested = this.debounce.pendingValue?.query ?? this.activeQuery;
    const dismissed = requested !== undefined && requested !== query;
    if (dismissed) {
      this.debounce.cancel();
      this._loading = false;
    }
    if (!queryChanged && this.resultsMatchQuery) {
      if (dismissed) this.pushState();
      return;
    }
    this.resultMeta = undefined;
    this._rows = [];
    if (this._rowHtml.size) this._rowHtml = new Map();
    this._failed = false;
    this._total = 0;
    this._truncated = false;
    this.pushState();
  }

  clearForMinQuery(): { abort: AbortController | undefined; token: number } {
    const abort = this.detach();
    const token = this.token;
    this._refreshQueued = false;
    this.stopLoading();
    this._failed = false;
    this.resultMeta = undefined;
    if (this._rows.length) this._rows = [];
    if (this._rowHtml.size) this._rowHtml = new Map();
    this._total = 0;
    this._truncated = false;
    this.pushState();
    return { abort, token };
  }

  abortOnStaleClose(): AbortController | undefined {
    const active = this.detach();
    this.stopLoading();
    this.pushState();
    return active;
  }

  refresh(): void {
    if (!this.bindings.source() && !this.serverRequests) return;
    if (!this.bindings.open()) {
      this._refreshQueued = true;
      return;
    }
    this._refreshQueued = false;
    this.run(this.bindings.queryText(), true);
  }

  run(query = this.bindings.queryText(), immediate = false): void {
    const source = this.bindings.source();
    if (!source && !this.serverRequests) return;
    if (!this.bindings.meetsMinimumQuery(query) || !this.bindings.meetsMinimumQuery(this.bindings.queryText())) {
      this.bindings.enforceMinimumQuery(false);
      return;
    }
    const active = this.detach();
    const token = this.token;
    active?.abort();
    if (token !== this.token) return;
    if (source !== this.bindings.source() || (!source && !this.bindings.server()) || !this.bindings.meetsMinimumQuery(this.bindings.queryText())) {
      // An abort listener changed what may be searched, so nothing replaces the cancelled request.
      this.stopLoading();
      this.pushState();
      return;
    }
    const ownerWindow = this.host.ownerDocument.defaultView;
    if (!this.host.isConnected || !ownerWindow) return;
    const request: ComboboxSourceRequest = { query, token, owner: ownerWindow, source };
    // Server loading spans the debounce delay until the host replaces the options.
    if (!source) {
      if (!this.bindings.getLoading()) this.ownsServerLoading = true;
      this.writeLoading(true);
    }
    if (immediate) {
      this.executeRequest(request);
      return;
    }
    this.debounce.delayMs = this.bindings.sourceDelay();
    this.debounce.push(request);
    if (this.rowsAreStale && !this.bindings.isUpdatePending()) {
      queueMicrotask(() => {
        if (this.debounce.pendingValue === request) this.host.requestUpdate();
      });
    }
  }

  private executeRequest({ query, token, owner: ownerWindow, source }: ComboboxSourceRequest): void {
    const isCurrent = () =>
      token === this.token &&
      source === this.bindings.source() &&
      (source !== null || this.bindings.server()) &&
      this.bindings.meetsMinimumQuery(query) &&
      this.bindings.meetsMinimumQuery(this.bindings.queryText()) &&
      this.host.isConnected &&
      this.host.ownerDocument.defaultView === ownerWindow;
    const isStaleQuery = () => query !== '' && query !== this.bindings.queryText();
    const isCurrentForResult = () => isCurrent() && !isStaleQuery();
    if (!isCurrentForResult()) return;
    const controller = new ownerWindow.AbortController();
    this.abort = controller;
    if (!source) {
      void Promise.resolve().then(() => {
        if (isCurrent()) this.bindings.emitOptionsRequest({ query, signal: controller.signal });
      });
      return;
    }
    this.activeQuery = query;
    this._loading = true;
    this._failed = false;
    this.pushState();
    Promise.resolve()
      .then(() => {
        if (!isCurrentForResult()) return undefined;
        this.bindings.emitOptionsRequest({ query, signal: controller.signal });
        if (!isCurrentForResult()) return undefined;
        return source(query, { signal: controller.signal, limit: MAX_SOURCE_ROWS });
      })
      .then((result) => {
        if (!isCurrentForResult()) return;
        const normalized = normalizeSourceResult(result);
        if (!isCurrentForResult()) return;
        this.resultMeta = { query, source };
        this._total = normalized.total;
        this._truncated = normalized.truncated;
        this._rows = normalized.rows;
        this._failed = false;
        this._everSettled = true;
        this.pushState();
        void this.sanitizeRowHtml(normalized.rows, isCurrentForResult);
        this.bindings.onSourceRowsApplied(normalized.rows);
      })
      .catch((err) => {
        if (!isCurrent()) return;
        if (!isStaleQuery()) {
          this._everSettled = true;
          this.resultMeta = { query, source };
          this._rows = [];
          if (this._rowHtml.size) this._rowHtml = new Map();
          this._total = 0;
          this._truncated = false;
          this._failed = true;
          this.pushState();
        }
        this.announcements.announceAssertive(this.bindings.localizeMessage('comboboxLoadError'));
        this.bindings.emitSourceError(err, query);
        if (DEV_DIAGNOSTICS) devWarnOnce('lr-combobox-source-rejected', '<lr-combobox> source() rejected:', err);
      })
      .finally(() => {
        if (token === this.token) {
          this.activeQuery = undefined;
          this._loading = false;
          this.pushState();
          this.bindings.onSourceSettled();
        }
      });
  }

  private async sanitizeRowHtml(rows: readonly ComboboxSourceRow[], isCurrent: () => boolean): Promise<void> {
    this._rowHtml = new Map();
    const pending = rows.filter((row) => row.html !== undefined);
    if (pending.length === 0) {
      this._rowHtmlUnavailable = false;
      this.pushState();
      return;
    }
    this.pushState();
    const isStale = () => !isCurrent() || this._rows !== rows;
    let next: Map<ComboboxSourceRow, string> | null = null;
    try {
      const result = await sanitizeComboboxOptionHtml(pending, this.host.ownerDocument, isStale);
      if (result === 'stale') return;
      next = result;
    } catch {
      next = null;
    }
    if (isStale()) return;
    if (next) {
      this._rowHtml = next;
      this._rowHtmlUnavailable = false;
      this.pushState();
      return;
    }
    if (!this._rowHtmlUnavailable) {
      this.announcements.announcePolite(this.bindings.localizeMessage('comboboxRichContentUnavailable'));
    }
    this._rowHtmlUnavailable = true;
    this.pushState();
  }
}
