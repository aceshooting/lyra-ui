import type { PropertyValues } from 'lit';
import { DebounceController } from '../../../internal/debounce-controller.js';
import { formatLocaleNumber } from '../../../internal/locale-number.js';
import { finiteCount, finiteDuration } from '../../../internal/numbers.js';
import { snapshotFilters, snapshotSort } from './data-grid-io.js';
import type { DataGridProjection, GridHost, GridServices } from './data-grid-projection.js';
import type { DataGridRequest, DataGridResponse } from './data-grid-types.js';

export interface ServerLoaderHost<Row> extends GridHost<Row> {
  data: readonly Row[];
  total: number;
  loading: boolean;
  readonly filterDebounce: number;
  readonly dataSource: ((request: DataGridRequest) => Promise<DataGridResponse<Row>>) | null;
}

/** Coordinates debounced, abortable server data loading and match-count announcements. */
export class DataGridServerController<Row> {
  #requestGeneration = 0;
  #requestController?: AbortController;
  #pendingServerMatchCount = false;
  #serverRequestInputs?: readonly unknown[];
  #ownsLoadingState = false;
  /** A listener-driven server request was aborted or still debouncing when the grid disconnected. */
  #replayServerRequest = false;

  /** Debounce on the owning document's timer queue so teardown can cancel after adoption. */
  readonly #requestDebounce: DebounceController<Window>;

