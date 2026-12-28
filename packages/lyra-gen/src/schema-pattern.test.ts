import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createCatalog } from './catalog.js';
import { schemaHint } from './diagnostic-hints.js';
import { buildCatalogPrompt, exportCatalogJsonSchema, exportCatalogSchemaForProfile } from './prompts.js';
import { createAnthropicTool } from './provider-tools.js';
import { SCHEMA_PATTERN_MAX_LENGTH, compileSchemaPattern } from './schema-pattern.js';
import { validateSchema } from './schema.js';
import type { JsonObject, LyraGenComponent, LyraGenSchema } from './types.js';

const code: LyraGenSchema = { type: 'string', minLength: 3, maxLength: 3, pattern: '^[A-Z]{3}$' };
const codes = (result: { readonly diagnostics: readonly { readonly code: string }[] }): string[] => result.diagnostics.map(item => item.code);

test('a string pattern is an unanchored Unicode search; a mismatch reports schema.pattern at the value', () => {
  assert.equal(validateSchema('LUX', code).ok, true);
  const result = validateSchema({ countries: ['FRA', 'lux'] }, { type: 'object', properties: { countries: { type: 'array', maxItems: 6, items: code } } });
  assert.equal(result.ok, false);
  assert.deepEqual(result.diagnostics.map(item => [item.code, item.path]), [['schema.pattern', '/countries/1']]);
  assert.equal(validateSchema('a b', { type: 'string', maxLength: 8, pattern: '\\S' }).ok, true);
  assert.equal(validateSchema('😀', { type: 'string', maxLength: 8, pattern: '^.$' }).ok, true, 'the u flag treats a surrogate pair as one character');
  assert.equal(validateSchema('é', { type: 'string', maxLength: 8, pattern: '^\\p{L}$' }).ok, true);
});

test('length is checked before the pattern, and each failing value reports one diagnostic', () => {
  assert.deepEqual(codes(validateSchema('LUXE', code)), ['schema.length']);
  assert.deepEqual(codes(validateSchema(7, code)), ['schema.type']);
});

test('invalid, oversized, non-string and backtracking-prone patterns make the schema invalid', () => {
  const rejected = ['(', '[a-', '\\', 'a{', '\\k<x>(?<x>a)', '(a)\\1', '(a+)+', '(a*)*b', '(?:a|ab)+', '(?:x?y)*', '((a+))+', '(?<n>\\d+)+', '(a+){2}', 'x'.repeat(SCHEMA_PATTERN_MAX_LENGTH + 1)];
  for (const pattern of rejected) {
    assert.equal(compileSchemaPattern(pattern), undefined, pattern);
    assert.deepEqual(codes(validateSchema('a', { type: 'string', maxLength: 8, pattern } as LyraGenSchema)), ['schema.invalid'], pattern);
  }
  for (const pattern of [7, null, ['a']]) assert.deepEqual(codes(validateSchema('a', { type: 'string', pattern } as unknown as LyraGenSchema)), ['schema.invalid']);
  assert.deepEqual(codes(validateSchema(1, { type: 'integer', pattern: '1' } as unknown as LyraGenSchema)), ['schema.invalid'], 'pattern belongs to strings only');
});

test('bounded, fixed-count and escaped patterns pass the backtracking screen', () => {
  const accepted = ['^[a-z0-9-]{2,40}$', '^[A-Za-z]{3}$', '^[A-Za-z][A-Za-z.-]{0,9}$', '^\\d{4}-\\d{2}-\\d{2}$', '^(?:,[A-Z]{3})*$', '(?:ab){2,5}', '[(+)*]+', '\\(a+\\)+', '^\\p{Lu}+$', '(?=a)a+', 'x'.repeat(SCHEMA_PATTERN_MAX_LENGTH), '(?<year>\\d{4})', 'a+?b*?'];
  for (const pattern of accepted) assert.ok(compileSchemaPattern(pattern) instanceof RegExp, pattern);
  assert.equal(compileSchemaPattern('^a$')?.flags, 'u');
});

test('chains of optional, repeated and ambiguous parts stay fast on text that almost matches', () => {
  const value = 'a'.repeat(400);
  for (const pattern of ['(?:a|aa)?'.repeat(20) + '!', 'a+'.repeat(6) + '!', '(a|aa)'.repeat(22) + '!', 'a?'.repeat(28) + 'a{28}!']) {
    const start = performance.now();
    const compiled = compileSchemaPattern(pattern);
    assert.ok(compiled, pattern);
    assert.equal(compiled.test(value), false, pattern);
    assert.equal(compiled.test(`${'a'.repeat(60)}!`), true, pattern);
    assert.deepEqual(codes(validateSchema(value, { type: 'string', maxLength: 400, pattern })), ['schema.pattern'], pattern);
    assert.ok(performance.now() - start < 1_500, pattern);
  }
});

test('lookarounds and large counts never reach the backtracking engine', () => {
  const value = 'a'.repeat(400);
  for (const pattern of [`(?=)${'a{0,8}'.repeat(9)}!`, `(?=)${'(?:a|aa)?'.repeat(20)}!`, 'a+(?=a+(?=a+(?=a+(?=a+!))))', '(?=a)(a?){1}a*a*a*b', `a{60}${'(?:a|aa)?'.repeat(18)}!`]) {
    const compiled = compileSchemaPattern(pattern);
    assert.ok(compiled, pattern);
    const start = process.cpuUsage();
    assert.equal(compiled.test(value), false, pattern);
    const { user, system } = process.cpuUsage(start);
    assert.ok(user + system < 1_500_000, pattern);
  }
  assert.equal(compileSchemaPattern('(?:ab){3000}'), undefined, 'a counted group too large for the matcher is refused');
});

