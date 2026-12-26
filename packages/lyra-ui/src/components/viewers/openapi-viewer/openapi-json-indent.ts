import { mediaEssence } from './openapi-request.js';
import type { OperationAnswer } from './openapi-response.js';

const MAX_DEPTH = 100;
const MAX_LENGTH = 32 * 1024 * 1024;

/**
 * Indents JSON text by its tokens, so numbers, escapes and repeated keys stay as they were sent.
 * Text that is not JSON, or that would grow past the bounds, is returned unchanged.
 * @internal
 */
export function indentJsonText(text: string): string {
  try { JSON.parse(text); } catch { return text; }
  const parts: string[] = [];
  let length = 0;
  let depth = 0;
  let opened = false;
  const add = (part: string): void => {
    parts.push(part);
    length += part.length;
  };
  const line = (): void => { add('\n' + '  '.repeat(depth)); };
  for (const [token] of text.matchAll(/\x22[^\x22\\]*(?:\\.[^\x22\\]*)*\x22|[{}[\],:]|[^\s{}[\],:\x22]+/g)) {
    const closing = token === '}' || token === ']';
    if (closing) depth--;
    // An empty object or array stays on its line.
    if (opened !== closing) line();
    opened = token === '{' || token === '[';
    if (opened) depth++;
    add(token);
    if (token === ',') line();
    else if (token === ':') add(' ');
    if (depth > MAX_DEPTH || length > MAX_LENGTH) return text;
  }
  return parts.join('');
}

const indented = new WeakMap<OperationAnswer, string>();

/** The text to show for a complete JSON answer; any other text as it arrived. */
export function indentedAnswer(answer: OperationAnswer): string | undefined {
  const { text, truncated, headers } = answer;
  const type = headers.find(([name]) => name.toLowerCase() === 'content-type')?.[1] ?? '';
  if (text === undefined || truncated || !/[/+]json$/.test(mediaEssence(type))) return text;
  let shown = indented.get(answer);
  if (shown === undefined) indented.set(answer, shown = indentJsonText(text));
  return shown;
}
