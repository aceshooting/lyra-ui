import { html, nothing, type TemplateResult } from 'lit';
import type { LyraLocaleStrings } from '../../../internal/localization.js';

/** Every text the render helpers of the viewer show. */
export type OpenapiMessageKey =
  | 'cancel' | 'download' | 'loading' | 'navigation' | 'openapiViewerBinaryResponse' | 'openapiViewerNoSecurity'
  | 'openapiViewerResponseTruncated' | 'openapiViewerScopes' | 'openapiViewerSecurityAny' | 'openapiViewerTagOperations'
  | 'openapiViewerTryIt' | 'otherCategory' | 'schemaViewerRequired' | 'showMore' | 'statusError' | 'toolParamBooleanUnset';

/** What the render helpers of the viewer need from the element. */
export interface OpenapiViewContext {
  readonly localize: (key: OpenapiMessageKey, fallback?: string, values?: Record<string, string | number>) => string;
  readonly strings: LyraLocaleStrings;
  readonly locale: string | undefined;
}

/** Built through a call so that the string slice of the viewer follows each key to its helper. */
export function createViewContext(context: OpenapiViewContext): OpenapiViewContext {
  return context;
}

/** Any character that can open a Markdown construct, or a line that opens a list. */
const MARKDOWN = /[*_`#[\]<>|~\\&]|https?:|www\.|\n|^\s*(?:[-+]|\d+[.)])\s/;

/**
 * A description from the document. Only text with Markdown in it takes a Markdown view: an operation
 * can carry a hundred descriptions, most of them one plain sentence, and each view is a parse and a
 * tab stop.
 */
export function renderProse(context: OpenapiViewContext, text: string, headingOffset = 3): TemplateResult | typeof nothing {
  const content = text.trim();
  if (!content) return nothing;
  if (!MARKDOWN.test(content)) return html`<p>${content}</p>`;
  return html`<lr-markdown-core heading-offset=${headingOffset} .content=${content} .strings=${context.strings}></lr-markdown-core>`;
}
