import { html, nothing, type TemplateResult } from 'lit';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { chevronIcon, minusIcon, plusIcon } from '../../../internal/icons.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { keepPagerFocus } from '../viewer-pager.js';
import { MAX_ZOOM, MIN_ZOOM } from './pdf-page-renderer.js';

/** The control that takes keyboard focus when a focused toolbar button disables itself. */
const TOOLBAR_FOCUS_TWINS = new Map([
  ['previous-button', 'next-button'],
  ['next-button', 'previous-button'],
  ['zoom-out-button', 'zoom-in-button'],
  ['zoom-in-button', 'zoom-out-button'],
]);

/** Keeps focus on the toolbar's paired control, or on the viewer region when neither pager nor
 *  zoom twin can take it (a one-page document, or a toolbar replaced by a load). The region is a
 *  programmatic stop only while it holds that focus. */
export function keepPdfToolbarFocus(host: HTMLElement, focusedPart: string | null): void {
  const base = focusedPart === null
    ? null
    : host.shadowRoot?.querySelector<HTMLElement>('[part="base"]') ?? null;
  const prepared = base !== null && !base.hasAttribute('tabindex');
  if (prepared) base.tabIndex = -1;
  keepPagerFocus(host, focusedPart, TOOLBAR_FOCUS_TWINS, base);
  if (!prepared) return;
  if (shadowFocusTarget(host) === base) {
    base.addEventListener('focusout', () => base.removeAttribute('tabindex'), { once: true });
  } else {
    base.removeAttribute('tabindex');
  }
}

export interface PdfToolbarContext {
  readonly ready: boolean;
  readonly page: number;
  readonly pageCount: number;
  readonly zoom: number;
  readonly compact: boolean;
  readonly locale: string;
  readonly localize: (key: string, fallback?: string, values?: Record<string, string>) => string;
  readonly onPrevious: () => void;
  readonly onNext: () => void;
  readonly onZoomOut: () => void;
  readonly onZoomIn: () => void;
}

export function renderPdfToolbar(context: PdfToolbarContext): TemplateResult {
  if (!context.ready) return html``;
  const numberFormat = getNumberFormat(context.locale);
  const formattedZoom = numberFormat.format(Math.round(context.zoom * 100));
  return html`<div part="toolbar">
    <button type="button" part="previous-button" data-action="previous" ?disabled=${context.page <= 1} aria-label=${context.compact ? context.localize('pdfViewerPreviousPage') : nothing} @click=${context.onPrevious}>${context.compact ? html`<span class="toolbar-icon previous-icon" aria-hidden="true">${chevronIcon()}</span>` : context.localize('pdfViewerPreviousPage')}</button>
    <span part="page-indicator">${context.localize('pdfViewerPageOf', undefined, {
      page: numberFormat.format(context.page),
      total: numberFormat.format(context.pageCount),
    })}</span>
    <button type="button" part="next-button" data-action="next" ?disabled=${context.page >= context.pageCount} aria-label=${context.compact ? context.localize('pdfViewerNextPage') : nothing} @click=${context.onNext}>${context.compact ? html`<span class="toolbar-icon next-icon" aria-hidden="true">${chevronIcon()}</span>` : context.localize('pdfViewerNextPage')}</button>
    <button type="button" part="zoom-out-button" data-action="zoom-out" ?disabled=${context.zoom <= MIN_ZOOM} aria-label=${context.compact ? context.localize('pdfViewerZoomOut') : nothing} @click=${context.onZoomOut}>${context.compact ? html`<span class="toolbar-icon" aria-hidden="true">${minusIcon()}</span>` : context.localize('pdfViewerZoomOut')}</button>
    <span part="zoom-indicator">${context.localize('pdfViewerCurrentZoom', undefined, { percent: formattedZoom })}</span>
    <button type="button" part="zoom-in-button" data-action="zoom-in" ?disabled=${context.zoom >= MAX_ZOOM} aria-label=${context.compact ? context.localize('pdfViewerZoomIn') : nothing} @click=${context.onZoomIn}>${context.compact ? html`<span class="toolbar-icon" aria-hidden="true">${plusIcon()}</span>` : context.localize('pdfViewerZoomIn')}</button>
  </div>`;
}
