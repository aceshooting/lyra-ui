import { html, nothing, type TemplateResult } from 'lit';
import { inputLimitCounts } from './collection-snapshot.js';
import { distinctNotices } from './distinct-notices.js';

interface NoticeHost {
  localize(key: string, fallback: undefined, values: Record<string, string>): string;
}

/** The visible notices of a component without its own message; `collection` names what was cut. */
export function renderInputLimit(host: object, properties: string | readonly string[], collection: (property: string) => string): TemplateResult | typeof nothing {
  const notices = [properties].flat().flatMap((property) => {
    const counts = inputLimitCounts(host, property);
    return counts
      ? [(host as NoticeHost).localize('knowledgeBaseAdminInputLimit', undefined, { collection: collection(property), ...counts })]
      : [];
  });
  return notices.length
    ? html`${distinctNotices(notices).map((notice) => html`<p part="limit" role="note">${notice}</p>`)}`
    : nothing;
}
