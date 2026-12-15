/**
 * Formatting actions shared by the library's text editors. `<lr-markdown-editor>` offers the base
 * set; `<lr-rich-text-editor>` offers the base set plus its own semantic actions.
 */
export type LyraFormatBaseAction =
  | 'heading'
  | 'bold'
  | 'italic'
  | 'code'
  | 'link'
  | 'quote'
  | 'bulleted-list'
  | 'numbered-list';

/** Every base action, in the default toolbar order. */
export const FORMAT_BASE_ACTIONS: readonly LyraFormatBaseAction[] = [
  'heading',
  'bold',
  'italic',
  'code',
  'link',
  'quote',
  'bulleted-list',
  'numbered-list',
];

/** Whether `action` is one of `known`. */
export function isFormatAction<Action extends string>(action: unknown, known: readonly Action[]): action is Action {
  return typeof action === 'string' && (known as readonly string[]).includes(action);
}

/** Parses a space-separated action list: unknown tokens are dropped and duplicates keep the first. */
export function parseFormatActions<Action extends string>(source: unknown, known: readonly Action[]): Action[] {
  if (typeof source !== 'string') return [];
  const result: Action[] = [];
  for (const token of source.split(/\s+/)) {
    if (isFormatAction(token, known) && !result.includes(token)) result.push(token);
  }
  return result;
}
