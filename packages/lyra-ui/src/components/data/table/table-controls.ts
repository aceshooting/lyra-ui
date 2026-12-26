import { html, nothing, type TemplateResult } from 'lit';
import { chevronIcon } from '../../../internal/icons.js';

/** Options for rendering `<lr-table>`'s row expansion toggle button. */
export interface TableExpandToggleOptions {
  readonly expanded: boolean;
  readonly label: string;
  readonly onClick: (event: Event) => void;
}

/** Options for rendering `<lr-table>`'s priority-column reveal toggle button. */
export interface TableRevealColumnsOptions {
  readonly expanded: boolean;
  readonly title: string;
  readonly label: string;
  readonly onClick: () => void;
}

/** Options for rendering `<lr-table>`'s load-more continuation button. */
export interface TableMoreButtonOptions {
  readonly loading: boolean;
  readonly label: string;
  readonly onClick: () => void;
}

/** Renders one row's expand/collapse toggle button inside `[part="expand-toggle-cell"]`. */
export function renderTableExpandToggle(options: TableExpandToggleOptions): TemplateResult {
  return html`<button
    type="button"
    part="row-expand-toggle"
    aria-expanded=${String(options.expanded)}
    aria-label=${options.label}
    @click=${options.onClick}
  ><span part="row-expand-icon" aria-hidden="true">${chevronIcon()}</span></button>`;
}

/** Renders the full-width button revealing or hiding priority-collapsed columns. */
export function renderTableRevealColumnsButton(options: TableRevealColumnsOptions): TemplateResult {
  return html`<button
    part="reveal-columns-button"
    type="button"
    aria-expanded=${options.expanded ? 'true' : 'false'}
    title=${options.title || nothing}
    @click=${options.onClick}
  >${options.label}</button>`;
}

/** Renders the full-width "load more" continuation button below the table body. */
export function renderTableMoreButton(options: TableMoreButtonOptions): TemplateResult {
  return html`<button
    part="more-button"
    type="button"
    aria-disabled=${options.loading ? 'true' : 'false'}
    aria-busy=${options.loading ? 'true' : 'false'}
    @click=${options.onClick}
  >${options.label}</button>`;
}
