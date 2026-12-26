/** What a host mistake in a catalog definition answers, and what a prompt or schema says of unusual but valid catalogs. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog } from './catalog.js';
import { createDefaultFunctions } from './functions.js';
import { buildCatalogPrompt, describeCatalogRole, exportCatalogArtifact, exportCatalogJsonSchema, exportCatalogRootSchema, listCatalogRoles } from './prompts.js';
import { validateSchema } from './schema.js';
import type { JsonObject, LyraGenCatalog, LyraGenComponent, LyraGenSchema } from './types.js';

const text: LyraGenSchema = { type: 'string' };
const role = (extra: object = {}): LyraGenComponent => ({ tag: 'div', properties: { title: text }, ...extra });
const define = (components: Record<string, LyraGenComponent>, extra: object = {}): LyraGenCatalog => createCatalog({ id: 'c', version: '1', components, ...extra });

test('a catalog that contradicts itself is refused by name before it can admit content', () => {
  const cases: readonly (readonly [() => unknown, RegExp])[] = [
    [() => define({ box: role() }, { id: ' ' }), /id and version are required/], [() => define({ box: role() }, { version: '' }), /id and version are required/],
    [() => define({}), /at least one reviewed role/], [() => define({ Box: role() }), /Invalid catalog role: Box/], [() => define({ box: role({ tag: 'script onload' }) }), /Invalid trusted tag/],
    [() => define({ box: role({ defaults: ['x'] }) }), /Invalid defaults for box/], [() => define({ box: role({ hostOwned: ['title'] }) }), /Host-owned property box\.title/],
    [() => define({ box: role({ defaults: { title: 'x' }, hostOwned: ['title', 'title'] }) }), /Invalid host-owned properties/],
    [() => define({ box: role({ children: true, childLimits: ['box'] }) }), /Invalid child bounds for box/], [() => define({ box: role({ children: ['box'], childLimits: { box: { min: 3, max: 1 } } }) }), /child/i],
    [() => define({ box: role({ accessibleName: { required: true, properties: ['label'] } }) }), /Missing accessible name source for box/],
    [() => define({ box: role({ children: ['item'] }) }), /Missing child role box\.item/],
  ];
  for (const [create, message] of cases) assert.throws(create, message);
  assert.equal(define({ box: role({ defaults: { title: 'x' } }) }).components['box']?.defaults?.['title'], 'x');
});

test('a schema without a prototype and a schema object of a class are frozen with their catalog', () => {
  const bare = Object.assign(Object.create(null) as object, { type: 'string', enum: ['a', 'b'] }) as unknown as LyraGenSchema;
  class HostSchema { readonly type = 'string'; readonly enum = ['a', 'b']; }
  const own = new HostSchema();
  define({ box: { tag: 'div', properties: { kind: bare, own } } });
  assert.deepEqual([bare, bare.enum, own, own.enum].map(value => Object.isFrozen(value)), [true, true, true, true]);
});

test('prompts and schemas list actions, queries and roles in one order whatever the order of definition', () => {
  const payload: LyraGenSchema = { type: 'object', properties: {}, additionalProperties: false };
  const long = { type: 'string', enum: ['first-option', 'second-option'] } as const, other = { type: 'string', enum: ['third-option', 'fourth-option'] } as const, early = { type: 'string', enum: ['early-option', 'eighth-option'] } as const;
  const make = (names: readonly string[]): LyraGenCatalog => define(Object.fromEntries(names.map(name => [name, role({ properties: { first: other, second: long, third: early }, events: ['click'], children: true, childLimits: { [names[0]!]: { max: 2 }, [names[1]!]: { min: 0 } } })])), {
    actions: Object.fromEntries(names.map(name => [name, { payload, confirm: name === 'b' }])), queries: Object.fromEntries(names.map(name => [name, { params: payload }])) });
  const roles = ['c', 'a', 'd', 'b'];
  const mixed = make(roles);
  const sorted = createCatalog({ ...mixed, components: Object.fromEntries([...roles].sort().map(name => [name, mixed.components[name]!])),
    actions: Object.fromEntries([...roles].sort().map(name => [name, mixed.actions![name]!])), queries: Object.fromEntries([...roles].sort().map(name => [name, mixed.queries![name]!])) });
  assert.equal(buildCatalogPrompt(mixed), buildCatalogPrompt(sorted));
  for (const inline of [true, false]) assert.deepEqual(exportCatalogJsonSchema(mixed, { inline }), exportCatalogJsonSchema(sorted, { inline }));
  assert.deepEqual(Object.keys(exportCatalogArtifact(mixed)['components'] as JsonObject), ['a', 'b', 'c', 'd']);
  assert.deepEqual(listCatalogRoles(define({ cbox: role(), abox: role(), bbox: role() }), { query: 'box' }).map(entry => entry.role), ['abox', 'bbox', 'cbox']);
  const counted = (exportCatalogJsonSchema(mixed, { inline: true })['$defs'] as Record<string, JsonObject>)['a'];
  assert.match(JSON.stringify(counted), /"maxContains":2,"minContains":0/);
});

test('a root schema names only the functions the host offers, and values that are no text give no alias', () => {
  const catalog = define({ box: { tag: 'div', properties: { title: text, type: { type: 'integer', enum: [1, 2] } as unknown as LyraGenSchema } } });
  assert.deepEqual(listCatalogRoles(catalog)[0]?.aliases, []);
  assert.doesNotThrow(() => describeCatalogRole(catalog, 'box'));
  const schema = JSON.stringify(exportCatalogRootSchema(catalog, { functions: createDefaultFunctions(), includeHostState: true, inline: true }));
  assert.match(schema, /"fn":\{"enum":\["/);
  assert.throws(() => exportCatalogArtifact(define({ box: role({ examples: [{ id: 'a', type: 'box', props: { title: Number.NaN as never } }] }) })), /non-JSON value/);
});

test('schema work stops at the value budget in arrays, required members and object members', () => {
  const limits = (maxNodes: number): { maxNodes: number } => ({ maxNodes });
  const rows = (item: LyraGenSchema): LyraGenSchema => ({ type: 'array', maxItems: 40, items: item });
  const twelve = <T>(value: T): T[] => Array.from({ length: 12 }, () => value);
  const named: LyraGenSchema = { type: 'object', properties: { a: text }, required: ['a'], additionalProperties: false };
  const nested = (depth: number): LyraGenSchema => depth ? { anyOf: [nested(depth - 1), nested(depth - 1)] } as unknown as LyraGenSchema : { type: 'integer' };
  const members = Object.fromEntries(Array.from({ length: 6 }, (_, index) => [`m${index}`, nested(2)]));
  const cases: readonly (readonly [unknown, LyraGenSchema])[] = [
    [twelve('x'), rows(nested(1))], [twelve({}), rows(named)], [twelve({ a: 1, b: 1 }), rows(named)],
    ['x', nested(6)], [['x', 'y', 'z'], { type: 'array', maxItems: 5, items: nested(4) }],
    [Object.fromEntries(Object.keys(members).map(key => [key, 'x'])), { type: 'object', properties: members, additionalProperties: false }],
    [{}, { type: 'object', properties: members, required: Object.keys(members), additionalProperties: false }],
  ];
  for (const [value, schema] of cases) {
    const seen = new Set<string>();
    for (let budget = 4; budget < 200; budget += 3) {
      const result = validateSchema(value as never, schema, limits(budget));
      assert.equal(result.ok, false);
      for (const item of result.diagnostics) seen.add(item.code);
    }
    assert.ok([...seen].some(code => code.startsWith('limit.')), JSON.stringify([...seen]));
  }
});
