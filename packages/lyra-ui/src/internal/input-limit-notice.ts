import { html, nothing, type TemplateResult } from 'lit';
import { inputLimitCounts } from './collection-snapshot.js';

interface NoticeHost {
  localize(key: string, fallback: undefined, values: Record<string, string>): string;
}

/** The visible notice of a component without its own message; `collection` names what was cut. */
export function renderInputLimit(host: object, property: string, collection: () => string): TemplateResult | typeof nothing {
  const counts = inputLimitCounts(host, property);
  return counts ? html`<p part="limit" role="note">${(host as NoticeHost)
    .localize('knowledgeBaseAdminInputLimit', undefined, { collection: collection(), ...counts })}</p>` : nothing;
}
