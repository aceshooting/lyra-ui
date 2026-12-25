import { escapeHtml } from './escape-html.js';

/**
 * The text a component's `<textarea>` starts with. Lit's server render drops a `.value` binding on a
 * textarea, whose value has no attribute, so the served field would be empty until hydration.
 */
export const SERVER_TEXTAREA_TEXT = Symbol('lr-server-textarea-text');

/** Writes `text` into the first `<textarea>` of a Lit server render result, lazily, as it renders. */
export function withServerTextareaText(result: unknown, text: string): unknown {
  let pending = text !== '';
  // The parser drops one newline right after the opening tag.
  const content = `${text.startsWith('\n') ? '\n' : ''}${escapeHtml(text)}`;
  const visit = (part: unknown): unknown => {
    if (!pending) return part;
    if (typeof part === 'string') {
      if (!part.includes('></textarea>')) return part;
      pending = false;
      return part.replace('></textarea>', () => `>${content}</textarea>`);
    }
    if (typeof part === 'function') return () => visit((part as () => unknown)());
    if (Array.isArray(part)) return part.map(visit);
    return part instanceof Promise ? part.then(visit) : part;
  };
  return visit(result);
}
