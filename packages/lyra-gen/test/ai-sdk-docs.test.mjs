import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('the AI SDK guide names and links the version the tests run against', () => {
  const pinned = JSON.parse(read('package.json')).devDependencies.ai;
  const named = [...read('docs/ai-sdk.md').matchAll(/\bai(?:@|%40)(\d+\.\d+\.\d+)/gu)].map(match => match[1]);
  assert.ok(named.length >= 3);
  assert.deepEqual([...new Set(named)], [pinned], 'Update docs/ai-sdk.md together with the ai dependency.');
});