  constructor(
    private readonly host: ServerLoaderHost<Row>,
    private readonly services: GridServices<Row>,
    private readonly model: DataGridProjection<Row>,
    private readonly announce: (message: string) => void,
  ) {
    this.#requestDebounce = new DebounceController<Window>(
      0,
      (owner) => {
        // load rechecks connection, realm and server mode when the debounce settles.
        void this.load(owner);
      },
      () => this.host.ownerDocument.defaultView,
    );
  }

  connect(): void {
    if (this.host.dataSource || this.#replayServerRequest) this.schedule(false);
    this.#replayServerRequest = false;
  }

  disconnect(): void {
    this.#replayServerRequest =
      this.host.server &&
      !this.host.dataSource &&
      (this.#requestController !== undefined || this.#requestDebounce.pending);
    this.#requestGeneration += 1;
    this.#requestController?.abort();
    this.#requestController = undefined;
    this.#serverRequestInputs = undefined;
    if (this.#ownsLoadingState) this.host.loading = false;
    this.#ownsLoadingState = false;
    this.#cancelTimer();
  }

  reconcileBeforeUpdate(changed: PropertyValues): void {
    const sourceReplaced =
      changed.has('dataSource') && changed.get('dataSource') !== undefined;
    const serverDisabled = changed.has('server') && !this.model.usesServerData;
    if (
      (sourceReplaced || serverDisabled) &&
      !this.#matchesCurrentRequest() &&
      (this.#requestController || this.#requestDebounce.pending)
    ) {
      this.#requestGeneration += 1;
      this.#requestController?.abort();
      this.#requestController = undefined;
      this.#serverRequestInputs = undefined;
      this.#cancelTimer();
      if (this.#ownsLoadingState) this.host.loading = false;
      this.#ownsLoadingState = false;
    }
  }

  reconcileMatchCount(changed: PropertyValues, renderedDisplayItems: boolean): void {
    if (renderedDisplayItems && (changed.has('filters') || changed.has('query') || changed.has('searchTerm'))) {
      this.#pendingServerMatchCount = this.model.usesServerData;
      if (!this.model.usesServerData) {
        const count = this.host.filteredCount;
        this.announce(
          this.services.localize('viewerSearchMatchCount', undefined, {
            count: formatLocaleNumber(this.services.effectiveLocale, count),
            pluralCount: count,
          }),
        );
      }
    }
    if (
      this.#pendingServerMatchCount &&
      !this.host.dataSource &&
      this.model.usesServerData &&
      (changed.has('data') || changed.has('total')) &&
      this.#matchesCurrentRequest()
    ) {
      this.#announceMatchCount();
    }
  }

  afterUpdate(changed: PropertyValues): void {
    if (changed.has('dataSource') && this.host.dataSource) this.schedule(false);
    const requestRelevant =
      changed.has('sort') ||
      changed.has('filters') ||
      changed.has('query') ||
      changed.has('searchTerm') ||
      changed.has('page') ||
      changed.has('pageSize') ||
      changed.has('server');
    if (requestRelevant && (this.host.server || this.host.dataSource)) {
      const delayed = changed.has('filters') || changed.has('query') || changed.has('searchTerm');
      this.schedule(delayed);
    }
  }

  async reload(): Promise<void> {
    const owner = this.host.ownerDocument.defaultView;
    if (!this.host.isConnected || !owner || !this.model.usesServerData) return;
    this.#cancelTimer();
    await this.load(owner);
  }

  schedule(delayed: boolean): void {
    const owner = this.host.ownerDocument.defaultView;
    if (!this.host.isConnected || !owner || !this.model.usesServerData) return;
    // Preserve synchronous reloads through the reactive update for the same query. Explicit reload
    // always forces a new request.
    if (this.#matchesCurrentRequest()) return;
    // The new query owns the result immediately, including its debounce interval.
    this.#requestGeneration += 1;
    this.#requestController?.abort();
    this.#requestController = undefined;
    this.#serverRequestInputs = undefined;
    this.#requestDebounce.delayMs = delayed ? finiteDuration(this.host.filterDebounce, 250) : 0;
    this.#requestDebounce.push(owner);
  }

  async load(owner: Window): Promise<void> {
    if (
      !this.host.isConnected ||
      this.host.ownerDocument.defaultView !== owner ||
      !this.model.usesServerData
    )
      return;
    this.#requestController?.abort();
    this.#serverRequestInputs = this.#currentRequestInputs();
    const AbortControllerCtor = (owner as Window & typeof globalThis).AbortController;
    this.#requestController =
      typeof AbortControllerCtor === 'function'
        ? new AbortControllerCtor()
        : undefined;
    const generation = ++this.#requestGeneration;
    const query = this.host.query ?? '';
    const request: DataGridRequest = Object.freeze({
      sort: snapshotSort(this.host.sort),
      filters: snapshotFilters(this.host.filters),
      query,
      search: query,
      page: this.model.safePage,
      pageSize: this.model.safePageSize,
      offset: Math.max(0, this.model.safePage - 1) * this.model.safePageSize,
      signal: this.#requestController?.signal,
    });
    const current = (): boolean =>
      generation === this.#requestGeneration &&
      !request.signal?.aborted &&
      this.host.isConnected &&
      this.host.ownerDocument.defaultView === owner &&
      this.#matchesCurrentRequest();
    const requestDetail = (): DataGridRequest =>
      Object.freeze({
        ...request,
        sort: snapshotSort(request.sort),
        filters: snapshotFilters(request.filters),
      });
    this.services.emit('lr-request', requestDetail());
    if (!current()) return;
    this.services.emit('request', requestDetail());
    if (!current()) return;
    if (!this.host.dataSource) return;
    this.#ownsLoadingState = true;
    this.host.loading = true;
    try {
      const response = await this.host.dataSource(request);
      if (!current()) return;
      this.host.data = Array.isArray(response.rows) ? response.rows : [];
      this.host.total = finiteCount(response.total);
      if (this.#pendingServerMatchCount) this.#announceMatchCount();
      this.host.loading = false;
      this.#ownsLoadingState = false;
    } catch (error) {
      if (!current()) return;
      this.host.loading = false;
      this.#ownsLoadingState = false;
      this.services.emit(
        'lr-data-error',
        Object.freeze({ error, request: requestDetail() }),
      );
    }
  }

  #cancelTimer(): void {
    // Cancel without disposing so a reparented grid can still queue requests.
    this.#requestDebounce.cancel();
  }

  #announceMatchCount(): void {
    this.#pendingServerMatchCount = false;
    if (!this.model.indeterminatePage && this.model.safeTotal >= 0) {
      const count = this.model.safeTotal;
      this.announce(
        this.services.localize('viewerSearchMatchCount', undefined, {
          count: formatLocaleNumber(this.services.effectiveLocale, count),
          pluralCount: count,
        }),
      );
    }
  }

  #currentRequestInputs(): readonly unknown[] {
    return [
      this.host.ownerDocument,
      this.host.dataSource,
      this.host.server,
      this.host.sort,
      this.host.filters,
      this.host.query ?? '',
      this.model.safePage,
      this.model.safePageSize,
    ];
  }

  #matchesCurrentRequest(): boolean {
    const current = this.#currentRequestInputs();
    return this.#serverRequestInputs?.every((value, index) => Object.is(value, current[index])) ?? false;
  }
}
