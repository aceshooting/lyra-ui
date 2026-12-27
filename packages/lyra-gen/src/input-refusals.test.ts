/** What the call, tool-input, prompt and state helpers answer to values a model or a hostile page can send: a code or a safe default, never a throw. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog, dashboardCatalog, initialCatalog, subsetCatalog } from './catalog.js';
import { isReviewedUrl } from './content-policy.js';
import { buildDashboardAgentPrompt } from './dashboard-prompt.js';
import { lookupCatalogDocs, validateDashboardInput } from './dashboard-input.js';
import { captureDetail, displayDetail, inspectableDocument, flattenTree, formatJson, redactJson } from './devtools-model.js';
import { schemaHint } from './diagnostic-hints.js';
import { summarizeFailureCategories } from './diagnostics.js';
import { createExampleAblation, selectExamples } from './examples.js';
import { createDefaultFunctions, LyraGenFunctionRegistry } from './functions.js';
import { copyDashboardJson } from './dashboard-json.js';
import { createOpenAiTool, parseToolInput } from './provider-tools.js';
import { completeJsonView } from './recovery.js';
import { formatRepairMessage } from './repair-message.js';
import { createSurfaceState, setSurfaceState, validateView } from './runtime.js';
import { snapshotJson, validateSchema } from './schema.js';
import { setSurfaceStateWithLimits } from './surface-state.js';
import { createGenTelemetry, observeGenView, type LyraGenMetric, type LyraGenSpan } from './telemetry.js';
import type { JsonValue, LyraGenCatalog, LyraGenDiagnostic, LyraGenSchema, LyraGenView } from './types.js';

const codes = (result: { readonly diagnostics: readonly LyraGenDiagnostic[] }): string[] => result.diagnostics.map(item => item.code);
/** A value whose every inspection throws, as a revoked proxy from another realm does. */
const revoked = (target: object = {}): never => { const { proxy, revoke } = Proxy.revocable(target, {}); revoke(); return proxy as never; };
/** Readable as an object, but listing its keys throws. */
const closed = (target: object): object => new Proxy(target, { ownKeys() { throw new Error('closed'); } });
const getter = (key: string, rest: object = {}): object => Object.defineProperty({ ...rest }, key, { enumerable: true, get() { throw new Error('read'); } });
const text = { type: 'string' } as const;

test('a function call is refused by its shape and locale, and formatters stay right beyond the locale cache', () => {
  const functions = createDefaultFunctions();
  const call = (input: unknown) => functions.call(input as never);
  for (const input of [null, 'plural', ['number'], { name: 'formatNumber', arguments: {}, locale: 'en', extra: 1 }, { arguments: {}, locale: 'en' }]) assert.deepEqual(codes(call(input)), ['function.call'], JSON.stringify(input));
  for (const locale of [undefined, 7, '', 'e'.repeat(129)]) assert.deepEqual(codes(call({ name: 'formatNumber', arguments: 1, ...(locale === undefined ? {} : { locale }) })), ['function.locale'], String(locale));
  for (let index = 0; index < 70; index++) {
    const locale = `de-x-l${index}`;
    assert.deepEqual(functions.call({ name: 'formatNumber', arguments: 1234.5, locale }), { ok: true, value: '1.234,5', diagnostics: [] });
  }
  const noop = { arguments: { type: 'object', properties: {} }, result: text, run: () => '' } as never;
  assert.throws(() => new LyraGenFunctionRegistry(new Map([['1st', noop]])), TypeError);
  assert.throws(() => new LyraGenFunctionRegistry(new Map(Array.from({ length: 129 }, (_, index) => [`f${index}`, noop]))), TypeError);
});

