import assert from 'node:assert/strict';
import test from 'node:test';
import * as fc from 'fast-check';
import { propertyRuns } from '../test/property-options.js';
import { SCHEMA_PATTERN_MAX_LENGTH, compileSchemaPattern } from './schema-pattern.js';
import { validateSchema } from './schema.js';
import type { LyraGenSchema } from './types.js';

const atom = fc.constantFrom('a', 'b', '[a-c]', '\\d', '.', '\\p{L}', '[^b]');
const variable = fc.constantFrom('*', '+', '?', '{0,2}', '{1,}', '*?', '+?');
const fixed = fc.constantFrom('', '{2}', '{3}');
const repeating = fc.constantFrom('*', '+', '{2}', '{1,3}', '{2,}');

test('compiling any source text never throws and yields only bounded u-flag expressions', async () => {
  await fc.assert(fc.property(fc.string({ maxLength: 300 }), source => {
    const compiled = compileSchemaPattern(source);
    if (!compiled) return;
    assert.ok(source.length <= SCHEMA_PATTERN_MAX_LENGTH);
    assert.equal(compiled.flags, 'u');
    assert.equal(compiled.source, new RegExp(source, 'u').source);
  }), propertyRuns());
});

test('validation of a screened pattern agrees with the regular expression search', async () => {
  const pattern = fc.array(fc.tuple(atom, fc.oneof(variable, fixed)), { minLength: 1, maxLength: 4 }).map(parts => parts.map(([a, q]) => a + q).join(''));
  await fc.assert(fc.property(pattern, fc.boolean(), fc.string({ maxLength: 12 }), (body, anchored, value) => {
    const source = anchored ? `^${body}$` : body;
    const schema = { type: 'string', maxLength: 64, pattern: source } as LyraGenSchema;
    assert.ok(compileSchemaPattern(source), source);
    assert.equal(validateSchema(value, schema).ok, new RegExp(source, 'u').test(value), `${source} ${JSON.stringify(value)}`);
  }), propertyRuns());
});

test('a repeated group holding a variable quantifier or an alternation is always refused', async () => {
  const nested = fc.oneof(
    fc.tuple(atom, variable, repeating).map(([a, inner, outer]) => `(${a}${inner})${outer}`),
    fc.tuple(atom, atom, repeating).map(([a, b, outer]) => `(?:${a}|${b})${outer}`),
    fc.tuple(atom, variable, repeating).map(([a, inner, outer]) => `x((?:${a}${inner})y)${outer}`),
  );
  await fc.assert(fc.property(nested, source => {
    assert.equal(compileSchemaPattern(source), undefined, source);
    assert.equal(validateSchema('x', { type: 'string', maxLength: 8, pattern: source } as LyraGenSchema).diagnostics[0]?.code, 'schema.invalid');
  }), propertyRuns());
});

test('a group repeated with only fixed-count content passes the screen', async () => {
  await fc.assert(fc.property(fc.array(fc.tuple(atom, fixed), { minLength: 1, maxLength: 3 }), repeating, (parts, outer) => {
    const source = `(?:${parts.map(([a, q]) => a + q).join('')})${outer}`;
    assert.ok(compileSchemaPattern(source), source);
  }), propertyRuns());
});
