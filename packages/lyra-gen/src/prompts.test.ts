import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog, initialCatalog, subsetCatalog } from './catalog.js';
import { exportCatalogSchemaForProfile } from './prompts.js';

test('closed JSON profile exports a single simple leaf without references or composition', () => {
  const selected = subsetCatalog(initialCatalog, ['heading']);
  assert.ok(selected.ok);
  const result = exportCatalogSchemaForProfile(selected.value, 'closed-json-v1');
  assert.ok(result.ok);
  const encoded = JSON.stringify(result.value);
  assert.ok(!encoded.includes('"anyOf"'));
  assert.ok(!encoded.includes('"allOf"'));
  assert.ok(!encoded.includes('"$ref"'));
  assert.ok(encoded.includes('"text"'));
  assert.equal(exportCatalogSchemaForProfile(initialCatalog, 'closed-json-v1').ok, false);
});

test('closed JSON profile diagnoses unsupported schema unions and naming alternatives', () => {
  const button = subsetCatalog(initialCatalog, ['button']);
  assert.ok(button.ok);
  const named = exportCatalogSchemaForProfile(button.value, 'closed-json-v1');
  assert.ok(!named.ok);
  assert.ok(named.diagnostics.some(item => item.path.endsWith('/accessibleName')));
  const nullable = createCatalog({ id: 'nullable', version: '1', components: { text: { tag: 'p', properties: { data: { anyOf: [{ type: 'string' }, { type: 'null' }] } }, text: true } } });
  const result = exportCatalogSchemaForProfile(nullable, 'closed-json-v1');
  assert.ok(!result.ok);
  assert.ok(result.diagnostics.some(item => item.code === 'schema.profile.unsupported'));
});

test('simple object property schemas remain closed when additionalProperties is implicit', () => {
  const catalog = createCatalog({ id: 'object', version: '1', components: { text: { tag: 'p', properties: { data: { type: 'object', properties: { title: { type: 'string' } } } }, text: true } } });
  const result = exportCatalogSchemaForProfile(catalog, 'closed-json-v1');
  assert.ok(result.ok);
  const root = result.value['properties'] as Record<string, unknown>;
  const node = root['root'] as Record<string, unknown>;
  const nodeProperties = node['properties'] as Record<string, unknown>;
  const props = nodeProperties['props'] as Record<string, unknown>;
  const properties = props['properties'] as Record<string, unknown>;
  assert.equal((properties['data'] as Record<string, unknown>)['additionalProperties'], false);
});

import { answerBlocksCatalog, dashboardCatalog, liveDashboardCatalog } from './catalog.js';
import { buildCatalogPrompt, buildRefinementPrompt, describeCatalogRole, exportCatalogArtifact, exportCatalogJsonSchema, listCatalogRoles } from './prompts.js';
import type { JsonObject, JsonValue, LyraGenView } from './types.js';

const HOISTED = /^#\/\$defs\/(_\d+)$/;
function expandHoisted(schema: JsonObject): JsonObject {
  const defs = schema['$defs'] as Record<string, JsonValue>;
  const expand = (value: JsonValue): JsonValue => {
    if (Array.isArray(value)) return value.map(expand);
    if (!value || typeof value !== 'object') return value;
    const record = value as Record<string, JsonValue>;
    const match = typeof record['$ref'] === 'string' ? HOISTED.exec(record['$ref']) : null;
    if (match) return expand(defs[match[1]!]!);
    return Object.fromEntries(Object.entries(record).map(([key, child]) => [key, expand(child)]));
  };
  const kept = Object.fromEntries(Object.entries(defs).filter(([key]) => !/^_\d+$/.test(key)));
  return expand({ ...schema, $defs: kept }) as JsonObject;
}

