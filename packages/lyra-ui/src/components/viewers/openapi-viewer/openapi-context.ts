import { html, nothing, type TemplateResult } from 'lit';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';

/** Default length of the text body, and the most `max-body-length` allows. */
export const DEFAULT_MAX_BODY_LENGTH = 16384;
export const MAX_BODY_LENGTH_CEILING = 1_048_576;
/** Default bytes of response text shown, and the most `max-response-bytes` allows. */
export const DEFAULT_MAX_RESPONSE_BYTES = 65536;
export const MAX_RESPONSE_BYTES_CEILING = 16 * 1024 * 1024;

/** Every text the render helpers of the viewer show. */
export type OpenapiMessageKey =
  | 'cancel' | 'download' | 'loading' | 'navigation' | 'openapiViewerBinaryResponse' | 'openapiViewerNoSecurity'
  | 'openapiViewerResponseTruncated' | 'openapiViewerScopes' | 'openapiViewerSecurityAny' | 'openapiViewerTagOperations'
  | 'openapiViewerTryIt' | 'otherCategory' | 'schemaViewerRequired' | 'showMore' | 'statusError' | 'toolParamBooleanUnset'
  | 'treeLimit' | 'contextInspectorTruncated' | 'logViewerFieldsTruncated';

/** What the render helpers of the viewer need from the element. */
export interface OpenapiViewContext {
  readonly localize: (key: OpenapiMessageKey, fallback?: string, values?: Record<string, string | number>) => string;
  readonly strings: LyraLocaleStrings;
  readonly locale: string | undefined;
  readonly markdownLinks: () => unknown;
}

/** Built through a call so that the string slice of the viewer follows each key to its helper. */
export function createViewContext(context: OpenapiViewContext): OpenapiViewContext {
  return context;
}

/** What a display limit cut: a list after its first entries, a text, or the levels of a nested schema. */
export type OpenapiLimitUnit = 'items' | 'text' | 'levels';

/** Renders a localized truncation notice when a display limit omits additional content. */
export function renderLimitNotice(context: OpenapiViewContext, limit: number, unit: OpenapiLimitUnit = 'items'): TemplateResult {
  const message = unit === 'text'
    ? context.localize('contextInspectorTruncated')
    : unit === 'levels'
      ? context.localize('logViewerFieldsTruncated')
      : context.localize('treeLimit', undefined, { count: getNumberFormat(context.locale).format(limit) });
  return html`<p part="limit" role="note">${message}</p>`;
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
  return html`<lr-markdown-core
    heading-offset=${headingOffset}
    .content=${content}
    .strings=${context.strings}
    .withoutImages=${true}
    ${context.markdownLinks()}
  ></lr-markdown-core>`;
}
