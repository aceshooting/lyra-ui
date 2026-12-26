/** Real host sequences around a generated view: what an overtaken, disposed, revoked or damaged step answers and what stays on screen. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { DashboardApplication } from './application.js';
import { createCatalog, initialCatalog } from './catalog.js';
import { createChatStream, type LyraGenChatOptions, type LyraGenChatSnapshot } from './chat.js';
import { validateContentProperties } from './content-admission.js';
import { viewToChart, viewToTable } from './converters.js';
import { copyDashboardPanel } from './dashboard-copy.js';
import { dryRunDashboard, planDashboard } from './dashboard-plan.js';
import { exportableNodes, exportPrintableHtml } from './data-export.js';
import { flattenTree, nodeById, sensitivePointers } from './devtools-model.js';
import { createCatalogExportPolicy, exportLyraTemplate } from './export.js';
import { HostQueryRegistry, LiveDataController } from './live-data.js';
import { createMockQueryProvider, mockLiveData } from './mock-data.js';
import { createModelContext, parseModelContext } from './model-context.js';
import type { DashboardContext, DashboardResolved, DashboardStore } from './persistence.js';
import { repairView, type LyraGenRepairBoundary } from './repair-workflow.js';
import { replayRecordedChunks } from './replay.js';
import { applyViewPatch, createSnapshot, createSurfaceState, restoreSnapshot, setSurfaceState, validateView } from './runtime.js';
import { writePointers } from './surface-state.js';
import { createGenTelemetry } from './telemetry.js';
import type { JsonValue, LyraGenComponent, LyraGenDiagnostic, LyraGenNode, LyraGenSchema, LyraGenView } from './types.js';

const text: LyraGenSchema = { type: 'string' };
const codes = (result: { readonly diagnostics: readonly LyraGenDiagnostic[] }): string[] => result.diagnostics.map(item => item.code);
const catalog = createCatalog({ id: 'host', version: '1', components: {
  stack: { tag: 'div', properties: {}, children: true },
  text: { tag: 'p', properties: { tone: text }, text: true },
  input: { tag: 'input', properties: { label: text, value: text }, bindings: { value: { event: 'input', property: 'value' } } },
}, queries: { rows: { params: { type: 'object', properties: { region: text }, additionalProperties: false } } } });
const viewOf = (root: LyraGenNode, id = 'host'): LyraGenView => ({ version: '1', catalog: { id, version: '1' }, surfaceId: 's', revision: 0, root });
const stack = (...children: LyraGenNode[]): LyraGenNode => ({ id: 'root', type: 'stack', children });
const field: LyraGenNode = { id: 'field', type: 'input', props: { label: 'Region', value: 'North' }, bindings: { value: '/region' } };

test('a dashboard screen that is overtaken or closed at any step mounts nothing and says so', async () => {
  const viewer: DashboardContext = { actorId: 'a', tenantId: 't', workspaceId: 'w' };
  const listed: unknown[] = [];
  const store = { resolve: async (_context: DashboardContext, id: string) => ({ metadata: { id } }) as unknown as DashboardResolved,
    list: async (context: DashboardContext, cursor?: string) => { listed.push([context, cursor]); return { items: [] }; } } as unknown as DashboardStore;
  // The screen closes while the named step runs; nothing of it may remain.
  const closedDuring = async (step: 'beforeLeave' | 'mount' | 'abort', answer = true): Promise<unknown[]> => {
    let armed = step !== 'abort', cleaned = 0;
    const app: DashboardApplication = new DashboardApplication({ store, context: () => viewer,
      beforeLeave: () => { if (step === 'beforeLeave') app.dispose(); return answer; },
      mount: ({ signal }) => { if (step === 'mount') app.dispose(); if (step === 'abort') signal.addEventListener('abort', () => { if (armed) app.dispose(); }); return () => { cleaned++; }; } });
    let result = await app.navigate({ documentId: 'one' });
    if (step === 'abort') { armed = true; result = await app.navigate({ documentId: 'two' }); }
    return [result, app.current, cleaned];
  };
  assert.deepEqual(await closedDuring('beforeLeave'), ['superseded', undefined, 0]);
  assert.deepEqual(await closedDuring('beforeLeave', false), ['superseded', undefined, 0]);
  assert.deepEqual(await closedDuring('mount'), ['superseded', undefined, 1]);
  assert.deepEqual(await closedDuring('abort'), ['superseded', undefined, 1]);

  let leaving: (() => Promise<unknown>) | undefined;
  const app = new DashboardApplication({ store, context: () => viewer, beforeLeave: async () => { const next = leaving; leaving = undefined; await next?.(); return !next; }, mount: () => () => undefined });
  assert.deepEqual(await app.gallery('next'), { items: [] });
  assert.deepEqual(listed, [[viewer, 'next']]);
  assert.equal(await app.navigate({ documentId: 'one' }), 'mounted');
  leaving = () => app.navigate({ documentId: 'two' });
  assert.equal(await app.refresh(), 'superseded', 'the reader opened another dashboard while the refresh asked');
  assert.equal(app.current?.metadata.id, 'two');
  app.dispose();
  await assert.rejects(app.gallery(), { code: 'invalid' });
});

test('live data that is overtaken during a check is dropped, and a closed controller stays silent', async () => {
  const context = { viewerId: 'v', tenantId: 't', authorizationRevision: '1' };
  const registry = new HostQueryRegistry();
  let during: string | undefined, checks = 0;
  let controller!: LiveDataController;
  const at = (step: string): void => { if (during === step) { during = undefined; controller.cancel(); } };
  registry.register('sales', { maxBytes: 1000, maxRows: 5, authorize: () => { at(++checks % 2 ? 'before' : 'after'); return true; }, execute: async () => { at('execute'); return { data: [1] }; } });
  controller = new LiveDataController(registry, context);
  for (const step of ['before', 'after', 'execute']) {
    during = step; checks = 0;
    const snapshot = await controller.refresh('sales');
    assert.deepEqual([snapshot.status, snapshot.result], ['cancelled', undefined], step);
  }
  const seen: string[] = [];
  controller.subscribe(snapshot => { seen.push(snapshot.status); if (snapshot.status === 'loading') controller.dispose(); });
  await controller.refresh('sales');
  controller.setContext(context); controller.revoke(); controller.cancel();
  assert.equal(seen.at(-1), 'loading');
});

const strings = { loading: 'Loading', invalid: 'Invalid', incomplete: 'Incomplete', sourceUnavailable: 'Unavailable' };
const chatCatalog = createCatalog({ id: 'host', version: '1', components: { ...catalog.components,
  citation: { tag: 'lr-citation-badge', properties: { sourceId: text, label: text }, required: ['sourceId', 'label'], interactive: true } } });
const chat = (extra: Partial<LyraGenChatOptions> = {}) => createChatStream({ messageId: 'm', surfaceId: 'a', catalog: chatCatalog, strings, ...extra });

test('a transcript names an invalid island, an unfinished tail and its interruption, and drops them on resume', () => {
  const invalid = chat({ provenance: 'Generated' });
  invalid.push('```lyra\n<text id="a" color="red">A</text>\n```\n');
  const [island] = invalid.finish().islands;
  assert.deepEqual([island?.status, island?.fallback, island?.provenance], ['error', 'Invalid', 'Generated']);
  const open = chat();
  open.push('```lyra\n<text id="a">');
  assert.deepEqual(open.finish().islands.map(item => [item.status, item.fallback]), [['incomplete', 'Incomplete']]);
  const broken = chat({ provenance: 'Generated' });
  const interrupted = (reason?: string): LyraGenChatSnapshot => { const next = broken.interrupt(true, reason); broken.resume(); return next; };
  broken.push('Text\n');
  const offline = interrupted('offline').parts.at(-1), again = interrupted('offline').parts.at(-1), other = interrupted('limit').parts.at(-1), bare = interrupted().parts.at(-1);
  assert.deepEqual([offline, other, bare].map(part => part?.interruption), [{ resumable: true, reason: 'offline' }, { resumable: true, reason: 'limit' }, { resumable: true }]);
  assert.deepEqual(again, offline);
  broken.interrupt(true, 'offline');
  assert.deepEqual(broken.refreshSources().parts.at(-1)?.interruption, { resumable: true, reason: 'offline' });
  broken.resume();
  assert.equal(broken.push('more').parts.at(-1)?.interruption, undefined);
});

test('a citation without properties is invalid where the catalog requires them and unavailable elsewhere, and released text keeps its islands through a source refresh', () => {
  const leaf = chat({ progressive: { minCodeUnits: 0 } });
  assert.equal(leaf.push('```lyra\n<text id="a">A</text>\n').islands[0]?.partial?.view.root.id, 'a');
  const { required: _required, ...citation } = chatCatalog.components['citation']!;
  const lenient = createCatalog({ id: 'host', version: '1', components: { ...catalog.components, citation } });
  for (const [active, expected] of [[chatCatalog, ['error', 'Invalid', undefined]], [lenient, ['ready', '', { id: 'c', type: 'text', text: 'Unavailable' }]]] as const) {
    const missing = chat({ catalog: active });
    missing.push('```lyra\n<citation id="c"/>\n```\n');
    const [unnamed] = missing.finish().islands;
    assert.deepEqual([unnamed?.status, unnamed?.fallback, unnamed?.document?.root], expected);
  }
  const sources = new Map([['one', { id: 'one', label: 'Report' }]]);
  const stream = chat({ sources });
  stream.push('Intro\n```lyra\n<stack id="root"><citation id="c" sourceId="one" label="x"/></stack>\n```\nOutro');
  const ready = stream.finish();
  assert.equal(ready.islands[0]?.status, 'ready', JSON.stringify(ready.diagnostics));
  stream.releaseSource();
  sources.clear();
  const refreshed = stream.refreshSources();
  assert.match(JSON.stringify(refreshed.islands[0]?.document?.root), /Unavailable/);
  assert.deepEqual(refreshed.parts.map(part => [part.type, part.state]), ready.parts.map(part => [part.type, part.state]));
  assert.equal(refreshed.parts[0], ready.parts[0]);
});

const bad: LyraGenView = viewOf(stack({ id: 'title', type: 'text', props: { tone: 1 }, text: 'T' }, field));
test('a repair that costs too much, loses an edit or arrives after a newer answer changes nothing', async () => {
  const edited = setSurfaceState(createSurfaceState(bad), '/region', 'South');
  assert.ok(edited.ok);
  const answer = (node: LyraGenNode, nodeId = node.id): unknown => ({ patch: { surfaceId: 's', expectedRevision: 0, operations: [{ op: 'replace', nodeId, node }] }, tokensUsed: 3 });
  const fixed: LyraGenNode = { id: 'title', type: 'text', props: { tone: 'calm' }, text: 'T' };
  const run = (transport: () => unknown, current: () => unknown = () => ({ view: bad, generation: 0, state: edited.value }), limits: object = {}) =>
    repairView({ catalog, getCurrent: current as () => LyraGenRepairBoundary, nodeIds: ['title'], transport: async () => transport() as never, limits });
  const kept = await run(() => answer(fixed));
  assert.ok(kept.ok, JSON.stringify(kept.diagnostics));
  assert.deepEqual([kept.value.state?.values, kept.value.view.revision], [{ region: 'South' }, 1]);
  for (const tokensUsed of ['3', -1, 1.5, 1e9]) assert.deepEqual(codes(await run(() => ({ ...(answer(fixed) as object), tokensUsed }))), ['repair.limit'], String(tokensUsed));
  assert.deepEqual(codes(await run(() => Object.defineProperty({ ...(answer(fixed) as object) }, 'tokensUsed', { enumerable: true, get: () => 1 }))), ['json.accessor']);
  let generation = 0;
  const later = await run(() => { queueMicrotask(() => { generation = 1; }); return answer(fixed); }, () => ({ view: bad, generation }));
  assert.equal(later.ok, false);
  let reads = 0;
  const conflict = await run(() => answer(fixed), () => ({ view: bad, generation: ++reads > 3 ? 1 : 0 }));
  assert.deepEqual(codes(conflict), ['revision.conflict']);
  let attempts = 0;
  const second = await run(() => ++attempts === 1 ? answer({ ...fixed, props: { tone: 2 } }) : answer(fixed));
  assert.deepEqual([second.ok, attempts], [true, 2]);
});

test('a stored view keeps every node its legacy rewrite cannot read, and damaged state is refused', () => {
  const legacy = createCatalog({ id: 'host', version: '1', components: { ...catalog.components, text: { ...catalog.components['text']!, legacy: node => ({ ...node, text: 'New' }) } as LyraGenComponent } });
  const mixed = validateView({ ...viewOf(stack()), root: { id: 'root', type: 'stack', children: [7, { id: 'a', type: 'text', text: 'Old' }] } }, legacy, { legacy: true });
  assert.equal(mixed.ok, false);
  assert.ok(mixed.diagnostics.some(item => item.path === '/root/children/0'));
  const view = viewOf(stack(field));
  const good = createSnapshot(view, createSurfaceState(view));
  assert.ok(restoreSnapshot(good, catalog).ok);
  const without = JSON.parse(JSON.stringify(good)) as { state: Record<string, unknown> };
  delete without.state['values'];
  assert.deepEqual(codes(restoreSnapshot(without, catalog)), ['state.unauthorized']);
  const wrong = JSON.parse(JSON.stringify(good)) as { state: { values: Record<string, unknown> } };
  wrong.state.values['region'] = 5;
  assert.equal(restoreSnapshot(wrong, catalog).ok, false);
});

test('moving every child away leaves an empty parent, and a move inside a removed part is refused', () => {
  const view = viewOf(stack({ id: 'left', type: 'stack', children: [{ id: 'a', type: 'text', text: 'A' }] }, { id: 'right', type: 'stack' }));
  const patch = (...operations: readonly unknown[]) => applyViewPatch(view, { surfaceId: 's', expectedRevision: 0, operations } as never, catalog);
  const moved = patch({ op: 'move', nodeId: 'a', parentId: 'right' });
  assert.ok(moved.ok, JSON.stringify(moved.diagnostics));
  assert.deepEqual(moved.value.root.children?.map(child => child.children?.map(node => node.id) ?? []), [[], ['a']]);
  assert.equal(patch({ op: 'remove', nodeId: 'left' }, { op: 'move', nodeId: 'a', parentId: 'right' }).ok, false);
});

test('a dry run tells unreadable live data from missing data, and survives state it cannot use', async () => {
  const view = viewOf(stack({ id: 'live', type: 'text', text: 'L', liveReads: { tone: '/deep/tone' } }, field,
    { id: 'rows', type: 'text', text: 'R', liveReads: { tone: '/tone' }, dataQuery: { name: 'rows', paramReads: { region: '/region' } } }));
  const run = async (liveData: unknown, extra: object = {}): Promise<string | undefined> => (await dryRunDashboard(view, catalog, { queryProvider: async () => ({ tone: 'calm' }), liveData: liveData as JsonValue, ...extra })).panels.find(panel => panel.nodeId === 'live')?.status;
  assert.equal(await run({ deep: { tone: 'calm' } }), 'ok');
  assert.equal(await run({}), 'empty');
  assert.equal(await run({ deep: 'text' }), 'empty');
  const hostile = (trap: ProxyHandler<object>): object => ({ deep: new Proxy({}, trap) });
  assert.equal(await run(Object.defineProperty({}, 'deep', { enumerable: true, get: () => ({ tone: 'x' }) })), 'invalid-result');
  assert.equal(await run(hostile({ getOwnPropertyDescriptor() { throw new Error('closed'); } })), 'invalid-result');
  assert.equal(await run({ deep: { tone: 'calm' } }, { bindingState: { region: { nested: true } } }), 'ok');
  assert.equal(await run({ deep: { tone: 'calm' } }, { bindingState: 'text', limits: { maxNodes: 60 } }), 'ok');
  const shared: LyraGenNode = { id: 'same', type: 'text', text: 'S' };
  assert.equal(planDashboard(viewOf(stack(shared, shared)), catalog).panels.filter(panel => panel.nodeId === 'same').length, 1);
});

test('a copied panel drops item reads and query filters the target cannot own', () => {
  const panel: LyraGenNode = { id: 'panel', type: 'stack', children: [
    { id: 'rows', type: 'stack', repeat: { items: '/rows', key: '/id' }, children: [{ id: 'row', type: 'text', text: 'R', itemReads: { tone: '/tone' } }] },
    { id: 'plain', type: 'text', text: 'Q', dataQuery: { name: 'rows' }, liveReads: { tone: '/tone' } }, { id: 'nested', type: 'stack', repeat: { items: '/rows', key: '/id' }, children: [{ id: 'bare', type: 'text', text: 'B' }] }] };
  const target: LyraGenView = { ...viewOf(stack({ id: 'first', type: 'text', text: 'F' })), surfaceId: 'other' };
  const copy = (extra: object) => copyDashboardPanel(viewOf(stack(panel)), 'panel', target, { catalog, parentId: 'root', newIdPrefix: 'copy', ...extra } as never);
  for (const [extra, order] of [[{ before: 'first' }, 0], [{ after: 'first' }, 1], [{}, 1]] as const) {
    const copied = copy(extra);
    assert.ok(copied.ok, JSON.stringify(copied.diagnostics));
    const added = copied.value.root.children![order]!;
    assert.equal(added.children?.length, 3);
    assert.deepEqual(added.children?.[1]?.dataQuery, { name: 'rows' });
  }
});

test('hostile trees, pointers and artifacts are walked once and refused with a code', async () => {
  const shared: LyraGenNode = { id: 'x', type: 'text' };
  const cyclic = { id: 'root', type: 'gone', bindings: { value: '/secret' }, children: [shared, shared] as unknown[] };
  cyclic.children.push(cyclic);
  assert.equal(nodeById(cyclic as never, 'nowhere'), undefined);
  assert.equal(nodeById(null as never, 'x'), undefined);
  assert.equal(flattenTree(cyclic as never, new Set(['root'])).length, 2);
  assert.equal(sensitivePointers(undefined, catalog).size, 0);
  assert.doesNotThrow(() => sensitivePointers(cyclic as never, catalog));
  assert.throws(() => writePointers({}, [['no-slash', 1]]), /pointer/i);
  assert.deepEqual(writePointers({ a: 1 }, [['', { b: 2 }]]), { b: 2 });
  assert.equal(JSON.stringify(mockLiveData(viewOf(stack({ id: 'a', type: 'text', liveReads: { tone: '/__proto__/x' } })), catalog)).includes('proto'), false);
  await assert.rejects(createMockQueryProvider(catalog)({ name: 'rows', params: {}, signal: AbortSignal.abort() } as never), { name: 'AbortError' });
  await assert.rejects(createMockQueryProvider(catalog, { latencyMs: 0 })({ name: 'gone', params: {} } as never), TypeError);
  const wide = (columns: unknown, rows: unknown): unknown => ({ kind: 'lyra-gen-table', columns, view: { version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 's', revision: 0, root: { id: 't', type: 'table', props: { caption: 'T', columns, rows } } } });
  for (const artifact of [wide([], []), wide([{ key: 'a', label: 'A' }], [{ a: { deep: 1 } }]), { kind: 'lyra-gen-table' }]) assert.equal(viewToTable(artifact).ok, false);
  assert.equal(viewToChart({ version: '1' }).ok, false);
  const stop = new AbortController();
  const delivered: number[] = [];
  const recording = { version: '1', recordingKind: 'authored-synthetic', source: { kind: 'fixture', id: 'stop' }, model: null, package: { name: 'p', version: '1' }, catalog: { id: 'c', version: '1' }, format: 'markup', text: 'ab', chunks: [{ atMs: 0, text: 'a' }, { atMs: 60_000, text: 'b' }] };
  const replay = await replayRecordedChunks(recording, (_chunk, index) => { delivered.push(index); stop.abort(); }, { signal: stop.signal });
  assert.ok(replay.ok, JSON.stringify(replay.diagnostics));
  assert.deepEqual([replay.value.status, delivered], ['interrupted', [0]]);
});

test('a map value nested past the inspection bounds is refused rather than assumed clean', () => {
  const map = (items: LyraGenSchema): LyraGenSchema => ({ type: 'object', properties: { a: items }, additionalProperties: text, maxProperties: 2, propertyNames: { maxLength: 9 } }) as unknown as LyraGenSchema;
  // Twenty equal alternatives at each of five levels ask for more checks than a value may cost.
  let schema: LyraGenSchema = text, value: JsonValue = 'x';
  for (let depth = 0; depth < 5; depth++) { const items = map(schema); schema = { anyOf: Array.from({ length: 20 }, () => items) } as unknown as LyraGenSchema; value = { a: value }; }
  const component: LyraGenComponent = { tag: 'div', properties: { data: schema } };
  assert.ok(validateContentProperties({ data: value }, component).length > 0);
  assert.equal(validateContentProperties({ data: { a: 'x' } }, component).length, 0);
});

test('a model context is refused above its size, and redacts each item of a list', () => {
  const view = viewOf(stack({ ...field, bindings: { value: '/people/0/name' } }));
  const large = { surfaceId: 's', revision: 0, values: Object.fromEntries(Array.from({ length: 60 }, (_, index) => [`key${index}`, '\u2028'.repeat(40)])) };
  assert.equal(parseModelContext(large, { maxBytes: 1 }).ok, false);
  const listed = parseModelContext({ surfaceId: 's', revision: 0, values: { people: [{ name: 'A', role: 'x' }, 'B'] } }, { private: ['/people/0/name', '/people/1'] });
  assert.ok(listed.ok);
  assert.deepEqual(listed.value.values, { people: [{ role: 'x' }, null] });
  assert.equal(createModelContext(view, createSurfaceState(view), { liveData: { bad: (() => 1) as never } }).ok, false);
});

test('an export refuses an unsafe slot, address and value, and print stops at its depth', async () => {
  const policyCatalog = createCatalog({ id: 'host', version: '1', components: { stack: { tag: 'div', properties: {}, children: true, slots: ['end', '1st'] }, text: { tag: 'p', properties: { tone: text, data: { type: 'array', maxItems: 2, items: text } as LyraGenSchema }, text: true } } });
  const policy = createCatalogExportPolicy(policyCatalog);
  const exported = (node: LyraGenNode) => exportLyraTemplate(viewOf(stack(node)), policyCatalog, policy);
  assert.ok(exported({ id: 'a', type: 'text', text: 'A', slot: 'end' }).ok);
  assert.deepEqual(exported({ id: 'a', type: 'text', text: 'A', slot: '1st' }).ok, false);
  assert.equal(exported({ id: 'a', type: 'gone' }).ok, false);
  let deep: JsonValue = 'x';
  for (let depth = 0; depth < 40; depth++) deep = [deep];
  assert.equal(JSON.stringify(exported({ id: 'a', type: 'text', text: 'A', props: { data: deep } })).includes('[[[['), false);
  let tree: LyraGenNode = { id: 'leaf', type: 'text', text: 'Leaf' };
  for (let depth = 0; depth < 200; depth++) tree = { id: `n${depth}`, type: 'stack', children: [tree] };
  const printed = await exportPrintableHtml({ exportDisplayedView: () => viewOf(tree), catalog } as never);
  assert.equal(printed.ok, false);
  const nodes = exportableNodes({ ...viewOf({ id: 'ticker', type: 'number-ticker', props: { value: 5, format: { style: 'percent' } } }) });
  assert.deepEqual(nodes.map(node => node.nodeId), ['ticker']);
  const ticker = viewOf(stack({ id: 'ticker', type: 'number-ticker', props: { value: 0.5, label: 'Share', format: { style: 'percent' } } }));
  const shown = await exportPrintableHtml({ exportDisplayedView: () => ticker, catalog } as never, { locale: 'en' });
  assert.ok(shown.ok);
  assert.match(shown.value, /50/);
  assert.deepEqual(codes(await exportPrintableHtml({ exportDisplayedView: () => ticker, catalog } as never, { locale: 'not a locale' })), ['print.locale']);
});

test('telemetry counts without attributes', () => {
  const seen: unknown[] = [];
  const telemetry = createGenTelemetry({ onMetric: (metric: unknown) => { seen.push(metric); } } as never);
  telemetry.count('views');
  assert.equal(seen.length, 1);
});
