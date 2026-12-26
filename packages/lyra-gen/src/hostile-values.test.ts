/** Values a hostile or careless source hands to the public functions: what each answers, and what stays as it was. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { applyJsonPatch, jsonPatchToViewPatch } from './adapters/json-patch.js';
import { LyraGenAiSdkBridge } from './ai-sdk.js';
import { createCatalog, mapCatalog, subsetCatalog } from './catalog.js';
import { chordProblems } from './catalogs/flow-problems.js';
import { isReviewedUrl } from './content-policy.js';
import { constrainDashboardLayout } from './dashboard.js';
import { dryRunDashboard } from './dashboard-plan.js';
import { evaluateModel, evaluateSemantics } from './evaluation.js';
import { createIslandParser, type IslandResult, type MarkupIsland } from './islands.js';
import { HARD_LIMIT_VALUES, admitJson, resolveHostDataLimits, resolveLimitValues } from './json-admission.js';
import { LiveValues } from './live-values.js';
import { createMockQueryProvider, mockLiveData } from './mock-data.js';
import { toPromptText } from './model-context.js';
import { parseModelContext } from './model-context.js';
import { validateDashboardDefinition } from './persistence.js';
import { buildCatalogPrompt, describeCatalogRole, listCatalogRoles } from './prompts.js';
import { createOpenAiTool } from './provider-tools.js';
import { readPointer } from './references.js';
import { parseGeneratedSource } from './replay.js';
import { applyViewPatch, validateView } from './runtime.js';
import { validateSchema } from './schema.js';
import type { JsonValue, LyraGenCatalog, LyraGenDiagnostic, LyraGenNode, LyraGenSchema, LyraGenView } from './types.js';

const text: LyraGenSchema = { type: 'string' };
const codes = (result: { readonly diagnostics: readonly LyraGenDiagnostic[] }): string[] => result.diagnostics.map(item => item.code);
const catalog = createCatalog({ id: 'hostile', version: '1', components: {
  stack: { tag: 'div', properties: { title: text }, children: true, accessibleName: { required: false, properties: ['title'] } },
  text: { tag: 'p', properties: { tone: text, note: text }, text: true },
  field: { tag: 'input', properties: { value: text }, bindings: { value: { event: 'input', property: 'value' } } },
  meter: { tag: 'meter', properties: { label: text }, accessibleName: { required: true, properties: ['label'], fromAncestor: ['stack'] } },
}, queries: { rows: { params: { type: 'object', properties: {} } } } });
const viewOf = (root: LyraGenNode, revision = 0): LyraGenView => ({ version: '1', surfaceId: 's', revision, catalog: { id: catalog.id, version: catalog.version }, root });
const stack = (...children: LyraGenNode[]): LyraGenNode => ({ id: 'root', type: 'stack', children });

test('schema checks stop at their work limit inside an enum and between the members of an object', () => {
  const letters = 'abcdefgh'.split('');
  const list: LyraGenSchema = { type: 'array', maxItems: 8, items: { type: 'string', enum: letters } };
  const limited = validateSchema(['h', 'h', 'h', 'h'], list, { maxNodes: 24 });
  const lists: LyraGenSchema = { type: 'object', properties: {}, additionalProperties: list, propertyNames: { type: 'string', maxLength: 4 }, maxProperties: 4 } as unknown as LyraGenSchema;
  const wide = Object.fromEntries(['a', 'b', 'c'].map(key => [key, ['h', 'h', 'h', 'h']]));
  assert.deepEqual([limited.ok, codes(limited).includes('limit.validation')], [false, true]);
  assert.equal(validateSchema(['h', 'h', 'h', 'h'], list).ok, true);
  assert.equal(validateSchema(wide, lists).ok, true);
  assert.equal(codes(validateSchema(wide, lists, { maxNodes: 45 })).includes('limit.validation'), true);
});

test('an unchanged part keeps no claim that an earlier part of the new view makes first', () => {
  const current = validateView(viewOf(stack({ id: 'group', type: 'stack', children: [{ id: 'm', type: 'meter', props: { label: 'Own' } }] }, { id: 'b', type: 'field', bindings: { value: '/b' } })), catalog);
  assert.ok(current.ok, JSON.stringify(current.diagnostics));
  const first = applyViewPatch(current.value, { surfaceId: 's', expectedRevision: 0, operations: [{ op: 'replace', nodeId: 'group', node: { id: 'group', type: 'field', bindings: { value: '/b' } } }] }, catalog);
  assert.deepEqual([first.ok, codes(first)[0]], [false, 'identity.binding']);
  for (const limits of [{ maxComponents: 30 }, { maxComponents: 31 }]) assert.equal(validateView(current.value, catalog, { limits }).ok, true);
});

test('pointers, prototypes and proxies are refused where they are read', async () => {
  assert.deepEqual(codes(readPointer({}, 'no-slash')), ['pointer.invalid']);
  assert.deepEqual(codes(readPointer({}, '/__proto__')), ['security.prototype']);
  const data = mockLiveData(viewOf({ id: 'root', type: 'text', liveReads: { tone: '/__proto__/polluted', note: '/a' } }), catalog);
  assert.equal(({} as { polluted?: unknown }).polluted, undefined);
  assert.ok(Object.hasOwn(data as object, 'a'));
  assert.throws(() => validateDashboardDefinition(new (class Stored { version = '1'; })(), catalog), /plain prototype/u);
  const secret: JsonValue = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('hostile'); } });
  const run = await dryRunDashboard(viewOf(stack({ id: 't', type: 'text', text: 'T', liveReads: { tone: '/data/tone' } })), catalog, { liveData: { data: secret }, queryProvider: () => null });
  assert.deepEqual([run.valid, run.publishable, JSON.stringify(run).includes('hostile')], [true, false, false]);
  for (const url of ['http://example.test/', 'https://user:password@example.com/', 'javascript:alert(1)', 'not a url']) assert.equal(isReviewedUrl(url), false, url);
});

test('a rule below a value that has no such member changes nothing', () => {
  const parsed = parseModelContext({ surfaceId: 's', revision: 0, values: { people: 'none', other: 1 } }, { private: ['/people/0/name'] });
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.value.values, { people: 'none', other: 1 });
});

test('a JSON patch may replace a whole document, but not the identity of a view', () => {
  const replaced = applyJsonPatch({ a: 1 }, [{ op: 'replace', path: '', value: { b: 2 } }]);
  assert.deepEqual(replaced.ok && replaced.value, { b: 2 });
  const view = viewOf(stack({ id: 't', type: 'text', text: 'T' }));
  for (const op of ['add', 'replace'] as const) assert.equal(jsonPatchToViewPatch(view, [{ op, path: '', value: { ...view, surfaceId: 'other' } }] as never, catalog).ok, false);
});

test('a frozen SDK document is reused only when it is plain data', () => {
  const freeze = <T>(value: T): T => { if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value); } return value; };
  const bridge = new LyraGenAiSdkBridge({ messageId: 'm', catalog, dataNames: ['view'], toolNames: [] });
  const resolve = (document: unknown) => bridge.resolve({ id: 'p', type: 'data', name: 'view', data: document, state: 'complete' });
  const shared = { tone: 'calm' };
  const twice = freeze(viewOf(stack({ id: 'a', type: 'text', text: 'A', props: shared }, { id: 'b', type: 'text', text: 'B', props: shared }), 1));
  assert.equal(resolve(twice)?.status, 'ready');
  class List extends Array<LyraGenNode> {}
  const listed = freeze(viewOf({ id: 'root', type: 'stack', children: List.from([{ id: 'a', type: 'text', text: 'A' }]) }, 2));
  assert.notEqual(resolve(listed)?.status, 'ready');
});

test('an island that breaks its limit or its markup grows its preview no more and takes no more input', () => {
  const options = { catalog, surfaceId: 's', revision: 0, allowedTags: Object.keys(catalog.components) };
  const limited = createIslandParser({ ...options, limits: { maxBytes: 12 } });
  const failed = limited.push('ééééééé');
  assert.deepEqual([codes(failed), codes(limited.push('x'))], [['source-byte-limit'], ['source-byte-limit']]);
  const parser = createIslandParser({ ...options, progressive: { catalog, minCodeUnits: 0 } as never });
  const island = (result: IslandResult): MarkupIsland => { const part = result.parts.at(-1); assert.ok(part?.kind === 'island'); return part; };
  const shown = island(parser.push('```lyra\n<stack id="a">\n<text id="t">Shown</text>\n')).partial;
  assert.match(JSON.stringify(shown), /Shown/u);
  assert.deepEqual(island(parser.push('<gone id="x">\n<text id="u">More</text>\n')).partial, shown, 'nothing after the defect is previewed');
  const later = island(parser.push('<text id="v">Never</text>\n'));
  assert.deepEqual([later.partial, later.source.includes('Never')], [shown, true], 'only the source goes on');
  const left = island(parser.finish());
  assert.deepEqual([left.partial, left.closed, left.result.status], [undefined, false, 'incomplete']);
});

test('a live value the host has not published is not a refusal, and each refused member is reported once', () => {
  const live = new LiveValues(() => false);
  const node: LyraGenNode = { id: 'n', type: 'text', liveReads: { tone: '/tone', note: '/note' } };
  const accept = (member: string, data: unknown) => live.accept('n', member, live.read(data, `/${member}`), text);
  const report = () => live.report(node, () => 'Refused', 10).map(item => item.path);
  accept('tone', {}); accept('note', { note: null });
  assert.deepEqual(report(), []);
  accept('tone', { tone: 1 });
  assert.deepEqual(report(), ['/root/liveReads/tone']);
  accept('tone', { tone: 1 }); accept('note', { note: 2 });
  assert.deepEqual(report(), ['/root/liveReads/note']);
});

test('usage without a price is counted, and an expected action on a node without one is a mismatch', async () => {
  const budget = { maxCalls: 4, timeoutMs: 1000, maxInputBytes: 4096, maxOutputBytes: 4096, maxTokens: 10, maxCostUsd: 0.3, maxCostUsdPerCall: 0.1 };
  const report = await evaluateModel({ model: { provider: 'test', id: 'm', label: 'Opus' }, prompt: 'p', budget, provider: async () => (async function* () { yield { text: 'a', usage: { inputTokens: 1, outputTokens: 2 } }; })() });
  assert.deepEqual([report.status, report.usage.costUsd], ['complete', null]);
  assert.deepEqual(evaluateSemantics(viewOf({ id: 'root', type: 'text', text: 'T' }), { nodes: [{ id: 'root', action: 'save' }] }).failures, ['root: action mismatch']);
  assert.deepEqual(evaluateSemantics(viewOf({ id: 'root', type: 'text', action: { name: 'erase' } }), { nodes: [{ id: 'root', action: 'save' }] }).failures, ['root: action mismatch']);
});

test('catalog helpers accept roles with numbers in their type, equal enums, blocks without examples and shared styles', () => {
  const colours = { type: 'string', enum: ['crimson-one', 'crimson-two'] } as const, shapes = { type: 'string', enum: ['circles-one', 'circles-two'] } as const;
  const role = (type: LyraGenSchema) => ({ tag: 'p', properties: { type, a: colours, b: shapes }, text: true });
  const odd: LyraGenCatalog = createCatalog({ id: 'odd', version: '1', components: { one: role({ type: 'string', enum: ['Alpha'] }), two: role({ type: 'number', enum: [1, 2] }), three: role(text),
    block: { tag: 'div', properties: {}, expand: (node: LyraGenNode) => ({ id: node.id, type: 'one', text: 'x' }) } as never } });
  assert.deepEqual(listCatalogRoles(odd, { query: 'alpha' }).map(entry => entry.role), ['one']);
  assert.deepEqual([describeCatalogRole(odd, 'Alpha')['role'], describeCatalogRole(odd, 'alpha')['requestedType']], ['one', 'alpha']);
  const prompt = buildCatalogPrompt(odd, { profile: 'signature' });
  assert.ok(prompt.indexOf('circles-one') < prompt.indexOf('crimson-one'), 'equal gains are named in text order');
  assert.equal(subsetCatalog(odd, ['one', 'block']).ok, true);
  const shared = { color: 'red' };
  const map = mapCatalog(catalog, { mapStyle: { version: 8, sources: {}, layers: [], light: shared, sky: shared } } as never);
  assert.ok(Object.keys(map.components).length > Object.keys(catalog.components).length);
  assert.deepEqual(chordProblems({}), []);
  assert.equal(JSON.stringify(createOpenAiTool(catalog, { output: 'root' })).includes('surfaceId'), false);
});

test('markup that never closes is refused with a reason', () => {
  const result = parseGeneratedSource('<stack id="a">', 'markup', catalog);
  assert.deepEqual([result.ok, result.diagnostics.length > 0], [false, true]);
});

test('a full board ends the search for a free cell at its work limit', () => {
  const full = { id: 'full', column: 0, row: 0, width: 256, height: 4096, pinned: true }, extra = { id: 'extra', column: 0, row: 0, width: 1, height: 1 };
  assert.throws(() => constrainDashboardLayout([full, extra], { columns: 256, maxRows: 4096, maxPanels: 2, collision: 'pack' }), /work budget/u);
});

test('a mock query that was cancelled before it started answers with an abort', async () => {
  const provider = createMockQueryProvider(catalog);
  await assert.rejects(provider({ name: 'rows', params: {}, signal: AbortSignal.abort() }), { name: 'AbortError' });
});

test('a role that needs a name but declares no source for one is refused with a general hint, and a schema of another class is no schema', () => {
  const nameless = { id: 'nameless', version: '1', components: { icon: { tag: 'i', properties: {}, accessibleName: { required: true } } } } as unknown as LyraGenCatalog;
  const refused = validateView({ ...viewOf({ id: 'root', type: 'icon' }), catalog: { id: 'nameless', version: '1' } }, nameless);
  assert.deepEqual(refused.diagnostics.map(item => [item.code, item.hint]), [['a11y.name', 'Set an accessible name.']]);
  class Text { type = 'string'; }
  const odd = createCatalog({ id: 'odd', version: '1', components: { text: { tag: 'p', properties: { tone: new Text() as LyraGenSchema } } } });
  assert.equal(validateView({ ...viewOf({ id: 'root', type: 'text', props: { tone: 'calm' } }), catalog: { id: 'odd', version: '1' } }, odd).ok, false);
});

test('a node admitted before counts with its size again wherever it is reused', () => {
  const child = { id: 'a', type: 'text', text: 'x' }, admitted = new WeakMap();
  assert.equal(admitJson({ root: child }, HARD_LIMIT_VALUES, admitted).result.ok, true);
  const grown = { root: { id: 'r', type: 'stack', children: [child] } };
  for (const [limit, code] of [[{ maxNodes: 6 }, 'limit.nodes'], [{ maxDepth: 3 }, 'limit.depth'], [{ maxBytes: 60 }, 'limit.bytes']] as const) {
    const limits = { ...HARD_LIMIT_VALUES, ...limit };
    assert.deepEqual([codes(admitJson(grown, limits, admitted).result as never), codes(admitJson(grown, limits).result as never)], [[code], [code]]);
  }
  assert.equal(admitJson(grown, HARD_LIMIT_VALUES, admitted).result.ok, true);
});

test('a live read of a list length is missing, a view is valid again under other limits, and a value without JSON text prints null', async () => {
  const view = viewOf({ id: 'root', type: 'text', liveReads: { tone: '/rows/length' } });
  const run = await dryRunDashboard(view, catalog, { queryProvider: () => null, liveData: { rows: ['a'] } });
  assert.deepEqual([run.valid, run.panels.length > 0, run.panels.some(panel => panel.status === 'ok')], [true, true, false]);
  const accepted = validateView(viewOf({ id: 'root', type: 'text', text: 'x' }), catalog);
  assert.ok(accepted.ok);
  for (const maxNodes of [500, 500, 2]) assert.equal(validateView(accepted.value, catalog, { limits: { maxNodes } }).ok, maxNodes === 500);
  assert.match(toPromptText({ surfaceId: 's', revision: 0, liveData: (() => 1) as never }), /live null$/u);
});

test('limit resolvers and view validation fail safe on null, non-objects, throwing getters, and revoked proxies', () => {
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  const throwingGetter = Object.defineProperty({}, 'maxBytes', {
    enumerable: true,
    get() { throw new Error('hostile getter'); },
  });
  for (const hostile of [null, 42, 'bad', revoked.proxy, throwingGetter]) {
    const resolved = resolveLimitValues(hostile as never);
    assert.equal(resolved.maxBytes > 0, true);
    const hostResolved = resolveHostDataLimits(hostile as never);
    assert.equal(hostResolved.maxBytes, HARD_LIMIT_VALUES.maxBytes);
  }
  const narrow = resolveHostDataLimits({ maxBytes: 1024 });
  assert.equal(narrow.maxBytes, 1024);
  assert.equal(narrow.maxArrayLength, HARD_LIMIT_VALUES.maxArrayLength);

  const sample = viewOf({ id: 'root', type: 'text', text: 'x' });
  for (const badCatalog of [null, undefined, revoked.proxy, {}]) {
    const res = validateView(sample, badCatalog as never);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0]?.code, 'view.catalog');
  }
});