test('the default prompt omits renderer-only metadata and implicit bounds but keeps every model-facing bound', () => {
  const prompt = buildCatalogPrompt(liveDashboardCatalog, { maxCharacters: 1e6 });
  for (const omitted of ['"documentation"', '"tag":"lr-', '"minimumBlockSize"', '"optionalChildren"', '"additionalProperties":false', '1000000000000']) assert.equal(prompt.includes(omitted), false, omitted);
  const artifact = JSON.stringify(exportCatalogArtifact(liveDashboardCatalog));
  for (const kept of ['"documentation"', '"tag":"lr-', '"additionalProperties":false', '1000000000000']) assert.ok(artifact.includes(kept), kept);
  assert.ok(prompt.length < artifact.length * 0.9);
  assert.match(prompt, /-1e12\.\.1e12/);
  assert.match(prompt, /only their listed properties/);
  // Bounds a model must respect stay: lengths, item counts, enums, required members, names and bindings.
  for (const kept of ['"maxItems":8', '"minLength":1', '"maxLength":256', '"enum":["radial","ring","linear"]', '"required":["label","value"]', '"accessibleName"', '"bindings"', '"useWhen"', '"examples"', '"maxProperties":12']) assert.ok(prompt.includes(kept), kept);
  const custom = createCatalog({ id: 'b', version: '1', components: { meter: { tag: 'x-meter', properties: { level: { type: 'number', minimum: 0, maximum: 1e12 }, ratio: { type: 'number', minimum: -1e12, maximum: 5 } } } } });
  const compact = buildCatalogPrompt(custom);
  assert.ok(compact.includes('"level":{"minimum":0,"type":"number"}'));
  assert.ok(compact.includes('"ratio":{"maximum":5,"type":"number"}'));
});