test('a repair message keeps its budget, orders the root first and survives unreadable diagnostics and views', () => {
  const item = (path: string | undefined, message = 'Wrong.', code = 'schema.type'): LyraGenDiagnostic => ({ code, message, severity: 'error', ...(path === undefined ? {} : { path }) } as LyraGenDiagnostic);
  assert.equal(formatRepairMessage(revoked([])), '');
  assert.equal(formatRepairMessage('none' as never), '');
  const message = formatRepairMessage([item('/root/children/1/props/x'), item('/root/props/y'), item(undefined, 'No path.'), item('/root/children/0/children/2/props/z'), item('/root/props/a')], { view: { root: { id: 'top', children: [{ id: 'first', children: 'none' }, { id: 'second' }] } } as never });
  const order = ['View:', 'No path.', 'Node "top" (/root):', 'at /props/a', 'at /props/y', 'Node at /root/children/0/children/2:', 'Node "second" (/root/children/1):'].map(part => message.indexOf(part));
  assert.ok(order.every((at, index) => at >= 0 && (index === 0 || at > order[index - 1]!)), message);
  assert.match(formatRepairMessage([item('/root/children/0/props/x')], { view: { root: { children: revoked([]) } } as never }), /Node at \/root\/children\/0:/u);
  for (const maxCharacters of [1, 200, 260, 400]) {
    const short = formatRepairMessage(Array.from({ length: 60 }, (_, index) => item(`/root/children/${index}/props/x`, 'm'.repeat(300))), { maxCharacters });
    assert.ok(short.length > 0 && short.length <= Math.max(200, maxCharacters), `${maxCharacters}: ${short.length}`);
  }
});

test('a dashboard argument that cannot be read, sized or drawn is refused with the member to correct', () => {
  const catalog = dashboardCatalog(initialCatalog);
  const board = { id: 'board', type: 'board', children: [{ id: 'p', type: 'panel', props: { label: 'P' }, children: [{ id: 't', type: 'text', text: 'x' }] }] };
  const first = (input: unknown, options: object = {}): string[] => { const result = validateDashboardInput(catalog, input, { surfaceId: 's', revision: 0, ...options }); return result.ok ? ['ok', ''] : [result.diagnostics[0]!.code, result.diagnostics[0]!.path]; };
  const rows: [unknown, string, string, object?][] = [
    [revoked(), 'tool-input.invalid', '/board'], [[1], 'dashboard-input.object', ''], [getter('title', { board }), 'dashboard-input.title', '/title'], [getter('board', { title: 'T' }), 'tool-input.invalid', '/board'],
    [{ title: 'T', board }, 'dashboard-input.too-large', '/board', { maxLength: 0 }],
    [{ title: 'T', board: { ...board, type: 'panel' } }, 'dashboard-input.board-type', '/board/type'], [{ title: 'T', board: { ...board, children: [] } }, 'dashboard-input.children', '/board/children'],
    [{ title: 'T', board: JSON.stringify({ ...board, children: [] }) }, 'dashboard-input.children', '/board/children'], [{ title: 'T', board: { ...board, children: revoked([]) } }, 'json.unreadable', ''],
  ];
  for (const [input, code, path, options] of rows) {
    const found = first(input, options);
    assert.equal(found[0], code, `${code} ${path}: ${found.join(' ')}`);
    if (path) assert.ok(found[1]!.startsWith(path), found[1]);
  }
  assert.deepEqual(lookupCatalogDocs(catalog, { element: 'bar' }).ok, false);
  assert.match(lookupCatalogDocs(catalog, { element: 'bar' }).content, /^Choose a role: .*chart/u);
});

test('a tool argument sent as a string is bounded and never read through an accessor', () => {
  const read = (input: unknown, options: object = {}) => { const result = parseToolInput(input, options); return [result.diagnostics[0]?.code, result.diagnostics[0]?.hint]; };
  assert.deepEqual(read(revoked()), ['tool-input.invalid', 'Send a valid JSON object.']);
  const member = { member: 'board' };
  for (const input of [revoked(), getter('board'), getter('title', { board: '{}' }), closed({ board: '{}' })]) assert.deepEqual(read(input, member), ['tool-input.invalid', 'Send a valid JSON object for board.']);
  assert.equal(read('{"a":1,"a":2}')[0], 'tool-input.invalid');
  assert.equal(read(`{"a":${'['.repeat(80)}${']'.repeat(80)}}`)[0], 'tool-input.too-large');
  const long = JSON.stringify({ rows: Array.from({ length: 900 }, () => 'x'.repeat(400)) });
  assert.equal(read(long)[0], 'tool-input.too-large');
  assert.equal(read(long, { maxLength: 400_000 })[0], 'tool-input.stringified');
  for (const [stray, message] of [['}', '1 stray trailing bracket;'], ['}]', '2 stray trailing brackets;']] as const) assert.ok(parseToolInput(`{"a":1}${stray}`).diagnostics[0]!.message.includes(message));
  const tool = createOpenAiTool(initialCatalog, { output: 'root', extraProperties: { title: text }, extraRequired: ['title'] } as never);
  assert.deepEqual([(tool.function.parameters as { required: string[] }).required, Object.keys((tool.function.parameters as { properties: object }).properties)], [['root', 'title'], ['root', 'title']]);
});

