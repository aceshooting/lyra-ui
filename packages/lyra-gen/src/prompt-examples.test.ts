import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog } from './catalog.js';
import { buildCatalogPrompt } from './prompts.js';
import type { LyraGenNode } from './types.js';

const example = (id: string, type: string, text: string): LyraGenNode => ({ id, type, text });
const catalog = createCatalog({ id: 'examples', version: '1', components: {
  note: { tag: 'p', properties: {}, text: true, examples: [example('n1', 'note', 'NOTE-EXAMPLE')] },
  quote: { tag: 'p', properties: {}, text: true, examples: [example('q1', 'quote', 'QUOTE-EXAMPLE')] },
  plain: { tag: 'p', properties: {}, text: true },
} });
const has = (prompt: string, ...names: string[]) => names.map(name => prompt.includes(name));

test('examples accepts a role list in every profile and format', () => {
  for (const options of [{}, { profile: 'signature' as const }, { format: 'markup' as const }, { profile: 'signature' as const, format: 'markup' as const }]) {
    const some = buildCatalogPrompt(catalog, { ...options, examples: ['quote'] });
    assert.deepEqual(has(some, 'QUOTE-EXAMPLE', 'NOTE-EXAMPLE'), [true, false], JSON.stringify(options));
    const all = buildCatalogPrompt(catalog, { ...options, examples: ['note', 'quote', 'plain'] });
    assert.deepEqual(has(all, 'QUOTE-EXAMPLE', 'NOTE-EXAMPLE'), [true, true], JSON.stringify(options));
    assert.deepEqual(has(buildCatalogPrompt(catalog, { ...options, examples: [] }), 'QUOTE-EXAMPLE', 'NOTE-EXAMPLE'), [false, false], JSON.stringify(options));
    assert.deepEqual(has(buildCatalogPrompt(catalog, { ...options, examples: true }), 'QUOTE-EXAMPLE', 'NOTE-EXAMPLE'), [true, true], JSON.stringify(options));
    assert.deepEqual(has(buildCatalogPrompt(catalog, { ...options, examples: false }), 'QUOTE-EXAMPLE', 'NOTE-EXAMPLE'), [false, false], JSON.stringify(options));
  }
});

test('a role list matches the boolean output when it names every role and shrinks the prompt otherwise', () => {
  const everyRole = Object.keys(catalog.components);
  assert.equal(buildCatalogPrompt(catalog, { examples: everyRole }), buildCatalogPrompt(catalog, { examples: true }));
  assert.equal(buildCatalogPrompt(catalog, { examples: [] }), buildCatalogPrompt(catalog, { examples: false }));
  assert.equal(buildCatalogPrompt(catalog, { examples: ['plain'] }), buildCatalogPrompt(catalog, { examples: false }));
  assert.ok(buildCatalogPrompt(catalog, { examples: ['note'] }).length < buildCatalogPrompt(catalog, { examples: true }).length);
  assert.equal(buildCatalogPrompt(catalog), buildCatalogPrompt(catalog, { examples: true }));
});

test('an unknown example role fails loudly', () => {
  assert.throws(() => buildCatalogPrompt(catalog, { examples: ['ghost'] }), RangeError);
  assert.throws(() => buildCatalogPrompt(catalog, { examples: ['__proto__'] }), RangeError);
  assert.throws(() => buildCatalogPrompt(catalog, { examples: [1 as never] }), RangeError);
});
