import { html, nothing, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { closeIcon } from '../../../internal/icons.js';
import { dataGridToolbarStyles } from './data-grid-toolbar.styles.js';

/** Options for rendering `<lr-data-grid>`'s optional search and column-visibility toolbar. */
export interface DataGridToolbarOptions {
  readonly withSearch: boolean;
  readonly searchQuery: string;
  readonly searchLabel: string;
  readonly clearLabel: string;
  readonly spellcheck: boolean;
  readonly autocapitalize: string;
  readonly autoCorrect: string;
  readonly onSearchInput: (event: Event) => void;
  readonly onClearSearch: () => void;
  readonly onFocusRelay: (event: FocusEvent) => void;
  readonly columnsMenu: TemplateResult | typeof nothing;
}

/** Adopts the toolbar and search-field stylesheet into the grid's shadow root. */
export function adoptDataGridToolbarStyles(host: HTMLElement): void {
  if (host.shadowRoot) adoptStyles(host.shadowRoot, dataGridToolbarStyles.cssText);
}

/** Renders the `<lr-data-grid>` toolbar with search input, clear action, and columns menu slot. */
export function renderDataGridToolbar(options: DataGridToolbarOptions): TemplateResult {
  return html`
    <div part="toolbar">
      ${options.withSearch
        ? html`
            <div part="search-wrapper">
              <input
                part="search"
                type="search"
                .value=${live(options.searchQuery)}
                aria-label=${options.searchLabel}
                placeholder=${options.searchLabel}
                spellcheck=${options.spellcheck}
                autocapitalize=${options.autocapitalize || nothing}
                autocorrect=${options.autoCorrect || nothing}
                @input=${options.onSearchInput}
                @focus=${options.onFocusRelay}
                @blur=${options.onFocusRelay}
              />
              ${options.searchQuery !== ''
                ? html`<button
                    part="search-clear"
                    type="button"
                    aria-label=${options.clearLabel}
                    @click=${options.onClearSearch}
                  >
                    <span aria-hidden="true" inert>${closeIcon()}</span>
                  </button>`
                : nothing}
            </div>
          `
        : nothing}
      ${options.columnsMenu}
    </div>
  `;
}
