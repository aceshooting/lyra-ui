import { createAnsiParser } from '../../../internal/ansi.js';
import { ViewerSearchWorkBudget } from '../viewer-search-limits.js';
import { type NotebookOutput, isDenseArray } from './notebook-document.js';

// Extracts the searchable text of notebook outputs.

/** A traceback as lines; a single string (accepted by validation) is one line, not characters. */
export function tracebackLines(traceback: unknown): readonly string[] {
  if (typeof traceback === 'string') return [traceback];
  return Array.isArray(traceback) ? traceback as readonly string[] : [];
}

/** Whether a MIME payload is non-empty text, without joining its chunks. */
export function hasMimeText(data: Readonly<Record<string, unknown>>, mime: string): boolean {
  if (!Object.prototype.hasOwnProperty.call(data, mime)) return false;
  const value = data[mime];
  if (typeof value === 'string') return value !== '';
  return Array.isArray(value) && isDenseArray(value) && value.every((item) => typeof item === 'string')
    && value.some((item) => item !== '');
}

/** Reads up to `maxLength` code units of a text-bearing MIME payload without joining past the budget. */
function boundedMimeText(
  data: Readonly<Record<string, unknown>>,
  mime: string,
  maxLength: number,
): { text: string; truncated: boolean } {
  const value = data[mime];
  if (typeof value === 'string') {
    return value.length > maxLength
      ? { text: value.slice(0, maxLength), truncated: true }
      : { text: value, truncated: false };
  }
  const chunks: string[] = [];
  let length = 0;
  for (const part of value as readonly string[]) {
    if (length + part.length > maxLength) {
      chunks.push(part.slice(0, maxLength - length));
      return { text: chunks.join(''), truncated: true };
    }
    chunks.push(part);
    length += part.length;
  }
  return { text: chunks.join(''), truncated: false };
}

/** Keys and primitive values of a validated JSON output, the text `lr-json-viewer` shows. */
function* jsonSearchParts(value: unknown, budget: ViewerSearchWorkBudget, inspection: ViewerSearchWorkBudget): Generator<string> {
  const pending: unknown[] = [value];
  while (pending.length) {
    const current = pending.pop();
    // An empty container yields no text, so each visited node is charged on its own.
    if (!inspection.consume('')) {
      budget.complete = false;
      return;
    }
    if (current === null || typeof current !== 'object') {
      yield String(current);
      yield ' ';
      continue;
    }
    if (Array.isArray(current)) {
      for (let index = current.length - 1; index >= 0; index--) pending.push(current[index]);
      continue;
    }
    const entries = Object.entries(current as Record<string, unknown>);
    // A key is a string, so it pops (and is searched) just ahead of its own value.
    for (let index = entries.length - 1; index >= 0; index--) pending.push(entries[index]![1], entries[index]![0]);
  }
}

function* notebookSearchTextParts(text: unknown): Generator<string> {
  if (typeof text === 'string') {
    yield text;
    return;
  }
  if (!Array.isArray(text) || !isDenseArray(text)) return;
  for (const part of text) if (typeof part === 'string') yield part;
}

const MARKUP_ENTITIES: Readonly<Record<string, string>> = { lt: '<', gt: '>', quot: '"', apos: '\'', amp: '&' };

function isMarkupTagBoundary(markup: string, index: number): boolean {
  return /[\t\n\f\r />]/.test(markup[index] ?? '');
}

function markupTagEnd(markup: string, start: number): number {
  let quote = '';
  let inName = true, beforeValue = false, unquotedValue = false;
  for (let index = start; index < markup.length; index++) {
    const character = markup[index]!;
    if (quote) {
      if (character === quote) quote = '';
      continue;
    }
    if (character === '>') return index;
    const whitespace = /[\t\n\f\r ]/.test(character);
    if (inName) {
      if (whitespace || (character === '/' && index > start)) inName = false;
      continue;
    }
    if (beforeValue) {
      if (whitespace) continue;
      beforeValue = false;
      if (character === '"' || character === '\'') quote = character;
      else unquotedValue = true;
    } else if (unquotedValue) {
      if (whitespace) unquotedValue = false;
    } else if (character === '=') {
      beforeValue = true;
    }
  }
  return -1;
}

