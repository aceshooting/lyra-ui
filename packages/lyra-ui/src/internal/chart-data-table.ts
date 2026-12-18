import { html, nothing, type TemplateResult } from 'lit';

/** Visible by default when requested; a disclosure can override that initial choice. */
export function chartDataTableVisible(
  withDataTable: boolean,
  dataTableToggle: boolean,
  expandedOverride: boolean | null,
): boolean {
  return dataTableToggle ? expandedOverride ?? withDataTable : withDataTable;
}

/** The chart family's `data-table-toggle` disclosure button. */
export function renderChartDataTableToggle(
  show: boolean,
  expanded: boolean,
  controls: string,
  label: string,
  toggle: () => void,
): TemplateResult | typeof nothing {
  return show
    ? html`<button part="data-table-toggle" type="button" aria-expanded=${expanded ? 'true' : 'false'}
        aria-controls=${controls} @click=${toggle}>${label}</button>`
    : nothing;
}

/** The chart family's `data-truncation` notice, or `nothing` without a message. */
export function renderChartDataTruncation(message: string | null | undefined, hint = false): TemplateResult | typeof nothing {
  return message ? html`<p part="data-truncation" ?data-hint=${hint}>${message}</p>` : nothing;
}
