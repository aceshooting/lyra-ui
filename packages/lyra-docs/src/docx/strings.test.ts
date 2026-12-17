import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { DOCX_EDITOR_STRINGS } from './strings.js';

const strings: Readonly<Record<string, string>> = DOCX_EDITOR_STRINGS;

test('every literal message key in the editor and its tools has an English default', () => {
  const keys = new Set<string>();
  for (const file of readdirSync('src/docx')) {
    if (!file.endsWith('.ts') || file.endsWith('.test.ts') || file === 'strings.ts') continue;
    const source = readFileSync(resolve('src/docx', file), 'utf8');
    for (const match of source.matchAll(/['"](docxEditor\w+)['"]/gu)) keys.add(match[1]!);
  }
  assert(keys.size > 200);
  assert.deepEqual([...keys].filter(key => !Object.hasOwn(strings, key)), []);
});

test('size-limit and resize messages interpolate through placeholders, not concatenation', () => {
  assert.match(strings['docxEditorErrorTooLarge']!, /\{size\}.*\{elements\}/u);
  assert.match(strings['docxEditorResizeImageWithSize']!, /\{action\}.*\{dimensions\}/u);
  assert.match(strings['docxEditorErrorMount']!, /shadow root/u);
  assert.match(strings['docxEditorErrorEngine']!, /engine/u);
});