test('examples need a known task and fit their byte budget or are left out', () => {
  assert.deepEqual(codes(selectExamples(initialCatalog, 'poetry' as never)), ['examples.task']);
  const full = selectExamples(initialCatalog, 'data');
  assert.ok(full.ok);
  const tight = selectExamples(initialCatalog, 'data', { maxBytes: full.value.bytes - 1 });
  assert.ok(tight.ok && tight.value.artifact.examples.length < full.value.artifact.examples.length && tight.value.bytes < full.value.bytes);
  assert.equal(createExampleAblation(initialCatalog, 'data' as never).ok, false);
  assert.equal(createExampleAblation(initialCatalog, revoked([])).ok, false);
  assert.equal(createExampleAblation(initialCatalog, ['data'], { maxBytes: 1 }).ok, false);
  assert.equal(createExampleAblation({ ...initialCatalog, version: '9' }, ['data']).ok, false);
});

test('an unreadable event or value is measured as empty and its span still ends', () => {
  const spans: LyraGenSpan[] = [], metrics: LyraGenMetric[] = [];
  const telemetry = createGenTelemetry({ onSpan: span => spans.push(span), onMetric: metric => metrics.push(metric) });
  telemetry.startSpan('plain').end();
  assert.deepEqual([spans[0]!.name, spans[0]!.attributes], ['plain', {}]);
  assert.ok(Math.abs(telemetry.now() - Date.now()) < 60_000);
  const view = new EventTarget();
  const seen = observeGenView(view, telemetry);
  const loop: Record<string, unknown> = {}; loop['self'] = loop;
  const send = (type: string, detail?: unknown): void => { view.dispatchEvent(Object.assign(new Event(type), { detail })); };
  send('lr-gen-ready', 'text'); send('lr-gen-error', { diagnostics: 'none' });
  for (const payload of [loop, undefined, { a: 1 }]) send('lr-gen-action', { name: 'save', payload });
  seen.dispose();
  assert.deepEqual(spans.slice(1).map(({ name, attributes }) => [name, attributes['added'] ?? attributes['errorCount']]), [['lyra.gen.revision', 0], ['lyra.gen.error', 0]]);
  assert.deepEqual(metrics.map(metric => metric.attributes['payloadBytes']), [0, 0, 7]);
});

test('an edit needs the current revision, an owned path, a JSON value and room for it', () => {
  const catalog: LyraGenCatalog = { id: 'state', version: '1', components: { row: { tag: 'div', properties: {}, children: true }, input: { tag: 'input', properties: { value: text }, bindings: { value: { event: 'input', property: 'value' } } } } };
  const input = (id: string, value: string) => ({ id, type: 'input', bindings: { value } });
  const checked = validateView({ version: '1', catalog: { id: 'state', version: '1' }, surfaceId: 's', revision: 3, root: { id: 'root', type: 'row', children: [input('a', '/list/0'), input('b', '/list/x'), input('c', '/form/name')] } }, catalog);
  assert.ok(checked.ok, JSON.stringify(checked.diagnostics));
  const view: LyraGenView = checked.value;
  const created = createSurfaceState(view, { list: ['old'], form: { name: 'Ada' } });
  // A host may keep its state as JSON, where a bound list is an array.
  const state = { ...created, values: { list: ['old'], form: { name: 'Ada' } } };
  const next = setSurfaceState(state, '/list/0', 'new', 3);
  assert.ok(next.ok);
  assert.deepEqual([next.value.values, state.values], [{ list: ['new'], form: { name: 'Ada' } }, { list: ['old'], form: { name: 'Ada' } }]);
  const rows: [string, unknown, number, string, object?][] = [
    ['/form/name', 'x', 2, 'revision.conflict'], ['/form/other', 'x', 3, 'state.unauthorized'], ['/list/x', 'x', 3, 'state.pointer'], ['/form/name', 'x'.repeat(50), 3, 'limit.bytes', { maxBytes: 60 }],
  ];
  for (const [pointer, value, revision, code, limits] of rows) assert.deepEqual(codes(setSurfaceStateWithLimits(state, pointer, value as JsonValue, revision, limits)), [code], pointer);
  assert.equal(setSurfaceState(state, '/form/name', (() => 1) as never, 3).ok, false);
});

