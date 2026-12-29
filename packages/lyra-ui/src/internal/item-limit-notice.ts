import { html, nothing, type TemplateResult } from 'lit';

interface NoticeHost {
  formatLocaleNumber(value: number): string;
  localize(key: string, fallback: undefined, values: Record<string, string>): string;
}

/** The visible notice of a list that shows only its first `count` items; none without a `count` or items. */
export function renderItemLimit(host: object, count: number | undefined): TemplateResult | typeof nothing {
  if (!count) return nothing;
  const element = host as NoticeHost;
  return html`<p part="limit" role="note">${element.localize('treeLimit', undefined, { count: element.formatLocaleNumber(count) })}</p>`;
}
