import type { css as cssFn, html as htmlFn, TemplateResult } from 'lit';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { renderDataState } from '../../../internal/data-state-renderer.js';
import { dataStateRetryStyles, dataStateSurfaceStyles } from '../../../internal/data-state-renderer.styles.js';
import type { GridHost, GridServices } from './data-grid-projection.js';

let cachedErrorCss: string | undefined;

/** Adopts the error-state surface and retry button styles into the grid shadow root on demand. */
export function adoptErrorStateStyles(css: typeof cssFn, host: HTMLElement): void {
  if (!host.shadowRoot) return;
  cachedErrorCss ??= css`
    ${dataStateSurfaceStyles('error')}
    ${dataStateRetryStyles}
  `.cssText;
  adoptStyles(host.shadowRoot, cachedErrorCss);
}

/** Renders the failed-load error row using the shared data-state surface. */
export function renderErrorRow<Row>(
  html: typeof htmlFn,
  css: typeof cssFn,
  host: GridHost<Row>,
  services: GridServices<Row>,
  colSpan: number,
  onRetry: () => void,
): TemplateResult {
  adoptErrorStateStyles(css, host);
  return html`
    <div role="row" aria-rowindex="2" part="error-row">
      <div part="error-cell" role="gridcell" aria-colspan=${colSpan}>
        ${renderDataState(
          host,
          {
            loading: false,
            error: true,
            empty: false,
            errorHeading: host.errorHeading,
            errorDescription: host.errorDescription,
            onRetry,
            emitRetryRequest: (detail, init: { cancelable: true }) =>
              services.emit('lr-retry-request', detail, init),
          },
          'error',
          'lr-retry-request',
        )}
      </div>
    </div>
  `;
}
