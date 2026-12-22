import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { DOCX_COMMAND_CATALOG } from './command-catalog.js';
import { DOCX_EDITOR_STRINGS } from './strings.js';

const strings: Readonly<Record<string, string | Readonly<Record<string, string>>>> = DOCX_EDITOR_STRINGS;

test('every literal message key in the editor and its tools has an English default', () => {
  const keys = new Set<string>();
  for (const file of readdirSync('src/docx')) {
    if (!file.endsWith('.ts') || file.endsWith('.test.ts') || file === 'strings.ts') continue;
    const source = readFileSync(resolve('src/docx', file), 'utf8');
    for (const match of source.matchAll(/['"](docxEditor\w+)['"]/gu)) keys.add(match[1]!);
  }
  for (const item of DOCX_COMMAND_CATALOG) { keys.add(item.labelKey); keys.add(item.descriptionKey); }
  assert(keys.size > 200);
  assert.deepEqual([...keys].filter(key => !Object.hasOwn(strings, key)), []);
});

test('every key in DOCX_EDITOR_STRINGS is referenced by runtime source without orphans', () => {
  const runtimeFiles = readdirSync('src/docx').filter(file => file.endsWith('.ts') && !file.endsWith('.test.ts') && file !== 'strings.ts');
  const combined = runtimeFiles.map(file => readFileSync(resolve('src/docx', file), 'utf8')).join('\n');
  const catalogKeys = new Set(DOCX_COMMAND_CATALOG.flatMap(item => [item.labelKey, item.descriptionKey]));
  const dynamicPatterns = [
    /^docxEditorColor[A-Z]/u,
    /^docxEditorTableBorder[A-Z]/u,
    /^docxEditorCommand(?:Document|Format|Insert|Navigate)$/u,
  ];
  const unused = Object.keys(strings).filter(key =>
    !catalogKeys.has(key) && !combined.includes(`'${key}'`) && !dynamicPatterns.some(pattern => pattern.test(key)),
  );
  assert.deepEqual(unused, [], `unused catalog keys: ${unused.join(', ')}`);
});

test('size-limit, resize and plural table dimension messages use proper placeholders and plural forms', () => {
  assert.match(String(strings['docxEditorErrorTooLarge']), /\{size\}.*\{elements\}/u);
  assert.match(String(strings['docxEditorResizeImageWithSize']), /\{action\}.*\{dimensions\}/u);
  assert.match(String(strings['docxEditorErrorMount']), /shadow root/u);
  assert.match(String(strings['docxEditorErrorEngine']), /engine/u);
  assert.deepEqual(strings['docxEditorTableRowCount'], { one: '{count} row', other: '{count} rows' });
  assert.deepEqual(strings['docxEditorTableColumnCount'], { one: '{count} column', other: '{count} columns' });
});
