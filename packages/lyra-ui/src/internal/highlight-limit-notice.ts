import { html, nothing, type TemplateResult } from 'lit';
import { getPlainNumberFormat } from './intl-cache.js';

interface NoticeHost {
  readonly effectiveLocale: string;
  localize(key: string, fallback: undefined, values: Record<string, string>): string;
}

/** The visible notice of a viewer that draws only `shown` of `total` highlights, else nothing.
 *  An infinite `total` means that nobody counted them. */
export function renderHighlightLimit(host: object, shown: number, total: number): TemplateResult | typeof nothing {
  if (total <= shown) return nothing;
  const element = host as NoticeHost;
  const number = getPlainNumberFormat(element.effectiveLocale);
  if (total === Infinity) {
    return html`<p part="limit" role="note">${element.localize('treeLimit', undefined, { count: number.format(shown) })}</p>`;
  }
  return html`<p part="limit" role="note">${element.localize('imageViewerHighlightsLimited', undefined, {
    shown: number.format(shown), total: number.format(total),
  })}</p>`;
}