test('the JSON Schema hoists repeated sub-schemas into $defs and expands to the inline schema', () => {
  for (const catalog of [initialCatalog, liveDashboardCatalog, answerBlocksCatalog()]) {
    const inline = exportCatalogJsonSchema(catalog, { inline: true });
    const hoisted = exportCatalogJsonSchema(catalog);
    const encoded = JSON.stringify(hoisted);
    assert.ok(encoded.includes('"$ref":"#/$defs/_0"'));
    assert.doesNotMatch(JSON.stringify(inline), /"#\/\$defs\/_\d/);
    assert.ok(encoded.length < JSON.stringify(inline).length * 0.5, catalog.id);
    assert.deepEqual(expandHoisted(hoisted), inline, catalog.id);
    assert.equal(JSON.stringify(exportCatalogJsonSchema(catalog)), encoded);
  }
  // Non-schema positions (property maps, const, enum, required) are never replaced by references.
  const defs = exportCatalogJsonSchema(initialCatalog)['$defs'] as Record<string, { properties: Record<string, JsonValue> }>;
  for (const definition of Object.values(defs)) if (definition.properties) assert.equal(Object.hasOwn(definition.properties, '$ref'), false);
  const closed = exportCatalogSchemaForProfile(subsetCatalog(initialCatalog, ['heading']).ok ? (subsetCatalog(initialCatalog, ['heading']) as { value: typeof initialCatalog }).value : initialCatalog, 'closed-json-v1');
  assert.ok(closed.ok && !JSON.stringify(closed.value).includes('$ref'));
});

test('the signature profile writes one line per role with a legend and keeps every bound', () => {
  const prompt = buildCatalogPrompt(liveDashboardCatalog, { profile: 'signature', maxCharacters: 1e6 });
  assert.equal(buildCatalogPrompt(liveDashboardCatalog, { profile: 'signature', maxCharacters: 1e6 }), prompt);
  assert.match(prompt, /^Notation: /m);
  assert.match(prompt, /^catalog lyra-reviewed\+dashboard\/live@1$/m);
  const lines = prompt.split('\n');
  for (const role of Object.keys(liveDashboardCatalog.components)) assert.equal(lines.filter(line => line.startsWith(`${role}(`)).length, 1, role);
  const gauge = lines.find(line => line.startsWith('gauge('))!;
  assert.ok(gauge.includes('label!@:str(1..256)'), gauge);
  assert.ok(gauge.includes('value!:num,') || gauge.includes('value!:num)'), gauge);
  assert.match(gauge, /thresholds:\{at:num, variant:(E\d+|neutral\|brand\|success\|warning\|danger)\}\[\.\.8\]/);
  assert.match(gauge, / -- Show one measured value/);
  const filter = lines.find(line => line.startsWith('filter-bar('))!;
  assert.ok(filter.includes('value~:{[key str(..128) x..12]:str(..256)}'), filter);
  assert.ok(!prompt.includes('"examples"'));
  assert.ok(prompt.length < buildCatalogPrompt(liveDashboardCatalog, { maxCharacters: 1e6 }).length * 0.5);
  const withExamples = buildCatalogPrompt(liveDashboardCatalog, { profile: 'signature', examples: true, maxCharacters: 1e6 });
  assert.match(withExamples, /^Examples:$/m);
  assert.ok(withExamples.includes('"type":"gauge"'));
  assert.throws(() => buildCatalogPrompt(liveDashboardCatalog, { profile: 'signature', maxCharacters: 100 }), RangeError);
  const custom = createCatalog({ id: 'c', version: '1', components: { pick: { tag: 'x-pick', properties: { mode: { type: 'string', enum: ['1', 'a b', 'ok'] }, count: { type: 'integer', minimum: 2, maximum: 9 }, maybe: { anyOf: [{ type: 'string', maxLength: 4 }, { type: 'null' }] } }, text: true, accessibleName: { required: true, text: true } } } });
  const line = buildCatalogPrompt(custom, { profile: 'signature' }).split('\n').find(entry => entry.startsWith('pick('))!;
  assert.equal(line, 'pick(count:int(2..9), maybe:str(..4) | null, mode:"1"|"a b"|ok) text@');
});

test('the Markup format describes Lyra Markup output and renders examples as Markup', () => {
  const prompt = buildCatalogPrompt(liveDashboardCatalog, { format: 'markup', maxCharacters: 1e6 });
  assert.match(prompt, /^Return one restricted Lyra Markup root\./);
  assert.ok(!prompt.includes('"examples"'));
  assert.match(prompt, /^gauge: <gauge id="utilisation" /m);
  const signature = buildCatalogPrompt(liveDashboardCatalog, { format: 'markup', profile: 'signature', examples: true, maxCharacters: 1e6 });
  assert.match(signature, /^gauge: <gauge id="utilisation" /m);
});

test('refinement prompts request a scoped patch and send only the addressed panel and its roles', () => {
  const view: LyraGenView = { version: '1', catalog: { id: liveDashboardCatalog.id, version: liveDashboardCatalog.version }, surfaceId: 'ops', revision: 4, root: { id: 'root', type: 'stack', children: [
    { id: 'cpu', type: 'gauge', props: { label: 'CPU', value: 40 } },
    { id: 'panel', type: 'card', children: [{ id: 'title', type: 'heading', text: 'Memory' }, { id: 'mem', type: 'stat', props: { label: 'Memory', value: 3 } }] },
  ] } };
  const whole = buildRefinementPrompt(liveDashboardCatalog, view, 'Add a disk gauge.', { maxCharacters: 1e6 });
  assert.match(whole, /LyraGenPatch/);
  assert.ok(whole.includes('"surfaceId":"ops"') && whole.includes('"expectedRevision":4'));
  for (const op of ['"replace"', '"remove"', '"insert"']) assert.ok(whole.includes(op), op);
  assert.ok(whole.includes('"id":"cpu"'));
  assert.ok(whole.includes('"Add a disk gauge."'));
  const scoped = buildRefinementPrompt(liveDashboardCatalog, view, 'Show memory in GiB.', { nodeId: 'panel', maxCharacters: 1e6 });
  assert.ok(!scoped.includes('"id":"cpu"'));
  assert.ok(scoped.includes('"id":"mem"'));
  assert.ok(scoped.includes('"panel"'));
  assert.ok(scoped.includes('"stat"') && scoped.includes('"heading"'));
  assert.ok(!scoped.includes('"gauge"'));
  assert.ok(scoped.length < whole.length / 3);
  const signature = buildRefinementPrompt(liveDashboardCatalog, view, 'Tighten copy.', { nodeId: 'panel', profile: 'signature' });
  assert.match(signature, /^stat\(/m);
  assert.throws(() => buildRefinementPrompt(liveDashboardCatalog, view, 'x', { nodeId: 'missing' }), RangeError);
  assert.throws(() => buildRefinementPrompt(liveDashboardCatalog, view, '  '), RangeError);
});

test('role discovery identifies chart aliases and respects catalog selection', () => {
  const full = dashboardCatalog();
  const roles = listCatalogRoles(full);
  assert.deepEqual(roles.map(entry => entry.role), Object.keys(full.components).sort());
  assert.deepEqual(roles.filter(entry => entry.aliases.includes('pie')).map(entry => entry.role), ['series-chart']);
  assert.ok(roles.find(entry => entry.role === 'series-chart')?.summary.length);
  const selected = subsetCatalog(full, ['gauge']);
  assert.ok(selected.ok);
  assert.deepEqual(listCatalogRoles(selected.value).map(entry => entry.role), ['gauge']);
  assert.throws(() => describeCatalogRole(selected.value, 'series-chart'), RangeError);
  assert.throws(() => describeCatalogRole(full, 'toString'), RangeError);
});

test('one role reference preserves generation limits and examples without invoking renderer code', () => {
  const catalog = dashboardCatalog();
  const panel = describeCatalogRole(catalog, 'panel');
  assert.equal(panel['children'], true);
  assert.deepEqual(panel['required'], ['label']);
  assert.deepEqual(panel['examples'], catalog.components['panel']?.examples);
  assert.deepEqual(Object.keys(panel['properties'] as JsonObject), ['label', 'span', 'sublabel']);
  const encoded = JSON.stringify(panel);
  for (const name of ['lr-widget', 'expandable', 'collapsible', 'hostProperties', 'load', 'prepareProperties']) {
    assert.equal(encoded.includes(`"${name}"`), false, name);
  }
  assert.deepEqual(describeCatalogRole(catalog, 'panel', { maxCharacters: encoded.length }), panel);
  assert.throws(() => describeCatalogRole(catalog, 'panel', { maxCharacters: encoded.length - 1 }), RangeError);
  assert.throws(() => describeCatalogRole(catalog, 'panel', { maxCharacters: Number.NaN }), RangeError);

  const timelines = describeCatalogRole(catalog, 'timeline');
  assert.deepEqual(timelines['children'], ['timeline-item']);
  const series = describeCatalogRole(catalog, 'series-chart');
  const props = series['properties'] as JsonObject;
  assert.ok(((props['type'] as JsonObject)['enum'] as readonly JsonValue[]).includes('pie'));
  assert.equal((props['datasets'] as JsonObject)['maxItems'], 8);
  assert.equal(((props['datasets'] as JsonObject)['items'] as JsonObject)['additionalProperties'], false);
  assert.deepEqual(describeCatalogRole(catalog, 'filter-bar')['bindings'], ['value']);
});

test('the JSON Schema lets a computation argument array mix references and literal values', () => {
  const inline = exportCatalogJsonSchema(initialCatalog, { inline: true }) as { $defs: Record<string, { properties?: Record<string, JsonValue> }> };
  const computes = Object.values(inline.$defs).map(definition => definition.properties?.['computes']).find(member => member !== undefined) as { properties: Record<string, { properties: { arg: { anyOf: JsonValue[] } } }> };
  const arg = Object.values(computes.properties)[0]!.properties.arg;
  const list = arg.anyOf.find(option => (option as { type?: string }).type === 'array') as { maxItems: number; items: { anyOf: { required: string[] }[] } };
  assert.equal(list.maxItems, 32);
  assert.deepEqual(list.items.anyOf.map(option => option.required), [['source', 'pointer'], ['value']]);
});

test('prompts and the JSON Schema describe literal arguments and the computation result format', () => {
  const prompt = buildCatalogPrompt(initialCatalog, { maxCharacters: 1e6 });
  assert.match(prompt, /computes \{fn, arg, format\?\} calls a host function by name on references and \{value\} literals; format \(a number format with style\) displays a numeric result\./u);
  const inline = exportCatalogJsonSchema(initialCatalog, { inline: true }) as { $defs: Record<string, { properties?: Record<string, JsonValue> }> };
  const computes = Object.values(inline.$defs).map(definition => definition.properties?.['computes']).find(member => member !== undefined) as { properties: Record<string, { required: string[]; properties: { format: { required: string[]; properties: Record<string, unknown> } } }> };
  const entry = Object.values(computes.properties)[0]!;
  assert.deepEqual(entry.required, ['fn', 'arg']);
  assert.deepEqual(entry.properties.format.required, ['style']);
  assert.ok(Object.hasOwn(entry.properties.format.properties, 'currency'));
});

test('buildCatalogPrompt lists the registered computes functions compactly and only when asked', async () => {
  const { createDefaultFunctions, LyraGenFunctionRegistry } = await import('./functions.js');
  const plain = buildCatalogPrompt(initialCatalog, { maxCharacters: 1e6 });
  assert.ok(!plain.includes('Functions (computes fn):'));
  const registry = new LyraGenFunctionRegistry(new Map([['zeta', { description: 'Doubles a value', arguments: { type: 'number' as const, minimum: 0 }, result: { type: 'number' as const }, run: (value: unknown) => (value as number) * 2 }], ['alpha', { arguments: { type: 'array' as const, items: { type: 'string' as const }, maxItems: 3 }, result: { type: 'integer' as const }, run: () => 0 }]]));
  for (const profile of ['compact', 'signature'] as const) {
    const lines = buildCatalogPrompt(initialCatalog, { profile, functions: registry, maxCharacters: 1e6 }).split('\n');
    const at = lines.indexOf('Functions (computes fn):');
    assert.deepEqual(lines.slice(at), ['Functions (computes fn):', 'alpha(str[..3]) => int', 'zeta(num(0..)) => num -- Doubles a value']);
  }
  const defaults = buildCatalogPrompt(initialCatalog, { functions: createDefaultFunctions(), maxCharacters: 1e6 });
  assert.match(defaults, /\nround\(num\[1\.\.2\]\) => num -- \[value\] or \[value, digits 0\.\.12\], half up\n?/u);
  assert.equal(buildCatalogPrompt(initialCatalog, { functions: new LyraGenFunctionRegistry(new Map()), maxCharacters: 1e6 }), plain);
});

test('the JSON Schema accepts a11y.label as the accessible name and can restrict computes.fn to a registry', async () => {
  const { createDefaultFunctions } = await import('./functions.js');
  const catalog = createCatalog({ id: 'n', version: '1', components: { pick: { tag: 'x-pick', properties: { title: { type: 'string', maxLength: 20 }, n: { type: 'number' } }, accessibleName: { required: true, properties: ['title'] } } } });
  const schema = exportCatalogJsonSchema(catalog, { inline: true, functions: createDefaultFunctions() }) as unknown as { $defs: Record<string, { anyOf: { properties: Record<string, { required?: string[]; properties?: Record<string, unknown> }> }[]; properties: Record<string, { properties: Record<string, { properties: { fn: { enum: string[] } } }> }> }> };
  const pick = schema.$defs['pick']!;
  assert.equal(pick.anyOf.length, 2);
  assert.deepEqual(pick.anyOf[1]!.properties['a11y']!.required, ['label']);
  assert.deepEqual(pick.properties['computes']!.properties['n']!.properties.fn.enum, ['clamp', 'count', 'divide', 'formatNumber', 'multiply', 'percentOf', 'pluralCategory', 'round', 'sum']);
  const open = exportCatalogJsonSchema(catalog, { inline: true }) as unknown as typeof schema;
  assert.deepEqual(open.$defs['pick']!.properties['computes']!.properties['n']!.properties.fn, { type: 'string', maxLength: 64 });
});

test('the prompt warns against hiding a control that writes its own state only when a role is bindable', () => {
  const rule = 'Never let a visible condition hide the control that writes its state.';
  const bindable = Object.entries(initialCatalog.components).find(([, component]) => Object.keys(component.bindings ?? {}).length > 0)![0];
  const input = subsetCatalog(initialCatalog, [bindable]);
  assert.ok(input.ok);
  assert.ok(buildCatalogPrompt(input.value).includes(rule));
  const display = subsetCatalog(initialCatalog, ['heading']);
  assert.ok(display.ok);
  assert.ok(!buildCatalogPrompt(display.value).includes(rule));
});

test('the shared number format and the table column format are each spelled once in the dashboard prompt', () => {
  const prompt = buildCatalogPrompt(dashboardCatalog(), { maxCharacters: 1_000_000 });
  const artifact = JSON.parse(prompt.split('\n').find(line => line.startsWith('{"actions"'))!) as { components: Record<string, { properties: Record<string, unknown> }>; shared: Record<string, unknown> };
  assert.deepEqual(Object.keys(artifact.shared).sort(), ['columnFormat', 'numberFormat']);
  const columns = (role: string): { items: { properties: { format: unknown } } } => artifact.components[role]!.properties['columns'] as never;
  assert.deepEqual(columns('table').items.properties.format, { $ref: 'columnFormat' });
  assert.deepEqual(columns('data-grid').items.properties.format, { $ref: 'columnFormat' });
  for (const role of ['stat', 'series-chart', 'chart', 'gauge', 'bar-list']) assert.deepEqual(artifact.components[role]!.properties['format'], { $ref: 'numberFormat' }, role);
});
