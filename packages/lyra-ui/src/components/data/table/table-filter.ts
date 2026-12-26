import { html, nothing, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { closeIcon } from '../../../internal/icons.js';
import { tableFilterStyles } from './table-filter.styles.js';

/** Options for rendering `<lr-table>`'s optional filter bar. */
export interface TableFilterBarOptions {
  readonly filterLabel: string;
  readonly filterPlaceholder: string;
  readonly filterText: string;
  readonly spellcheck: boolean;
  readonly autocapitalize: string;
  readonly autoCorrect: string;
  readonly clearLabel: () => string;
  readonly onFilterInput: (e: Event) => void;
  readonly onClearFilter: () => void;
  readonly stopOwnedEvent: (e: Event) => void;
  readonly relayEditorFocusEvent: (e: FocusEvent) => void;
}

/** Adopts `<lr-table>`'s filter-bar stylesheet into its shadow root. */
export function adoptTableFilterStyles(host: HTMLElement): void {
  if (host.shadowRoot) adoptStyles(host.shadowRoot, tableFilterStyles.cssText);
}

/** Renders `<lr-table>`'s optional row-filter label, search field, and clear action. */
export function renderTableFilterBar(options: TableFilterBarOptions): TemplateResult {
  return html`<label part="filter-label">${options.filterLabel}<input
      part="filter"
      type="search"
      dir=${options.filterText ? 'auto' : nothing}
      .value=${live(options.filterText ?? '')}
      placeholder=${options.filterPlaceholder}
      aria-label=${options.filterLabel}
      spellcheck=${options.spellcheck}
      autocapitalize=${options.autocapitalize || nothing}
      autocorrect=${options.autoCorrect || nothing}
      @input=${options.onFilterInput}
      @change=${options.stopOwnedEvent}
      @focus=${options.relayEditorFocusEvent}
      @blur=${options.relayEditorFocusEvent}
    />${options.filterText
      ? html`<button
          part="filter-clear"
          type="button"
          aria-label=${options.clearLabel()}
          @click=${options.onClearFilter}
        ><span aria-hidden="true" inert>${closeIcon()}</span></button>`
      : nothing}</label>`;
}
