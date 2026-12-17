import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  assembleFamilyDoc, hasFamilyDocs, locateFamilyDocLine, readAuthoredDoc, readFamilyDocFiles,
} from './family-docs.mjs';

function scratch(t, order, files) {
  const root = mkdtempSync(join(tmpdir(), 'lyra-family-docs-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'llms/forms'), { recursive: true });
  if (order) writeFileSync(join(root, 'llms/forms/order.json'), JSON.stringify(order));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, 'llms', name), text);
  return root;
}

test('section files assemble in their listed order with links written from llms/', (t) => {
  const root = scratch(t, ['lr-b', 'lr-a', 'lr-a-more'], {
    'forms/lr-a.md': '## `lr-a`\n\n**Properties:**\n\n- `one`\n',
    'forms/lr-a-more.md': '- `two`\n',
    'forms/lr-b.md': '## `lr-b`\n\nSee [a](./lr-a.md#lr-a) and [shared](../shared/x.md#y).\n',
  });
  assert.equal(readAuthoredDoc(root, 'llms/forms.md'),
    '## `lr-b`\n\nSee [a](#lr-a) and [shared](shared/x.md#y).\n\n## `lr-a`\n\n**Properties:**\n\n- `one`\n- `two`\n');
  const files = readFamilyDocFiles(root, 'forms');
  const assembled = assembleFamilyDoc(files).split('\n');
  for (const { path, text } of files) {
    const heading = text.split('\n')[0];
    assert.deepEqual(locateFamilyDocLine(files, assembled.indexOf(heading) + 1), { path, line: 1 });
  }
  assert.throws(() => locateFamilyDocLine(files, 99), /past the end/u);
});

test('an unlisted, missing or repeated section file fails instead of being dropped', (t) => {
  const files = { 'forms/lr-a.md': '## `lr-a`\n', 'forms/lr-b.md': '## `lr-b`\n' };
  assert.throws(() => readFamilyDocFiles(scratch(t, ['lr-a'], files), 'forms'), /not listed: lr-b\.md/u);
  assert.throws(() => readFamilyDocFiles(scratch(t, ['lr-a', 'lr-b', 'lr-c'], files), 'forms'), /missing: lr-c\.md/u);
  assert.throws(() => readFamilyDocFiles(scratch(t, ['lr-a', 'lr-b', 'lr-a'], files), 'forms'), /disagrees/u);
});

test('a document without a section directory is read as a single file', (t) => {
  const root = scratch(t, undefined, { 'forms.md': '## `lr-a`\n' });
  assert.equal(hasFamilyDocs(root, 'forms'), false);
  assert.equal(readAuthoredDoc(root, 'llms/forms.md'), '## `lr-a`\n');
});
