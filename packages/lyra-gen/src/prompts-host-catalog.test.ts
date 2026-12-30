/** Prompts, role lists and schemas of a small catalog a host wrote itself, with the members the bundled catalogs leave out. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCatalogPrompt, buildRefinementPrompt, describeCatalogRole, exportCatalogRootSchema, exportCatalogSchemaForProfile, exportCatalogJsonSchema, listCatalogRoles } from './prompts.js';
import type { LyraGenCatalog, LyraGenComponent, LyraGenView } from './types.js';

const text = { type: 'string' } as const;
const box = (extra: Partial<LyraGenComponent> = {}): LyraGenComponent => ({ tag: 'div', properties: {}, ...extra });
const catalog: LyraGenCatalog = {
  id: 'host', version: '1',
  components: {
    chart: box({ properties: { type: { type: 'string', enum: ['pie', 'pie-chart'] }, size: { type: 'integer', description: 'In rows', default: 3 } }, description: `${'A'.repeat(90)} chart` }),
    'chart-list': box({ properties: {}, children: ['chart'], childLimits: { chart: { max: 2 } }, useWhen: 'Several charts next to each other' }),
    field: box({ properties: { value: text, label: text }, required: ['value'], bindings: { value: { event: 'input', property: 'value' } }, events: ['change'], useWhen: 'One value.' }),
    plain: box(),
  },
  actions: {
    save: { payload: { type: 'object', properties: { note: text } }, confirm: true, description: 'Stores the note' }, close: { payload: { type: 'object', properties: {} } },
  },
  queries: {
    sales: { params: { type: 'object', properties: { year: { type: 'integer' } } }, result: { type: 'array', items: { type: 'number' } }, description: 'Sales of a year' }, ping: { params: { type: 'object', properties: {} } },
  },
};
const view: LyraGenView = { version: '1', catalog: { id: 'host', version: '1' }, surfaceId: 's', revision: 1, root: { id: 'root', type: 'chart-list', children: [{ id: 'one', type: 'chart' }] } };

test('roles are ranked by a name start, part of an alias and their name, and one may have no summary', () => {
  const matched = (query: string) => listCatalogRoles(catalog, { query }).map(({ role, matchedBy }) => `${role}:${matchedBy?.join('+')}`);
  assert.deepEqual(matched('char'), ['chart:role+alias+summary', 'chart-list:role+summary']);
  assert.deepEqual(matched('chart'), ['chart:role+alias+summary', 'chart-list:role+summary']);
  assert.deepEqual(matched('pi'), ['chart:alias']);
  assert.deepEqual(matched('a e'), ['chart:role+alias+summary', 'chart-list:role+summary', 'field:role+summary', 'plain:role']);
  assert.equal(listCatalogRoles(catalog).find(entry => entry.role === 'plain')!.summary, '');
  assert.throws(() => describeCatalogRole(catalog, 7 as never), RangeError);
});

test('the signature lists actions, queries and annotated properties, in JSON the same queries keep their schemas', () => {
  const signature = buildCatalogPrompt(catalog, { profile: 'signature' });
  for (const line of ['action save({note?:str', ' confirm -- Stores the note', 'action close({})', 'query sales({year?:', ' -- Sales of a year', 'query ping({})', '=3 "In rows"']) assert.ok(signature.includes(line), line);
  const compact = buildCatalogPrompt(catalog);
  assert.match(compact, /"sales":\{[^}]*"params"|"queries":\{/u);
  assert.ok(compact.includes('"result":{"items":{"type":"number"}'));
});

test('the index names a role without a summary and shortens a sentence without a word boundary', () => {
  const prompt = buildCatalogPrompt(catalog, { fullRoles: ['field'], indexStyle: 'summaries' });
  assert.match(prompt, /^chart -- A{77}\.\.\.$/mu);
  assert.match(prompt, /^chart-list -- Several charts next to each other$/mu);
  assert.match(prompt, /^plain$/mu);
  for (const options of [{ profile: 'short' }, { format: 'xml' }, { indexStyle: 'tree' }]) assert.throws(() => buildCatalogPrompt(catalog, options as never), RangeError);
});

test('a refinement may add roles of the catalog and no others', () => {
  const prompt = buildRefinementPrompt(catalog, view, 'Add a field', { nodeId: 'one', roles: ['field'] });
  assert.match(prompt, /"field":/u);
  assert.doesNotMatch(prompt, /"plain":/u);
  assert.throws(() => buildRefinementPrompt(catalog, view, 'Add', { nodeId: 'one', roles: ['gone'] }), RangeError);
});

test('schemas bound the children of a role, let a required value come from state and offer its actions', () => {
  const defs = exportCatalogJsonSchema(catalog, { inline: true })['$defs'] as Record<string, unknown>;
  assert.match(JSON.stringify(defs['chart-list']), /"maxContains":2|"minContains":0/u);
  assert.match(JSON.stringify(defs['field']), /"required":\["bindings"\]/u);
  assert.match(JSON.stringify(defs['field']), /"const":"save"/u);
  const root = exportCatalogRootSchema(catalog, { inline: true, includeHostState: true });
  assert.equal(root['type'], 'object');
});

test('the closed profile says what it cannot carry, and the general profile carries everything', () => {
  const only = (component: LyraGenComponent, extra: Partial<LyraGenCatalog> = {}): LyraGenCatalog => ({ id: 'one', version: '1', components: { role: component }, ...extra });
  const paths = (value: LyraGenCatalog, profile = 'closed-json-v1') => exportCatalogSchemaForProfile(value, profile as never).diagnostics.map(diagnostic => diagnostic.path);
  const cases: [LyraGenCatalog, string[]][] = [
    [{ id: 'none', version: '1', components: {} }, ['/components']], [only(box({ children: true })), ['/components/role/children']], [only(box({ children: ['role'] })), ['/components/role/children']], [only(box({ children: [] })), []],
    [only(catalog.components['field']!, { actions: catalog.actions! }), ['/components/role/bindings', '/actions']], [only(box({ events: ['click'] })), []],
    [only(box({ properties: { list: { type: 'array', items: { anyOf: [text, { type: 'null' }] } } } })), ['/components/role/properties/list/items']],
  ];
  for (const [value, expected] of cases) assert.deepEqual(paths(value), expected);
  assert.deepEqual(paths(only(box()), 'other'), ['']);
  const general = exportCatalogSchemaForProfile(catalog, 'json-schema-2020-12');
  assert.deepEqual(general.ok && general.value, exportCatalogJsonSchema(catalog));
});

test('schemas of a small catalog keep numeric alternatives, open maps and nested types readable in every profile', () => {
  const rich: LyraGenCatalog = { id: 'rich', version: '1', components: { same: box({ useWhen: 'A chart' }), also: box({ useWhen: 'A chart' }), grid: box({ children: ['same'], properties: {
    type: { anyOf: [{ type: 'number', enum: [1, 2] }, { type: 'null' }] }, level: { type: 'number', enum: [3, 4] }, map: { type: 'object', properties: {}, additionalProperties: text, maxProperties: 4, propertyNames: { type: 'string', maxLength: 8 } } as never, bag: { type: 'object' } as never, on: { type: 'boolean' },
  } }), kind: box({ properties: { type: { type: 'number', enum: [7] } as never } }) } };
  const signature = buildCatalogPrompt(rich, { profile: 'signature' });
  for (const part of ['type:1|2 | null', 'level:3|4', 'map:{[key str', 'bag:{}', 'on:bool']) assert.ok(signature.includes(part), `${part}\n${signature}`);
  assert.deepEqual(listCatalogRoles(rich, { query: 'chart' }).map(entry => entry.role), ['also', 'same']);
  assert.deepEqual(listCatalogRoles(rich, { query: '7' }), [], 'a number is no alias');
  const { bag: _bag, ...typed } = rich.components['grid']!.properties;
  const root = exportCatalogRootSchema({ ...rich, components: { ...rich.components, grid: { ...rich.components['grid']!, properties: typed } } }, { inline: true, includeHostState: true, extraProperties: { reason: text }, extraRequired: ['reason'] });
  assert.deepEqual(root['required'], ['root', 'reason']);
  for (const bad of [{ extraRequired: ['x'] }, { extraProperties: { root: text } }, { extraProperties: { 'a b': text } }]) assert.throws(() => exportCatalogRootSchema(rich, bad as never), RangeError);
});

test('schemas a host registry describes outside the declared kinds are written as they are', () => {
  const functions = { describe: () => [
    { name: 'when', arguments: { type: 'date' }, result: { type: 'object', properties: {}, additionalProperties: text } },
    { name: 'open', arguments: { type: 'object', properties: {}, additionalProperties: true }, result: text },
  ] } as never;
  const prompt = buildCatalogPrompt(catalog, { functions });
  assert.ok(prompt.includes('when({"type":"date"}) => {[key str x'), prompt.slice(-400));
  assert.ok(prompt.includes('open({}) => str'));
});

test('a role a host declares without properties is described, not refused', () => {
  const bare = { id: 'bare', version: '1', components: { rule: { tag: 'hr' } } } as unknown as LyraGenCatalog;
  assert.match(buildCatalogPrompt(bare, { profile: 'signature' }), /^rule/mu);
  assert.ok(buildCatalogPrompt(bare).includes('"rule":{"tag":"hr"}') || buildCatalogPrompt(bare).includes('"rule":{}'));
});

test('export copies nested host annotations once and keeps them independent of later edits', () => {
  let visits = 0;
  const annotation = new Proxy({ label: 'before' }, {
    ownKeys(target) { visits++; return Reflect.ownKeys(target); },
  });
  const rows = { type: 'array', items: { type: 'object', properties: { name: { type: 'object', properties: { label: text }, default: annotation } } } } as const;
  const exported = exportCatalogRootSchema(catalog, { extraProperties: { rows } });
  annotation.label = 'after';
  assert.equal(visits, 1);
  assert.match(JSON.stringify(exported), /"default":\{"label":"before"\}/u);
});
