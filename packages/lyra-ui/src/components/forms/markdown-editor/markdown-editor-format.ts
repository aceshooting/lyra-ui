import { FORMAT_BASE_ACTIONS, isFormatAction, parseFormatActions } from '../../../internal/format-actions.js';

/** A formatting action `<lr-markdown-editor>` can apply to its current selection. */
export type LyraMarkdownEditorAction =
  | 'heading'
  | 'bold'
  | 'italic'
  | 'code'
  | 'link'
  | 'quote'
  | 'bulleted-list'
  | 'numbered-list';

/** @internal Every action, in the default toolbar order. */
export const MARKDOWN_EDITOR_ACTIONS: readonly LyraMarkdownEditorAction[] = FORMAT_BASE_ACTIONS;

/** One replacement of `value.slice(from, to)` by `text`, and the selection to restore after it. */
export interface MarkdownEdit {
  readonly from: number;
  readonly to: number;
  readonly text: string;
  readonly selectionStart: number;
  readonly selectionEnd: number;
}

const INLINE_MARKERS: Readonly<Record<'bold' | 'italic', string>> = { bold: '**', italic: '_' };
const HEADING_PREFIX = '## ';
const ATX_HEADING = /^ {0,3}#{1,6}(?: |$)/;
const QUOTE_PREFIX = /^ {0,3}> ?/;
const BULLET_PREFIX = /^ {0,3}[-*+] /;
const NUMBER_PREFIX = /^ {0,3}\d{1,9}[.)] /;
const URL_LIKE = /^(?:https?:\/\/|mailto:)\S+$/i;

/** Whether `action` names a known formatting action. */
export function isMarkdownEditorAction(action: unknown): action is LyraMarkdownEditorAction {
  return isFormatAction(action, MARKDOWN_EDITOR_ACTIONS);
}

/** Parses a space-separated action list: unknown tokens are dropped and duplicates keep the first. */
export function parseMarkdownEditorActions(source: unknown): LyraMarkdownEditorAction[] {
  return parseFormatActions(source, MARKDOWN_EDITOR_ACTIONS);
}

function clampRange(value: string, start: number, end: number): [number, number] {
  const length = value.length;
  const a = Number.isFinite(start) ? Math.min(Math.max(Math.trunc(start), 0), length) : length;
  const b = Number.isFinite(end) ? Math.min(Math.max(Math.trunc(end), 0), length) : a;
  return a <= b ? [a, b] : [b, a];
}

function toggleInline(value: string, start: number, end: number, marker: string): MarkdownEdit {
  const size = marker.length;
  const selected = value.slice(start, end);
  // The selection sits just inside a wrapped run: remove the surrounding markers.
  if (value.slice(start - size, start) === marker && value.slice(end, end + size) === marker && start >= size) {
    return { from: start - size, to: end + size, text: selected, selectionStart: start - size, selectionEnd: end - size };
  }
  // The selection includes its own markers: remove them.
  if (selected.length >= size * 2 && selected.startsWith(marker) && selected.endsWith(marker)) {
    const inner = selected.slice(size, selected.length - size);
    return { from: start, to: end, text: inner, selectionStart: start, selectionEnd: start + inner.length };
  }
  // Markers hug the words, so leading/trailing whitespace stays outside them.
  const lead = /^\s*/.exec(selected)![0].length;
  const core = selected.trim();
  const trail = core === '' ? 0 : selected.length - lead - core.length;
  const text = `${selected.slice(0, lead)}${marker}${core}${marker}${selected.slice(selected.length - trail)}`;
  const innerStart = start + lead + size;
  return { from: start, to: end, text, selectionStart: innerStart, selectionEnd: innerStart + core.length };
}