test('devtools show what they can read of a document or detail and mask what a sensitive control holds', () => {
  assert.equal(inspectableDocument(undefined), undefined);
  assert.equal(inspectableDocument(() => 1), undefined);
  assert.equal(inspectableDocument([1]), undefined);
  assert.deepEqual(inspectableDocument({ surfaceId: 7, revision: 'x', root: 'none' }), {});
  assert.deepEqual(flattenTree('none' as never, new Set()), []);
  assert.deepEqual(redactJson({ cards: [{ pin: '12' }, { pin: '34' }], pin: '56' }, new Set(['/cards/1/pin', 'no-pointer']), '•'), { cards: [{ pin: '12' }, { pin: '•' }], pin: '56' });
  assert.equal(formatJson(undefined), 'undefined');
  assert.equal(formatJson('x'.repeat(30), 10), `"${'x'.repeat(9)}…`);
  assert.equal(formatJson(1n, 10, 'unreadable'), 'unreadable');
  const state = { card: { pin: '1234', code: 77 }, empty: '' };
  assert.equal(displayDetail(captureDetail(() => 1, state, new Set(['/card'])), '•', 'unreadable'), 'unreadable');
  assert.deepEqual(JSON.parse(displayDetail(captureDetail({ copy: ['1234', 77, 78, true, null], values: { card: { pin: '1234' } } }, state, new Set(['/card'])), '•', '')), { copy: ['•', '•', 78, true, null], values: { card: '•' } });
  assert.deepEqual(JSON.parse(displayDetail(captureDetail({ copy: '1234' }, state, new Set(['/empty', '/gone'])), '•', '')), { copy: '1234' });
});

test('schema hints describe every bound and stay short for long names and lists', () => {
  const object = (properties: Record<string, LyraGenSchema>, extra: object = {}): LyraGenSchema => ({ type: 'object', properties, ...extra } as LyraGenSchema);
  const map = object({}, { additionalProperties: text, maxProperties: 3, propertyNames: { type: 'string', maxLength: 8 } });
  const rows: [string, LyraGenSchema, string, string | undefined][] = [
    ['schema.length', { type: 'array', items: text, minItems: 2 }, '', 'Expected an array of at least 2 items, each a string.'],
    ['schema.length', { type: 'string', minLength: 3, maxLength: 3 }, '', 'Expected a string of exactly 3 characters.'],
    ['schema.type', { type: 'array', items: { type: 'array', items: { type: 'array', items: text } } }, '', 'Expected an array, each an array, each an array.'],
    ['schema.range', { type: 'number', maximum: 5 }, '', 'Expected a number of at most 5.'],
    ['schema.type', object({}), '', 'Expected an empty object.'], ['schema.type', object({ a: text, b: text }), '', 'Expected an object with properties a, b.'], ['schema.type', map, '', 'Expected an object of at most 3 entries.'],
    ['schema.enum', { type: 'number', enum: [1, 2] }, '', 'Allowed values: 1, 2.'], ['schema.type', { type: 'string', enum: ['y'.repeat(300)] }, '', undefined],
    ['schema.required', object({}), '/gone', 'Add the required property "gone".'], ['schema.required', object({}), `/${'n'.repeat(400)}`, undefined],
    ['schema.required', { anyOf: [text] }, '/a', undefined], ['schema.required', text, '/a', undefined], ['schema.required', object({ a: { anyOf: [text] } }), '/a/b/c', undefined], ['schema.type', object({ a: text }), '/b', undefined], ['schema.type', object({ a: text }), '/a/b', undefined], ['schema.type', { type: 'array', items: text }, '/x', undefined],
    ['schema.property-name', map, '/long-name-here', 'Expected property names of at most 8 characters.'], ['schema.property-name', object({}), '/x', undefined], ['schema.property-name', object({}, { additionalProperties: text, maxProperties: 3, propertyNames: { type: 'string' } }), '/x', undefined],
    ['schema.unknown', text, '', undefined],
  ];
  for (const [code, schema, pointer, expected] of rows) {
    const hint = schemaHint(code, schema, pointer);
    if (expected === undefined && (JSON.stringify(schema).length > 300 || pointer.length > 300)) assert.ok(hint!.length < 260 && hint!.includes('...'), hint);
    else assert.equal(hint, expected, `${code} ${JSON.stringify(schema)}`);
  }
  assert.match(schemaHint('schema.type', { type: 'string', enum: Array.from({ length: 60 }, (_, index) => `v${index}`) }, '')!, /^Expected one of: "v0".*, \.\.\.\.$/u);
});