/** Visible text of HTML/SVG markup (no tags, comments, script/style), in one linear pass. */
function visibleMarkupText(markup: string): string {
  // ASCII-only lowering keeps every offset aligned with `markup`: a full lowercase can lengthen
  // the string (U+0130) and shift tag detection away from the bytes it inspects.
  const lower = markup.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
  let text = '';
  let index = 0;
  while (index < markup.length) {
    const open = markup.indexOf('<', index);
    if (open < 0) {
      text += markup.slice(index);
      break;
    }
    text += markup.slice(index, open) + ' ';
    if (lower.startsWith('<!--', open)) {
      const end = markup.indexOf('-->', open + 4);
      index = end < 0 ? markup.length : end + 3;
      continue;
    }
    const close = markupTagEnd(markup, open + 1);
    if (close < 0) break;
    const rawText = lower.startsWith('<script', open) && isMarkupTagBoundary(lower, open + 7) ? '</script'
      : lower.startsWith('<style', open) && isMarkupTagBoundary(lower, open + 6) ? '</style' : '';
    if (rawText) {
      let end = lower.indexOf(rawText, close + 1);
      // A longer tag name is still raw text, not a closing script/style element.
      while (end >= 0 && !isMarkupTagBoundary(lower, end + rawText.length)) {
        end = lower.indexOf(rawText, end + rawText.length);
      }
      const endClose = end < 0 ? -1 : markupTagEnd(markup, end + 2);
      index = endClose < 0 ? markup.length : endClose + 1;
      continue;
    }
    index = close + 1;
  }
  return text.replace(/&(lt|gt|quot|apos|amp);/g, (_entity, name: string) => MARKUP_ENTITIES[name]!);
}

/** Searches only what `renderOutput()` shows for each output.
 *  `budget` charges the visible text a pass folds and matches; `inspection` separately charges the
 *  raw input stripped before it (markup, ANSI escapes, JSON structure), so neither can exceed the
 *  per-pass ceiling and exhausting either reports a lower bound. */
export function* notebookOutputSearchParts(
  outputs: readonly NotebookOutput[],
  budget: ViewerSearchWorkBudget,
  inspection: ViewerSearchWorkBudget,
): Generator<string> {
  for (const output of outputs) {
    if (output.output_type === 'stream' || output.output_type === 'error') {
      const parser = createAnsiParser();
      const parts = output.output_type === 'stream'
        ? notebookSearchTextParts(output.text)
        : [`${output.ename ?? ''}: ${output.evalue ?? ''}`, ...tracebackLines(output.traceback)];
      let first = true;
      for (const part of parts) {
        if (!first && output.output_type === 'error') yield '\n';
        first = false;
        for (let offset = 0; offset < part.length; offset += 4096) {
          // Escape sequences are stripped before the joined text is charged, so charge the raw input.
          const chunk = part.slice(offset, offset + 4096);
          if (!inspection.consume(chunk)) {
            budget.complete = false;
            return;
          }
          for (const segment of parser.push(chunk)) yield segment.text;
        }
      }
      yield ' ';
      continue;
    }
    const data = output.data;
    if (data && Object.prototype.hasOwnProperty.call(data, 'text/plain')) {
      yield* notebookSearchTextParts(data['text/plain']);
      yield ' ';
    }
    if (data && !hasMimeText(data, 'image/png') && !hasMimeText(data, 'image/jpeg')) {
      const mime = hasMimeText(data, 'image/svg+xml')
        ? 'image/svg+xml'
        : hasMimeText(data, 'text/html') ? 'text/html' : '';
      if (mime) {
        // Tags, comments and script/style text are stripped before the joined text is charged, so
        // the raw markup this pass inspects is charged to the inspection ceiling.
        const { text, truncated } = boundedMimeText(data, mime, Math.min(budget.remainingWork, inspection.remainingWork));
        if (text) inspection.consume(text);
        if (text) yield visibleMarkupText(text);
        if (truncated) budget.complete = false;
      } else if (Object.prototype.hasOwnProperty.call(data, 'application/json')) {
        const json = data['application/json'];
        if (typeof json === 'string') yield json;
        else yield* jsonSearchParts(json, budget, inspection);
      }
    }
    yield ' ';
  }
}