function longestBacktickRun(text: string): number {
  let longest = 0;
  for (const match of text.matchAll(/`+/g)) longest = Math.max(longest, match[0].length);
  return longest;
}

function formatCode(value: string, start: number, end: number): MarkdownEdit {
  const selected = value.slice(start, end);
  if (selected.includes('\n')) {
    const fence = '`'.repeat(Math.max(3, longestBacktickRun(selected) + 1));
    const before = start > 0 && value[start - 1] !== '\n' ? '\n' : '';
    const after = end < value.length && value[end] !== '\n' ? '\n' : '';
    const body = selected.endsWith('\n') ? selected : `${selected}\n`;
    const text = `${before}${fence}\n${body}${fence}${after}`;
    const innerStart = start + before.length + fence.length + 1;
    return { from: start, to: end, text, selectionStart: innerStart, selectionEnd: innerStart + selected.length };
  }
  // The selection carries its own code span: remove the fence and its single padding spaces.
  const own = /^(`+)( ?)([^]*?)\2\1$/.exec(selected);
  const ownInner = own?.[3] ?? '';
  if (own && ownInner !== '' && longestBacktickRun(ownInner) < own[1]!.length) {
    const inner = ownInner;
    return { from: start, to: end, text: inner, selectionStart: start, selectionEnd: start + inner.length };
  }
  const run = longestBacktickRun(selected);
  if (run === 0) return toggleInline(value, start, end, '`');
  const fence = '`'.repeat(run + 1);
  const pad = selected.startsWith('`') || selected.endsWith('`') ? ' ' : '';
  // The selection sits just inside such a fence: remove it.
  if (value.slice(start - pad.length, start) === pad && value.slice(end, end + pad.length) === pad) {
    const outerStart = start - pad.length;
    const outerEnd = end + pad.length;
    let open = 0;
    while (value[outerStart - open - 1] === '`') open += 1;
    let close = 0;
    while (value[outerEnd + close] === '`') close += 1;
    if (open > run && open === close) {
      const from = outerStart - open;
      return { from, to: outerEnd + close, text: selected, selectionStart: from, selectionEnd: from + selected.length };
    }
  }
  const text = `${fence}${pad}${selected}${pad}${fence}`;
  const innerStart = start + fence.length + pad.length;
  return { from: start, to: end, text, selectionStart: innerStart, selectionEnd: innerStart + selected.length };
}

function formatLink(value: string, start: number, end: number): MarkdownEdit {
  const selected = value.slice(start, end);
  const trimmed = selected.trim();
  if (trimmed !== '' && URL_LIKE.test(trimmed)) {
    // A URL becomes the destination; the caret lands in the empty link text.
    const text = `[](${trimmed})`;
    return { from: start, to: end, text, selectionStart: start + 1, selectionEnd: start + 1 };
  }
  const destination = 'https://';
  // Surrounding whitespace stays outside the brackets, like the inline markers.
  const lead = /^\s*/.exec(selected)![0];
  const trail = trimmed === '' ? '' : selected.slice(lead.length + trimmed.length);
  const text = `${lead}[${trimmed}](${destination})${trail}`;
  if (trimmed === '') {
    return { from: start, to: end, text, selectionStart: start + lead.length + 1, selectionEnd: start + lead.length + 1 };
  }
  const urlStart = start + lead.length + trimmed.length + 3;
  return { from: start, to: end, text, selectionStart: urlStart, selectionEnd: urlStart + destination.length };
}

function lineBounds(value: string, start: number, end: number): [number, number] {
  // `lastIndexOf` reads a negative position as 0.
  const from = start === 0 ? 0 : value.lastIndexOf('\n', start - 1) + 1;
  // A selection ending at the start of a line does not include that line.
  const effectiveEnd = end > start && value[end - 1] === '\n' ? end - 1 : end;
  const next = value.indexOf('\n', effectiveEnd);
  return [from, next === -1 ? value.length : next];
}

function formatLines(
  value: string,
  start: number,
  end: number,
  action: 'heading' | 'quote' | 'bulleted-list' | 'numbered-list',
): MarkdownEdit {
  const [from, to] = lineBounds(value, start, end);
  const lines = value.slice(from, to).split('\n');
  const pattern = action === 'heading' ? ATX_HEADING : action === 'quote' ? QUOTE_PREFIX
    : action === 'bulleted-list' ? BULLET_PREFIX : NUMBER_PREFIX;
  const indent = (line: string): number => /^ */.exec(line)![0].length;
  const list = action === 'bulleted-list' || action === 'numbered-list';
  const blank = (line: string): boolean => line.trim() === '';
  // List items indented deeper than the selection's outermost lines are nested; they keep their own
  // markers and indentation either way.
  let outer = Infinity;
  if (list) for (const line of lines) if (!blank(line)) outer = Math.min(outer, indent(line));
  const nested = (line: string): boolean => list && !blank(line) && indent(line) > outer;
  const content = lines.filter(line => !blank(line) && !nested(line));
  const remove = content.length > 0 && content.every(line => pattern.test(line));
  let counter = 0;
  const next = lines.map((line) => {
    if (nested(line)) return line;
    if (remove) return line.replace(pattern, '');
    if (blank(line) && lines.length > 1) return action === 'quote' ? '>' : line;
    if (action === 'heading') return HEADING_PREFIX + line.replace(ATX_HEADING, '');
    if (action === 'quote') return `> ${line}`;
    if (action === 'bulleted-list') return `- ${line.replace(NUMBER_PREFIX, '')}`;
    counter += 1;
    return `${counter}. ${line.replace(BULLET_PREFIX, '')}`;
  });
  const text = next.join('\n');
  if (start === end && lines.length === 1) {
    // Keep the caret on the same character of the line's content.
    const caret = Math.min(Math.max(start + (text.length - (to - from)), from), from + text.length);
    return { from, to, text, selectionStart: caret, selectionEnd: caret };
  }
  return { from, to, text, selectionStart: from, selectionEnd: from + text.length };
}

/**
 * Computes the edit that applies `action` to `value`'s `[start, end)` selection. Inline actions
 * (bold, italic, code) toggle: a selection already wrapped by the action's markers is unwrapped.
 * Line actions (heading, quote, lists) act on every line the selection touches and toggle when every
 * non-blank line already carries the prefix. Pure: never reads or writes the DOM.
 */
export function formatMarkdown(value: string, start: number, end: number, action: LyraMarkdownEditorAction): MarkdownEdit {
  const [a, b] = clampRange(value, start, end);
  if (action === 'bold' || action === 'italic') return toggleInline(value, a, b, INLINE_MARKERS[action]);
  if (action === 'code') return formatCode(value, a, b);
  if (action === 'link') return formatLink(value, a, b);
  return formatLines(value, a, b, action);
}

/** @internal Applies an edit to a string; the reference result of what the editor writes to its textarea. */
export function applyMarkdownEdit(value: string, edit: MarkdownEdit): string {
  return value.slice(0, edit.from) + edit.text + value.slice(edit.to);
}