test('the pattern matcher is the one of the component library', async () => {
  const [own, shared] = await Promise.all(['src/safe-pattern.ts', '../lyra-ui/src/internal/safe-pattern.ts'].map(file => readFile(file, 'utf8')));
  assert.equal(own, shared);
});

test('a frozen schema compiles its pattern once across validations', () => {
  const OriginalRegExp = globalThis.RegExp;
  let compiled = 0;
  const counting = new Proxy(OriginalRegExp, { construct(target, args: [string, string]) { compiled++; return new target(...args); } });
  const schema = Object.freeze({ type: 'string', maxLength: 8, pattern: '^z+$' }) as LyraGenSchema;
  globalThis.RegExp = counting;
  try {
    for (const value of ['z', 'zz', 'y', 'zzz']) validateSchema(value, schema);
  } finally {
    globalThis.RegExp = OriginalRegExp;
  }
  assert.equal(compiled, 1);
});

test('a catalog whose schema carries an unusable pattern is refused at creation', () => {
  const role = (pattern: string): LyraGenComponent => ({ tag: 'span', properties: { code: { type: 'string', maxLength: 8, pattern } } } as LyraGenComponent);
  assert.doesNotThrow(() => createCatalog({ id: 'p', version: '1', components: { tag: role('^[a-z]+$') } }));
  assert.throws(() => createCatalog({ id: 'p', version: '1', components: { tag: role('(a+)+') } }), /Invalid pattern tag\.code/u);
  assert.throws(() => createCatalog({ id: 'p', version: '1', components: { tag: role('ok') }, actions: { go: { payload: { type: 'object', properties: { q: { type: 'string', maxLength: 4, pattern: '[' } } } } } }), /Invalid pattern action go/u);
});

test('JSON Schema exports and provider tools pass the pattern through', () => {
  const catalog = createCatalog({ id: 'p', version: '1', components: { tag: { tag: 'span', properties: { code }, required: ['code'] } } });
  const exported = JSON.stringify(exportCatalogJsonSchema(catalog));
  assert.ok(exported.includes('"pattern":"^[A-Z]{3}$"'), exported);
  assert.ok(JSON.stringify(createAnthropicTool(catalog).input_schema).includes('"pattern":"^[A-Z]{3}$"'));
  const closed = exportCatalogSchemaForProfile(catalog, 'closed-json-v1');
  assert.ok(closed.ok && JSON.stringify(closed.value).includes('"pattern":"^[A-Z]{3}$"'));
  const signature = buildCatalogPrompt(catalog, { profile: 'signature' });
  assert.ok(signature.includes('code!:str(3..3)/^[A-Z]{3}$/') && signature.includes('str/re/ must contain a match'), signature);
  assert.doesNotMatch(buildCatalogPrompt(createCatalog({ id: 'q', version: '1', components: { tag: { tag: 'span', properties: { code: { type: 'string', maxLength: 3 } } } } }), { profile: 'signature' }), /str\/re\//u);
  assert.ok(buildCatalogPrompt(catalog).includes('"pattern":"^[A-Z]{3}$"'));
});

test('the accessible-name non-blank pattern of the closed profile keeps a declared pattern', () => {
  const catalog = createCatalog({ id: 'p', version: '1', components: { tag: { tag: 'span', properties: { label: { type: 'string', maxLength: 8, pattern: '^[a-z]+$' } }, accessibleName: { required: true, properties: ['label'] } } } });
  const closed = exportCatalogSchemaForProfile(catalog, 'closed-json-v1');
  assert.ok(closed.ok);
  const root = ((closed.ok ? closed.value : {}) as JsonObject)['properties'] as JsonObject;
  const props = ((((root['root'] as JsonObject)['properties'] as JsonObject)['props'] as JsonObject)['properties'] as JsonObject)['label'] as JsonObject;
  assert.equal(props['pattern'], '^[a-z]+$');
});

test('a schema.pattern diagnostic carries a hint naming the pattern', () => {
  const hint = schemaHint('schema.pattern', code, '');
  assert.equal(hint, 'Expected a string of exactly 3 characters matching the pattern ^[A-Z]{3}$.');
});

test('a count written with many leading zeros still counts', () => {
  const count = `{${'0'.repeat(64)}2}`;
  const schema: LyraGenSchema = { type: 'string', pattern: `^a${count}$` };
  assert.deepEqual(['aa', 'a', `a${count}`].map(value => validateSchema(value, schema).ok), [true, false, false]);
});

test('catalog creation checks patterns below properties that are named like annotations', () => {
  const make = (name: string) => () => createCatalog({ id: 'p', version: '1', components: { text: { tag: 'p', properties: {} } }, actions: { go: { payload: { type: 'object', properties: { [name]: { type: 'string', pattern: '[' } } } } } });
  for (const name of ['default', 'enum', 'properties', 'value']) assert.throws(make(name), /Invalid pattern action go/u, name);
  assert.doesNotThrow(() => createCatalog({ id: 'p', version: '1', components: { text: { tag: 'p', properties: {} } }, actions: { go: { payload: { type: 'object', properties: { value: { type: 'object', properties: {}, default: { type: 'string', pattern: '[' } } } } } } } as never));
});