test('failure categories never throw and never expose what they could not read', () => {
  const holes = Object.defineProperty([{ code: 'schema.type' }, 7, { get code() { return 'x'; } }], '3', { enumerable: true, get() { return { code: 'a11y.name' }; } });
  assert.deepEqual(summarizeFailureCategories(holes as never), ['validation', 'internal']);
  for (const input of ['none', revoked([])]) assert.deepEqual(summarizeFailureCategories(input as never), ['internal']);
  assert.deepEqual(summarizeFailureCategories([{ code: 'invalid-reads' }, { code: 'whatever' }] as never), ['validation', 'internal']);
});

test('reviewed addresses are short canonical text and catalog policies are plain bounded data', () => {
  assert.deepEqual([7, `https://a.example/${'x'.repeat(5000)}`, 'http://a.example/x', 'https://me@a.example/x', 'https://[bad', 'https://a.example/%2e%2e/x', '/a/../b', 'https://a.example/x'].map(isReviewedUrl), [false, false, false, false, false, false, false, true]);
  const image = (sink: unknown): LyraGenCatalog => ({ id: 'media', version: '1', components: { image: { tag: 'img', properties: { src: text }, urlSinks: { src: sink } } } } as never);
  for (const urls of ['/a.png', [], ['http://a.example/x'], Array.from({ length: 257 }, () => '/a.png')]) assert.throws(() => createCatalog(image({ kind: 'media', origins: [], urls })), TypeError);
  assert.throws(() => createCatalog({ id: 'x', version: '1', components: { f: { tag: 'input', properties: {}, fieldPurpose: 'gossip' } } } as never), /field purpose/u);
  for (const [fieldPolicy, expected] of [[{ approvedFields: () => 1 }, /plain JSON/u], [{ requireApprovedFields: 'yes' }, /requirement/u], [[1], /plain object/u]] as const) assert.throws(() => createCatalog({ ...initialCatalog, fieldPolicy } as never), expected);
  assert.deepEqual(codes(subsetCatalog(initialCatalog, [])), ['catalog.empty']);
});

test('schema work is bounded by the value limit, and unreadable input is refused', () => {
  const limits = { maxNodes: 40 };
  const many = Array.from({ length: 60 }, (_, index) => `n${index}`);
  const bounded: [JsonValue, LyraGenSchema][] = [
    ['zz', { type: 'string', enum: many }], [{}, { type: 'object', properties: {}, required: many }], ['x', { anyOf: Array.from({ length: 60 }, () => ({ type: 'number' })) }], [{ a: 'zz', b: 1 }, { type: 'object', properties: { a: { type: 'string', enum: many }, b: { type: 'number' } } }],
  ].map(([value, schema]) => [value, schema] as [JsonValue, LyraGenSchema]);
  for (const [value, schema] of bounded) { const result = validateSchema(value, schema, limits); assert.equal(result.ok, false, JSON.stringify(schema).slice(0, 60)); assert.ok(codes(result).every(code => /^limit\.|^schema\./u.test(code)), codes(result).join()); }
  assert.equal(snapshotJson(revoked()).ok, false);
  assert.throws(() => copyDashboardJson(new (class Record { x = () => 1; })() as never));
  assert.equal(completeJsonView('', initialCatalog, { policy: 'close-envelope-eof' }).ok, false);
  assert.equal(completeJsonView('{"a":1', initialCatalog, { policy: 'close-envelope-eof' }).ok, false);
});

test('a dashboard prompt with a budget below its rules is refused, and a catalog without board roles still gets one', () => {
  assert.throws(() => buildDashboardAgentPrompt(dashboardCatalog(initialCatalog), { maxCharacters: 100 }), RangeError);
  const small: LyraGenCatalog = { id: 'small', version: '1', components: { note: { tag: 'p', properties: {}, text: true } } };
  assert.match(buildDashboardAgentPrompt(small), /note/u);
});
