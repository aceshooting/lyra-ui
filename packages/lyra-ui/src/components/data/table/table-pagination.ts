import { html, type TemplateResult } from 'lit';
import type { LyraPaginationFormat } from '../pagination/pagination.class.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { finiteCount, finiteInteger } from '../../../internal/numbers.js';
import { DEFAULT_SKELETON_ROWS, MAX_PAGE_SIZE, MAX_SKELETON_ROWS, type TableEmit } from './table-support.js';
import type { TableView } from './table-view.js';

interface TablePaginationHost<T> {
  readonly isConnected: boolean;
  page: number;
  pageSize: number;
  readonly rows: readonly T[];
  readonly totalItems: number;
  readonly paginationMode: 'client' | 'server';
  readonly filterText: string;
  readonly unknownTotal: boolean;
  readonly hasNext: boolean;
  readonly skeletonRows: number;
  readonly pageSizeOptions: readonly number[];
  readonly paginationFormat: LyraPaginationFormat;
  readonly paginationWithSummary: boolean;
  readonly strings: LyraLocaleStrings;
}

/** Page arithmetic, the nested `<lr-pagination>` footer and its page and page-size proposals. */
export class TablePagination<T, K extends string | number = string | number> {
  readonly #host: TablePaginationHost<T>;
  readonly #view: Pick<TableView<T>, 'matchingEntries'>;
  /** The page size a blank or invalid `pageSize` falls back to. */
  readonly #defaultPageSize: number;
  readonly #emit: TableEmit<T, K>;
  readonly #stopOwnedEvent: (event: Event) => void;

  constructor(
    host: TablePaginationHost<T>,
    view: Pick<TableView<T>, 'matchingEntries'>,
    defaultPageSize: number,
    emit: TableEmit<T, K>,
    stopOwnedEvent: (event: Event) => void,
  ) {
    this.#host = host;
    this.#view = view;
    this.#defaultPageSize = defaultPageSize;
    this.#emit = emit;
    this.#stopOwnedEvent = stopOwnedEvent;
  }

  get pageSize(): number {
    return finiteInteger(this.#host.pageSize, this.#defaultPageSize, 1, MAX_PAGE_SIZE);
  }

  /** Cap explicit positive skeletonRows or derive a bounded count from pageSize. */
  get skeletonRows(): number {
    const explicit = finiteCount(this.#host.skeletonRows, 0, MAX_SKELETON_ROWS);
    if (explicit > 0) return explicit;
    const pageSize = this.pageSize;
    return pageSize === this.#defaultPageSize ? DEFAULT_SKELETON_ROWS : Math.min(pageSize, MAX_SKELETON_ROWS);
  }

  /** Negative and non-finite totals fall back to the filtered row count. */
  get #matchingTotalItems(): number {
    const totalItems = finiteInteger(this.#host.totalItems, -1);
    return totalItems >= 0 ? totalItems : this.#view.matchingEntries().length;
  }

  /** Only server pagination can have an unknown total. */
  get #serverUnknownTotal(): boolean {
    return this.#host.paginationMode === 'server' && this.#host.unknownTotal;
  }

  get #pageCount(): number {
    const pageSize = this.pageSize;
    return pageSize > 0 ? Math.ceil(this.#matchingTotalItems / pageSize) : 0;
  }

  get appliedPage(): number {
    if (this.#pageCount === 0) return 1;
    return finiteInteger(this.#host.page, 1, 1, this.#pageCount);
  }

  /** Keep smaller page sizes reachable even when all rows fit on the current page. */
  get #pageSizeSelectorNeeded(): boolean {
    const smallest = this.#host.pageSizeOptions[0];
    return smallest !== undefined && Math.min(smallest, this.pageSize) < this.#matchingTotalItems;
  }

  /** Veto the nested request if a listener cancels lr-before-page-change or changes paging inputs. */
  #proposePageChange(event: CustomEvent<unknown>, requested: number, size: number): void {
    event.stopPropagation();
    const host = this.#host;
    const { page, pageSize, rows, totalItems, paginationMode, filterText, unknownTotal, hasNext } = host;
    const detail = Object.freeze({ page: requested, pageSize: size, offset: (requested - 1) * size });
    if (this.#emit('lr-before-page-change', detail, { cancelable: true }).defaultPrevented ||
      !host.isConnected || host.page !== page || host.pageSize !== pageSize || host.rows !== rows ||
      host.totalItems !== totalItems || host.paginationMode !== paginationMode || host.filterText !== filterText ||
      host.unknownTotal !== unknownTotal || host.hasNext !== hasNext) event.preventDefault();
  }

  #onPaginationRequest = (event: CustomEvent<{ page: number }>): void => {
    this.#proposePageChange(event, event.detail.page, this.pageSize);
  };

  #onPageSizeRequest = (event: CustomEvent<{ page: number; pageSize: number }>): void => {
    this.#proposePageChange(event, event.detail.page, event.detail.pageSize);
  };

  #onPageSizeChange = (event: CustomEvent<{ page: number; pageSize: number }>): void => {
    event.stopPropagation();
    const { page, pageSize } = event.detail;
    if (this.#host.paginationMode === 'client') {
      this.#host.pageSize = pageSize;
      this.#host.page = page;
    }
    this.#emit('lr-page-change', Object.freeze({ page, pageSize, offset: (page - 1) * pageSize }));
  };

  #onPaginationChange = (event: Event): void => {
    event.stopPropagation();
    const { page } = (event as CustomEvent<{ page: number; pageSize?: number }>).detail;
    const size = this.pageSize;
    if (this.#host.paginationMode === 'client') this.#host.page = page;
    this.#emit('lr-page-change', Object.freeze({ page, pageSize: size, offset: (page - 1) * size }));
  };

  /** Keep previous and next controls available for unknown server totals. */
  visible(skeletonLoading: boolean): boolean {
    return skeletonLoading || this.#pageCount > 1 || this.#serverUnknownTotal || this.#pageSizeSelectorNeeded;
  }

  render(): TemplateResult {
    const host = this.#host;
    return html`<lr-pagination
              part="pagination"
              exportparts="summary:pagination-summary, controls:pagination-controls, pages:pagination-pages, page:pagination-page, page-current:pagination-page-current, page-field:pagination-page-field, page-input:pagination-page-input, page-count:pagination-page-count, button:pagination-button, page-size:pagination-page-size"
              .format=${host.paginationFormat}
              .withSummary=${host.paginationWithSummary}
              .page=${host.page}
              .pageSize=${this.pageSize}
              .pageSizeOptions=${host.pageSizeOptions}
              .total=${this.#serverUnknownTotal ? -1 : this.#matchingTotalItems}
              .hasNext=${host.hasNext}
              .strings=${host.strings}
              @lr-before-page-change=${this.#onPaginationRequest}
              @lr-activate=${this.#stopOwnedEvent}
              @lr-page-change=${this.#onPaginationChange}
              @lr-before-page-size-change=${this.#onPageSizeRequest}
              @lr-page-size-change=${this.#onPageSizeChange}
            ></lr-pagination>`;
  }
}
