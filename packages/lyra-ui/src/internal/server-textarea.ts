import { escapeHtml } from './escape-html.js';

/**
 * The text a component's `<textarea>` starts with. Lit's server render drops a `.value` binding on a
 * textarea, whose value has no attribute, so the served field would be empty until hydration.
 */
export const SERVER_TEXTAREA_TEXT = /* @__PURE__ */ Symbol('lr-server-textarea-text');

/**
 * Writes `text` into the `<textarea>` elements of a Lit server render result, lazily, as it
 * renders. A single string populates the first `<textarea>`; an array populates each `<textarea>`
 * in document order (consuming an empty string for an empty textarea so later entries stay aligned).
 */
export function withServerTextareaText(result: unknown, text: string | readonly string[]): unknown {
  const texts = typeof text === 'string' ? [text] : text;
  let index = 0;
  if (!texts.some((entry) => entry !== '')) return result;
  const format = (value: string): string =>
    // The parser drops one newline right after the opening tag.
    value === '' ? '' : `${value.startsWith('\n') ? '\n' : ''}${escapeHtml(value)}`;
  const visit = (part: unknown): unknown => {
    if (index >= texts.length) return part;
    if (typeof part === 'string') {
      if (!part.includes('></textarea>')) return part;
      return part.replace(/><\/textarea>/g, () => {
        if (index >= texts.length) return '></textarea>';
        const content = format(texts[index++]!);
        return `>${content}</textarea>`;
      });
    }
    if (typeof part === 'function') return () => visit((part as () => unknown)());
    if (Array.isArray(part)) return part.map(visit);
    return part instanceof Promise ? part.then(visit) : part;
  };
  return visit(result);
}
