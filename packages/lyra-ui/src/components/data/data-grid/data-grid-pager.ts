import type { html as htmlFn, TemplateResult } from 'lit';
import type { booleanProperty as booleanPropertyFn } from '../../../internal/native-boolean-property.js';
import { pageSizeChoices } from '../../../internal/page-size.js';
import {
  pageDetail,
  type DataGridProjection,
  type GridHost,
  type GridServices,
} from './data-grid-projection.js';

/** Static helpers shared from `DataGridBody` so this lazy chunk creates no extra shared chunks. */
export interface PagerUtils {
  readonly html: typeof htmlFn;
  readonly booleanProperty: typeof booleanPropertyFn;
  readonly stopChildEvent: (event: Event) => void;
  readonly chevronIcon: () => TemplateResult;
  readonly getNumberFormat: (locale: string, options?: Intl.NumberFormatOptions) => Intl.NumberFormat;
}

export interface PagerOwner<Row> {
  readonly host: GridHost<Row>;
  readonly services: GridServices<Row>;
  readonly model: DataGridProjection<Row>;
  readonly onPageSizeChange: (event: Event) => void;
  applyPageChange(value: number | Event): void;
}

/** Renders the page-size selector and composed `<lr-pagination>` control when `paginate` is enabled. */
export function renderPager<Row>(u: PagerUtils, owner: PagerOwner<Row>): TemplateResult {
  const { html, booleanProperty, stopChildEvent, chevronIcon, getNumberFormat } = u;
  const { host, services, model } = owner;
  const format = getNumberFormat(services.effectiveLocale, {
    maximumFractionDigits: 0,
  });
  const pageSizes = pageSizeChoices(host.pageSizeOptions, model.safePageSize);

  const onPagerRequest = (event: CustomEvent<{ page: number }>): void => {
    event.stopPropagation();
    const { page, pageSize, paginate, hasNext, pageCount } = host;
    const { indeterminatePage } = model;
    const detail = pageDetail(event.detail.page - 1, model.safePageSize);
    if (
      services.emit('lr-before-page-change', detail, { cancelable: true }).defaultPrevented ||
      !host.isConnected ||
      host.page !== page ||
      host.pageSize !== pageSize ||
      host.pageCount !== pageCount ||
      host.paginate !== paginate ||
      host.hasNext !== hasNext ||
      model.indeterminatePage !== indeterminatePage
    ) {
      event.preventDefault();
    }
  };

  const onPagerChange = (event: CustomEvent<{ page: number }>): void => {
    event.stopPropagation();
    owner.applyPageChange(event.detail.page - 1);
  };

  const onPagerActivate = (event: CustomEvent<{ value: number }>): void => {
    event.stopPropagation();
    services.emit('lr-activate', Object.freeze({ value: event.detail.value - 1 }));
  };

  // Setting select.value before options render would lose the selection.
  return html`
    <div part="pager">
      <span class="page-size-wrapper">
        <select
          part="page-size"
          aria-label=${services.localize('dataGridRowsPerPage')}
          @input=${stopChildEvent}
          @change=${owner.onPageSizeChange}
        >
          ${pageSizes.map(
            (value) =>
              html`<option value=${value} .selected=${booleanProperty(value === model.safePageSize)}>${format.format(value)}</option>`,
          )}
        </select>
        <span class="page-size-chevron" aria-hidden="true">${chevronIcon()}</span>
      </span>
      <lr-pagination
        exportparts="button:pager-button, first-button, previous-button, next-button, last-button, first-icon, previous-icon, next-icon, last-icon, page, page-current, ellipsis, page-input, summary:page-summary"
        with-edges .withSummary=${host.paginationWithSummary} .format=${host.paginationFormat} .page=${model.safePage + 1} .pageSize=${model.safePageSize}
        .total=${model.indeterminatePage ? -1 : model.pageItemCount} .hasNext=${host.hasNext}
        .strings=${host.strings} @lr-before-page-change=${onPagerRequest}
        @lr-page-change=${onPagerChange} @lr-activate=${onPagerActivate}
      ></lr-pagination>
    </div>
  `;
}
