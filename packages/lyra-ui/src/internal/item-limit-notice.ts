import { html, nothing, type TemplateResult } from 'lit';
import { distinctNotices } from './distinct-notices.js';

interface NoticeHost {
  formatLocaleNumber(value: number): string;
  localize(key: string, fallback: undefined, values: Record<string, string>): string;
}

/** Combine retained counts with any localized quota text, showing each sentence only once. */
export function renderItemLimit(host: object, ...limits: readonly (number | string | undefined)[]): TemplateResult | typeof nothing {
  const element = host as NoticeHost;
  const notices = limits.flatMap((limit) => {
    if (!limit) return [];
    return [typeof limit === 'string' ? limit : element.localize('treeLimit', undefined, { count: element.formatLocaleNumber(limit) })];
  });
  return notices.length
    ? html`${distinctNotices(notices).map((notice) => html`<p part="limit" role="note">${notice}</p>`)}`
    : nothing;
}
