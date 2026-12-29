import { html, nothing, type TemplateResult } from 'lit';
import type { LyraAnchorKind, LyraHighlight } from './document-anchors.js';
import { getPlainNumberFormat } from './intl-cache.js';
import { renderItemLimit } from './item-limit-notice.js';

interface NoticeHost {
  readonly effectiveLocale: string;
  localize(key: string, fallback: undefined, values: Record<string, string>): string;
}

/** The visible notice of a viewer that draws only `shown` of `total` highlights, else nothing.
 *  An infinite `total` means that nobody counted them. */
export function renderHighlightLimit(host: object, shown: number, total: number): TemplateResult | typeof nothing {
  if (total <= shown) return nothing;
  if (total === Infinity) return renderItemLimit(host, shown);
  const element = host as NoticeHost;
  const number = getPlainNumberFormat(element.effectiveLocale);
  return html`<p part="limit" role="note">${element.localize('imageViewerHighlightsLimited', undefined, {
    shown: number.format(shown), total: number.format(total),
  })}</p>`;
}

/** As above for a viewer that stops after 100 highlights whose anchor is one of `kinds`. */
export function renderPaintedHighlightLimit(
  host: { readonly highlights: readonly LyraHighlight[] },
  shown: number,
  ...kinds: LyraAnchorKind[]
): TemplateResult | typeof nothing {
  if (shown < 100) return nothing;
  return renderHighlightLimit(host, shown, host.highlights.filter(({ anchor }) => kinds.includes(anchor.kind)).length);
}
