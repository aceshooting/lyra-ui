import assert from 'node:assert/strict';
import test from 'node:test';
import { A2uiProcessor, createA2uiCatalog } from './adapters/a2ui.js';
import { A2uiV1Processor, createA2uiV1Catalog } from './adapters/a2ui-v1.js';
import { createAgUiViewReducer } from './adapters/ag-ui.js';
import { applyJsonPatch } from './adapters/json-patch.js';
import { LyraGenAiSdkBridge } from './ai-sdk.js';
import { answerBlocksCatalog, createCatalog, dashboardCatalog, initialCatalog, subsetCatalog } from './catalog.js';
import { assertComponentContentPolicy, validateFieldPurpose } from './content-admission.js';
import { copyDashboardPanel } from './dashboard-copy.js';
import { dryRunDashboard, planDashboard } from './dashboard-plan.js';
import { exportableNodes } from './data-export.js';
import { summarizeFailureCategories } from './diagnostics.js';
import { evaluateModel } from './evaluation.js';
import { exportLyraTemplate } from './export.js';
import { ViewValidationCache, validateCanonicalView } from './isolation.js';
import { checkJsonBounds, resolveLimitValues } from './json-admission.js';
import { DashboardStore, type DashboardContext, type DashboardDefinition, type DashboardHostAdapter, type DashboardRecord } from './persistence.js';
import { createRepairRequest, LyraGenRepairSession } from './repair.js';
import { repairView } from './repair-workflow.js';
import { createAction, createSnapshot, createSurfaceState, restoreSnapshot, validateView } from './runtime.js';
import { createScriptedConversation } from './scripted-conversation.js';
import { expandTemplate } from './templates.js';
import type { JsonValue, LyraGenCatalog, LyraGenNode, LyraGenResult, LyraGenView } from './types.js';

const ok = <T>(result: LyraGenResult<T>, label = 'result'): T => {
  assert.equal(result.ok, true, `${label}: ${JSON.stringify(result.diagnostics)}`);
  return result.value;
};

const wrap = (catalog: LyraGenCatalog, root: LyraGenNode, revision = 0, surfaceId = 's'): LyraGenView => ({
  version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId, revision, root,
});

test('limits flow through createSurfaceState, createSnapshot, createAction, restoreSnapshot, ag-ui, dryRunDashboard and repairView', async () => {
  const big = 'a'.repeat(70_000);
  const limits = { maxStringLength: 100_000, maxBytes: 250_000 };
  const catalog = createCatalog({
    id: 'large-state', version: '1',
    components: {
      stack: { tag: 'div', properties: {}, children: true },
      input: { tag: 'input', properties: { label: { type: 'string' }, value: { type: 'string', maxLength: 100_000 } }, accessibleName: { required: true, properties: ['label'] }, bindings: { value: { event: 'input', property: 'value' } } },
      button: { tag: 'button', properties: { label: { type: 'string' } }, text: true, events: ['click'] },
    },
    actions: { save: { payload: { type: 'object', properties: { note: { type: 'string', maxLength: 100_000 } }, required: ['note'], additionalProperties: false } } },
    queries: { lookup: { params: { type: 'object', properties: { q: { type: 'string', maxLength: 100_000 } }, required: ['q'], additionalProperties: false } } },
  });
  const view = ok(validateView(wrap(catalog, {
    id: 'root', type: 'stack', children: [
      { id: 'field', type: 'input', props: { label: 'Body', value: '' }, bindings: { value: '/body' } },
      { id: 'btn', type: 'button', text: 'Save', action: { name: 'save', payload: { note: 'ok' } } },
      { id: 'qnode', type: 'stack', dataQuery: { name: 'lookup', paramReads: { q: '/body' } }, liveReads: {} },
    ],
  }), catalog, { limits }));

  assert.throws(() => createSurfaceState(view, { body: big }), TypeError);
  const state = createSurfaceState(view, { body: big }, limits);
  assert.equal((state.values as Record<string, string>)['body'], big);

  assert.throws(() => createSnapshot(view, state), TypeError);
  const snap = createSnapshot(view, state, limits);
  assert.equal(restoreSnapshot(snap, catalog).ok, false);
  const restored = ok(restoreSnapshot(snap, catalog, { limits }));
  assert.equal((restored.state.values as Record<string, string>)['body'], big);

  assert.equal(createAction(view, 'btn', catalog, { note: big }).ok, false);
  const action = ok(createAction(view, 'btn', catalog, { note: big }, limits));
  assert.equal((action.payload as Record<string, string>)['note'], big);

  const reducer = createAgUiViewReducer({ catalog, surfaceId: 's', limits });
  const reduced = reducer.reduce(reducer.initial, { type: 'STATE_SNAPSHOT', snapshot: { lyraGen: { view, bindingState: { body: big } } } });
  assert.equal(reduced.status, 'ready');
  assert.equal((reduced.bindingState as Record<string, string>)['body'], big);

  let seenQueryParam = '';
  const dryRun = await dryRunDashboard(view, catalog, {
    limits,
    bindingState: { body: big },
    queryProvider: request => { seenQueryParam = String((request.params as Record<string, unknown>)['q']); return { ok: true }; },
  });
  assert.equal(dryRun.valid, true);
  assert.equal(dryRun.publishable, true);
  assert.equal(seenQueryParam, big);

  const broken = wrap(catalog, {
    id: 'root', type: 'stack', children: [
      { id: 'field', type: 'input', props: { label: 'Body', value: '' }, bindings: { value: '/body' } },
      { id: 'bad', type: 'button', props: { label: 123 as unknown as string }, text: 'Fix' },
    ],
  });
  const brokenState = createSurfaceState(broken, { body: big }, limits);
  const repaired = await repairView({
    getCurrent: () => ({ view: broken, state: brokenState, generation: 1 }),
    catalog,
    nodeIds: ['bad'],
    limits,
    transport: async () => ({
      tokensUsed: 10,
      patch: { surfaceId: 's', expectedRevision: 0, operations: [{ op: 'replace', nodeId: 'bad', node: { id: 'bad', type: 'button', props: { label: 'Fixed' }, text: 'Fix' } }] },
    }),
  });
  assert.equal(repaired.ok, true, JSON.stringify(repaired.diagnostics));
});

test('inherited ancestor label is validated against the child label schema and cache respects ancestor label changes', () => {
  const catalog = createCatalog({
    id: 'inherit-label', version: '1',
    components: {
      panel: { tag: 'section', properties: { label: { type: 'string', maxLength: 64 } }, children: true, accessibleName: { required: false, properties: ['label'] } },
      chart: { tag: 'div', properties: { label: { type: 'string', maxLength: 10 } }, accessibleName: { required: true, properties: ['label'], fromAncestor: ['panel'] } },
    },
  });
  const child: LyraGenNode = Object.freeze({ id: 'c', type: 'chart', props: Object.freeze({}) });
  const cache = new ViewValidationCache();
  const shortPanel = wrap(catalog, { id: 'p', type: 'panel', props: { label: 'Short' }, children: [child] }, 0);
  assert.equal(validateCanonicalView(shortPanel, catalog, {}, cache).ok, true);
  const longPanel = wrap(catalog, { id: 'p', type: 'panel', props: { label: 'A title that exceeds ten chars' }, children: [child] }, 1);
  const longResult = validateCanonicalView(longPanel, catalog, {}, cache);
  assert.equal(longResult.ok, false);
  assert.ok(longResult.diagnostics.some(d => d.code === 'a11y.invalid'));
  const explicitChild = wrap(catalog, { id: 'p', type: 'panel', props: { label: 'A title that exceeds ten chars' }, children: [{ id: 'c', type: 'chart', props: { label: 'Own label' } }] }, 2);
  assert.equal(validateCanonicalView(explicitChild, catalog, {}, cache).ok, true);
});

test('isolation refuses dropping a binding owner whose state is read by a surviving sibling', () => {
  const catalog = createCatalog({
    id: 'iso-owner', version: '1',
    components: {
      stack: { tag: 'div', properties: {}, children: true },
      input: { tag: 'input', properties: { label: { type: 'string' }, value: { type: 'string' }, extra: { type: 'string' } }, accessibleName: { required: true, properties: ['label'] }, bindings: { value: { event: 'input', property: 'value' } } },
      display: { tag: 'p', properties: { value: { type: 'string' }, disabled: { type: 'boolean' } }, text: true },
      list: { tag: 'div', properties: {}, children: true },
    },
    queries: { fetch: { params: { type: 'object', properties: { q: { type: 'string' } }, additionalProperties: false } } },
  });
  const brokenOwner: LyraGenNode = { id: 'owner', type: 'input', props: { label: 'Filter', value: 'a', bogus: 1 } as unknown as Record<string, JsonValue>, bindings: { value: '/filter' } };

  const cases: readonly [string, LyraGenNode][] = [
    ['reads', { id: 'r', type: 'display', text: 'x', reads: { value: '/filter' } }],
    ['paramReads', { id: 'q', type: 'display', text: 'x', dataQuery: { name: 'fetch', paramReads: { q: '/filter' } } }],
    ['visible', { id: 'v', type: 'display', text: 'x', visible: { source: 'state', pointer: '/filter', op: 'truthy' } }],
    ['checks', { id: 'c', type: 'display', text: 'x', checks: [{ source: 'state', pointer: '/filter', op: 'truthy' }] }],
    ['computes', { id: 'm', type: 'display', text: 'x', computes: { value: { fn: 'formatNumber', arg: { source: 'state', pointer: '/filter' } } } }],
    ['computes-array', { id: 'ma', type: 'display', text: 'x', computes: { value: { fn: 'sum', arg: [{ source: 'state', pointer: '/filter' }, { value: 1 }] } } }],
    ['repeat', { id: 'rep', type: 'list', repeat: { items: '/filter', key: '/id', from: 'state' }, children: [{ id: 'it', type: 'display', text: 'row' }] }],
  ];
  for (const [name, reader] of cases) {
    const res = validateView(wrap(catalog, { id: 'root', type: 'stack', children: [brokenOwner, reader] }), catalog, { recovery: 'isolate' });
    assert.equal(res.ok, false, `expected boundary rejection when surviving sibling references binding via ${name}`);
  }

  // When the reader is inside the same contained subtree (or absent), isolation succeeds.
  const isolatedPair = validateView(wrap(catalog, {
    id: 'root', type: 'stack', children: [
      { id: 'keep', type: 'display', text: 'kept' },
      { id: 'box', type: 'stack', props: { bogus: 1 } as unknown as Record<string, JsonValue>, children: [
        { id: 'o', type: 'input', props: { label: 'In', value: 'a' }, bindings: { value: '/local' } },
        { id: 'r', type: 'display', text: 'x', reads: { value: '/local' } },
      ] },
    ],
  }), catalog, { recovery: 'isolate' });
  assert.equal(isolatedPair.ok, true);
  assert.deepEqual(isolatedPair.isolated?.map(item => item.nodeId), ['box']);
});

test('itemReads and computes reject conflicts with bindings, reads, liveReads and itemReads', () => {
  const catalog = createCatalog({
    id: 'conflicts', version: '1',
    components: {
      stack: { tag: 'div', properties: {}, children: true },
      input: { tag: 'input', properties: { label: { type: 'string' }, value: { type: 'string' } }, accessibleName: { required: true, properties: ['label'] }, bindings: { value: { event: 'input', property: 'value' } } },
    },
  });
  const owner: LyraGenNode = { id: 'o', type: 'input', props: { label: 'Own', value: 'x' }, bindings: { value: '/v' } };
  const inRepeat = (tpl: LyraGenNode) => wrap(catalog, {
    id: 'root', type: 'stack', children: [owner, { id: 'rep', type: 'stack', repeat: { items: '/rows', key: '/id' }, children: [tpl] }],
  });

  const itemVsBind = validateView(inRepeat({ id: 't', type: 'input', props: { label: 'L' }, bindings: { value: '/b' }, itemReads: { value: '/v' } }), catalog);
  assert.ok(!itemVsBind.ok && itemVsBind.diagnostics.some(d => d.code === 'item.conflict'));
  const itemVsRead = validateView(inRepeat({ id: 't', type: 'input', props: { label: 'L' }, reads: { value: '/v' }, itemReads: { value: '/v' } }), catalog);
  assert.ok(!itemVsRead.ok && itemVsRead.diagnostics.some(d => d.code === 'item.conflict'));
  const itemVsLive = validateView(inRepeat({ id: 't', type: 'input', props: { label: 'L' }, liveReads: { value: '/v' }, itemReads: { value: '/v' } }), catalog);
  assert.ok(!itemVsLive.ok && itemVsLive.diagnostics.some(d => d.code === 'item.conflict'));

  const comp = { value: { fn: 'formatNumber', arg: { source: 'live' as const, pointer: '/n' } } };
  for (const extra of [{ bindings: { value: '/b' } }, { reads: { value: '/v' } }, { liveReads: { value: '/v' } }, { itemReads: { value: '/v' } }]) {
    const res = validateView(inRepeat({ id: 't', type: 'input', props: { label: 'L' }, ...extra, computes: comp }), catalog);
    assert.ok(!res.ok && res.diagnostics.some(d => d.code === 'compute.conflict'), JSON.stringify(extra));
    const iso = validateView(inRepeat({ id: 't', type: 'input', props: { label: 'L' }, ...extra, computes: comp }), catalog, { recovery: 'isolate' });
    assert.equal(iso.ok, true);
  }
});

test('a11y.hidden is stripped from expanded focusable tags and from component.expand output', () => {
  const catalog = createCatalog({
    id: 'focus-tags', version: '1',
    components: {
      stack: { tag: 'div', properties: {}, children: true },
      chart: { tag: 'lr-lite-chart', properties: { label: { type: 'string' } }, accessibleName: { required: true, properties: ['label'] } },
      media: { tag: 'lr-media-card', properties: { alt: { type: 'string' } }, accessibleName: { required: true, properties: ['alt'] } },
      bar: { tag: 'lr-bar-list', properties: { label: { type: 'string' } }, accessibleName: { required: true, properties: ['label'] } },
      btn: { tag: 'button', properties: {}, text: true },
      'wrap-block': {
        tag: 'div', properties: {},
        expand: node => ({ id: node.id, type: 'stack', ...(node.a11y ? { a11y: node.a11y } : {}), children: [{ id: `${node.id}--0`, type: 'btn', text: 'Act' }] }),
      },
    },
  });
  for (const [id, type, props] of [
    ['c', 'chart', { label: 'Sales' }],
    ['m', 'media', { alt: 'Diagram' }],
    ['b', 'bar', { label: 'Ranks' }],
  ] as const) {
    const res = ok(validateView(wrap(catalog, { id: 'root', type: 'stack', children: [{ id, type, props, a11y: { hidden: true } }] }), catalog));
    assert.equal(res.root.children?.[0]?.a11y?.hidden, undefined, type);
  }
  const expanded = validateView(wrap(catalog, { id: 'root', type: 'stack', children: [{ id: 'blk', type: 'wrap-block', a11y: { hidden: true } }] }), catalog);
  assert.equal(expanded.ok, true);
  assert.ok(expanded.diagnostics.some(d => d.code === 'a11y.hidden-focus' && d.severity === 'warning'));
  assert.equal(expanded.ok && expanded.value.root.children?.[0]?.a11y?.hidden, undefined);
});

test('expandable blocks carry a11y and checks and reject unsupported directives', () => {
  const catalog = createCatalog({
    ...answerBlocksCatalog(initialCatalog),
    queries: { q: { params: { type: 'object', properties: {}, additionalProperties: false } } },
  });
  const valid = ok(validateView(wrap(catalog, {
    id: 'root', type: 'stack', children: [
      { id: 'ok', type: 'input', props: { label: 'Flag', value: 'yes' }, bindings: { value: '/flag' } },
      {
        id: 'kpis', type: 'kpi-row',
        a11y: { description: 'Key metrics' },
        checks: [{ source: 'state', pointer: '/flag', op: 'truthy' }],
        props: { items: [{ label: 'Revenue', value: '1M' }] },
      },
    ],
  }), catalog));
  const expanded = valid.root.children![1]!;
  assert.equal(expanded.a11y?.description, 'Key metrics');
  assert.equal(expanded.checks?.length, 1);

  const unsupported: readonly [string, Partial<LyraGenNode>][] = [
    ['reads', { reads: { items: '/flag' } }],
    ['liveReads', { liveReads: { items: '/items' } }],
    ['dataQuery', { dataQuery: { name: 'q' } }],
    ['itemReads', { itemReads: { items: '/items' } }],
    ['computes', { computes: { items: { fn: 'count', arg: { source: 'live', pointer: '/items' } } } }],
  ];
  for (const [label, extra] of unsupported) {
    const view = wrap(catalog, {
      id: 'root', type: 'stack', children: [
        { id: 'ok', type: 'input', props: { label: 'Flag', value: 'yes' }, bindings: { value: '/flag' } },
        { id: 'kpis', type: 'kpi-row', props: { items: [{ label: 'Revenue', value: '1M' }] }, ...extra },
      ],
    });
    const strict = validateView(view, catalog);
    assert.equal(strict.ok, false, label);
    assert.ok(strict.diagnostics.some(d => d.code === 'block.invalid'), `${label}: ${JSON.stringify(strict.diagnostics)}`);
    const isolated = validateView(view, catalog, { recovery: 'isolate' });
    assert.equal(isolated.ok, true, label);
    assert.deepEqual(isolated.isolated?.map(i => i.nodeId), ['kpis']);
  }
});

test('summarizeFailureCategories maps all validation, lines and lifecycle diagnostic prefixes', () => {
  const check = (code: string, expected: string): void => {
    const categories = summarizeFailureCategories([{ code, path: '', message: 'm', severity: 'error' }]);
    assert.equal(categories[0], expected, `${code} -> ${expected}`);
  };
  for (const code of ['read.unowned', 'live.invalid', 'query.unknown', 'repeat.template', 'item.conflict', 'condition.invalid', 'compute.conflict', 'block.invalid', 'isolation.limit', 'tool-input.invalid', 'model-context.limit', 'export.rejected', 'lines.encode.invalid']) {
    check(code, 'validation');
  }
  check('lines.limit-bytes', 'budget');
  check('lines.duplicate-id', 'identity');
  check('lines.id', 'identity');
  check('lines.id-required', 'identity');
  check('lines.unsafe-key', 'security');
  check('lines.catalog-mismatch', 'catalog');
  check('lines.unknown-type', 'catalog');
  check('lines.cancelled', 'lifecycle');
  check('lines.closed', 'lifecycle');
  check('lines.syntax', 'syntax');
});

test('expandTemplate scopes state pointers inside visible, checks and computes while preserving live and item refs', () => {
  const catalog = createCatalog({
    id: 'tpl', version: '1',
    components: {
      stack: { tag: 'div', properties: {}, children: true },
      row: { tag: 'div', properties: {}, children: true },
      toggle: { tag: 'input', properties: { label: { type: 'string' }, value: { type: 'number' } }, accessibleName: { required: true, properties: ['label'] }, bindings: { value: { event: 'input', property: 'value' } } },
      note: { tag: 'p', properties: { value: { type: 'string' }, disabled: { type: 'boolean' } }, text: true },
    },
  });
  const expanded = ok(expandTemplate({
    id: 'board',
    key: '/id',
    root: {
      id: 'item', type: 'row', children: [
        { id: 'amt', type: 'toggle', props: { label: 'Amount', value: 2 }, bindings: { value: '/amount' } },
        {
          id: 'out', type: 'note', text: 'info',
          visible: { source: 'state', pointer: '/amount', op: 'gt', value: 0 },
          checks: [
            { source: 'state', pointer: '/amount', op: 'lte', value: 100 },
            { source: 'live', pointer: '/globalFlag', op: 'truthy' },
          ],
          computes: {
            value: { fn: 'sum', arg: [{ source: 'state', pointer: '/amount' }, { source: 'live', pointer: '/offset' }, { value: 5 }] },
          },
        },
        {
          id: 'single', type: 'note', text: 'fmt',
          computes: { value: { fn: 'formatNumber', arg: { source: 'state', pointer: '/amount' } } },
        },
      ],
    },
  }, [{ id: 'a' }, { id: 'b' }], catalog));

  const first = expanded.nodes[0]!;
  const expectedAmount = first.children![0]!.bindings!['value']!;
  assert.ok(expectedAmount.endsWith('/amount'));
  const out = first.children![1]!;
  const single = first.children![2]!;
  assert.equal(out.visible?.pointer, expectedAmount);
  assert.equal(out.checks?.[0]?.pointer, expectedAmount);
  assert.equal(out.checks?.[1]?.pointer, '/globalFlag');
  const args = out.computes?.['value']?.arg as unknown as readonly Record<string, unknown>[];
  assert.equal(args[0]?.['pointer'], expectedAmount);
  assert.equal(args[1]?.['pointer'], '/offset');
  assert.equal(args[2]?.['value'], 5);
  assert.equal((single.computes?.['value']?.arg as unknown as Record<string, unknown>)['pointer'], expectedAmount);
  assert.equal(validateView(wrap(catalog, { id: 'root', type: 'stack', children: [...expanded.nodes] }), catalog).ok, true);

  // Invalid state pointer inside visible fails cleanly.
  const bad = expandTemplate({
    id: 'bad',
    key: '/id',
    root: { id: 'n', type: 'note', text: 'x', visible: { source: 'state', pointer: '/__proto__', op: 'truthy' } },
  }, [{ id: 'a' }], catalog);
  assert.equal(bad.ok, false);
});

test('scripted conversation preserves isolated view markers across patches and revision jumps', async () => {
  const catalog = createCatalog({
    id: 'scripted-iso', version: '1',
    components: {
      stack: { tag: 'div', properties: {}, children: true },
      text: { tag: 'p', properties: { tone: { type: 'string', enum: ['a', 'b'] } }, text: true },
    },
  });
  let stepCalls = 0;
  let failOnce = false;
  const conversation = createScriptedConversation({
    catalog,
    surfaceId: 'chat',
    validation: { recovery: 'isolate' },
    tree: {
      start: 's1',
      steps: {
        s1: { id: 's1', choices: [{ id: 'c1', next: 's2' }, { id: 'c2', next: 's3' }] },
        s2: { id: 's2', choices: [{ id: 'c3', next: 's3' }, { id: 'c4', next: 's4' }] },
        s3: { id: 's3', choices: [] },
        s4: { id: 's4', choices: [] },
      },
    },
    buildStep: async (path, _controls, context) => {
      stepCalls++;
      if (failOnce) { failOnce = false; throw new Error('Transient failure'); }
      if (!context.previous) {
        return {
          root: {
            id: 'root', type: 'stack', children: [
              { id: 'good', type: 'text', text: 'Hello' },
              { id: 'bad', type: 'text', props: { tone: 'invalid' }, text: 'Bad' },
            ],
          },
        };
      }
      return { operations: [{ op: 'replace', nodeId: 'good', node: { id: 'good', type: 'text', text: `Step ${path.step} #${stepCalls}` } }] };
    },
  });
  conversation.restart();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(conversation.snapshot.status, 'ready');
  assert.equal(conversation.snapshot.document?.root.children?.[1]?.type, 'lyra-gen:isolated');

  // Direct next-revision patch over an isolated view keeps isolated marker valid.
  conversation.choose('c1');
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(conversation.snapshot.status, 'ready');
  assert.equal(conversation.snapshot.document?.root.children?.[1]?.type, 'lyra-gen:isolated');

  // Failed attempt advances nextRevision so retry produces revision > previous.revision + 1.
  failOnce = true;
  conversation.choose('c3');
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(conversation.snapshot.status, 'error');
  conversation.retry();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(conversation.snapshot.status, 'ready');
  assert.equal(conversation.snapshot.document?.root.children?.[1]?.type, 'lyra-gen:isolated');
});

test('DashboardStore handles multi-revision history whose combined size exceeds 4 MB while rejecting malformed envelopes', async () => {
  const catalog = createCatalog({
    id: 'store-big', version: '1',
    components: {
      stack: { tag: 'div', properties: {}, children: true },
      note: { tag: 'p', properties: { body: { type: 'string', maxLength: 60_000 } }, text: true },
    },
  });
  const makeDef = (revision: number): DashboardDefinition => ({
    format: 'lyra-dashboard',
    version: 1,
    title: `Big ${revision}`,
    view: wrap(catalog, {
      id: 'root', type: 'stack',
      children: Array.from({ length: 20 }, (_, idx) => ({
        id: `n-${idx}`, type: 'note', text: `rev ${revision}`, props: { body: `${revision}-${'x'.repeat(45_000)}` },
      })),
    }, revision, 'big-dash'),
    dataSources: [],
  });
  const records = new Map<string, DashboardRecord>();
  let seq = 0;
  const adapter: DashboardHostAdapter = {
    async read(_ctx, id) { return records.get(id); },
    async list() { return { records: [...records.values()] }; },
    async compareAndSwap(_ctx, id, expected, next) {
      if ((records.get(id)?.metadata.revision ?? null) !== expected) return { ok: false };
      if (next) records.set(id, next); else records.delete(id);
      return { ok: true };
    },
    async readInstance() { return undefined; },
    async compareAndSwapInstance() { return { ok: true }; },
  };
  const ctx: DashboardContext = { actorId: 'u1', tenantId: 't1', workspaceId: 'w1' };
  const store = new DashboardStore({ adapter, catalog, authorize: () => true, createId: () => `doc-${++seq}` });
  const created = await store.create(ctx, makeDef(0));
  assert.equal(created.metadata.revision, 1);
  let rev = created.metadata.revision;
  for (let step = 1; step <= 5; step++) {
    const updated = await store.update(ctx, created.metadata.id, rev, makeDef(step));
    rev = updated.metadata.revision;
  }
  const published = await store.publish(ctx, created.metadata.id, rev);
  assert.equal(published.metadata.publishedRevision, published.metadata.revision);
  const hist = await store.history(ctx, created.metadata.id);
  assert.equal(hist.length, 7);
  assert.equal((await store.read(ctx, created.metadata.id)).metadata.revision, published.metadata.revision);
  const rolled = await store.rollback(ctx, created.metadata.id, published.metadata.revision, published.metadata.publishedRevision!);
  assert.equal(rolled.metadata.revision, published.metadata.revision + 1);
  const forked = await store.fork(ctx, created.metadata.id);
  assert.notEqual(forked.metadata.id, created.metadata.id);
  const exported = await store.export(ctx, created.metadata.id);
  assert.equal(exported.format, 'lyra-dashboard');

  // Malformed record envelope rejected when an accessor exists on a history entry.
  const badRecord = structuredClone(records.get(created.metadata.id)!);
  Object.defineProperty(badRecord.history[0]!, 'trap', { enumerable: true, get: () => 1 });
  const badStore = new DashboardStore({
    adapter: { ...adapter, async read() { return badRecord; } },
    catalog,
    authorize: () => true,
    createId: () => 'bad',
  });
  await assert.rejects(() => badStore.read(ctx, created.metadata.id));
});

test('copyDashboardPanel prunes dangling visible, checks, computes, dataQuery.paramReads and repeat state references', () => {
  const catalog = createCatalog({
    id: 'copy-prune', version: '1',
    components: {
      stack: { tag: 'div', properties: {}, children: true },
      panel: { tag: 'section', properties: { label: { type: 'string' } }, children: true, accessibleName: { required: true, properties: ['label'] } },
      input: { tag: 'input', properties: { label: { type: 'string' }, value: { type: 'string' } }, accessibleName: { required: true, properties: ['label'] }, bindings: { value: { event: 'input', property: 'value' } } },
      note: { tag: 'p', properties: { value: { type: 'string' }, extra: { type: 'string' }, disabled: { type: 'boolean' } }, text: true },
    },
    queries: { stats: { params: { type: 'object', properties: { region: { type: 'string' }, local: { type: 'string' } }, additionalProperties: false } } },
  });
  const source = ok(validateView(wrap(catalog, {
    id: 'root', type: 'stack', children: [
      { id: 'ext', type: 'input', props: { label: 'Region', value: 'eu' }, bindings: { value: '/region' } },
      { id: 'extRows', type: 'input', props: { label: 'Rows', value: '[]' }, bindings: { value: '/rows' } },
      {
        id: 'panel', type: 'panel', props: { label: 'Metrics' }, children: [
          { id: 'local', type: 'input', props: { label: 'Local', value: 'ok' }, bindings: { value: '/local' } },
          {
            id: 'card', type: 'note', text: 'hi',
            visible: { source: 'state', pointer: '/region', op: 'truthy' },
            checks: [
              { source: 'state', pointer: '/region', op: 'equals', value: 'eu' },
              { source: 'state', pointer: '/local', op: 'truthy' },
            ],
            computes: {
              value: { fn: 'formatNumber', arg: { source: 'state', pointer: '/region' } },
              extra: { fn: 'formatNumber', arg: { source: 'state', pointer: '/local' } },
            },
            dataQuery: { name: 'stats', params: {}, paramReads: { region: '/region', local: '/local' } },
          },
          {
            id: 'rep', type: 'stack',
            repeat: { items: '/rows', key: '/id', from: 'state' },
            children: [{
              id: 'tpl', type: 'note', text: 'row',
              itemReads: { value: '/name' },
              visible: { source: 'item', pointer: '/active', op: 'truthy' },
              checks: [{ source: 'item', pointer: '/ok', op: 'truthy' }],
              computes: { extra: { fn: 'formatNumber', arg: { source: 'item', pointer: '/n' } } },
            }],
          },
        ],
      },
    ],
  }), catalog));

  const target = ok(validateView(wrap(catalog, { id: 'dest-root', type: 'stack', children: [] }, 0, 'dest'), catalog));
  const copied = ok(copyDashboardPanel(source, 'panel', target, { catalog, parentId: 'dest-root', newIdPrefix: 'cp' }));
  assert.equal(validateView(copied, catalog).ok, true);
  const copiedPanel = copied.root.children![0]!;
  const card = copiedPanel.children![1]!;
  assert.equal(card.visible, undefined);
  assert.equal(card.checks?.length, 1);
  assert.equal(card.checks?.[0]?.pointer, '/local');
  assert.equal(card.computes?.['value'], undefined);
  assert.ok(card.computes?.['extra']);
  assert.deepEqual(card.dataQuery?.paramReads, { local: '/local' });
  const rep = copiedPanel.children![2]!;
  assert.equal(rep.repeat, undefined);
  const tpl = rep.children![0]!;
  assert.equal(tpl.itemReads, undefined);
  assert.equal(tpl.visible, undefined);
  assert.equal(tpl.checks, undefined);
  assert.equal(tpl.computes, undefined);
});

test('evaluateModel synchronous abort inside provider produces no unhandled rejection', async () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown): void => { unhandled.push(reason); };
  process.on('unhandledRejection', onUnhandled);
  try {
    const controller = new AbortController();
    const result = await evaluateModel({
      model: { provider: 'test', id: 'm1', label: 'Opus' },
      prompt: 'Show a note',
      budget: { maxCalls: 1, timeoutMs: 1000, maxInputBytes: 4096, maxOutputBytes: 4096, maxTokens: 100, maxCostUsd: 1, maxCostUsdPerCall: 1 },
      signal: controller.signal,
      provider: async () => {
        controller.abort();
        return (async function* () { yield { text: 'unused' }; })();
      },
    });
    assert.equal(result.status, 'aborted');
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(unhandled, []);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('A2UI v1.0 and v0.9.1 reject deep pointers and bottom-up component chains exceeding maxDepth', () => {
  const viewCatalog = createCatalog({
    id: 'a2ui-depth', version: '1',
    components: {
      box: { tag: 'div', properties: { label: { type: 'string' } }, children: true },
    },
  });

  // v1.0 candidate processor
  const v1Cat = createA2uiV1Catalog(viewCatalog, { catalogId: 'cat-v1' });
  const v1 = new A2uiV1Processor({ viewCatalog, catalogs: [v1Cat], limits: { maxDepth: 3, maxBytes: 4096 } });
  assert.equal(v1.process({ version: '1.0', createSurface: { surfaceId: 's1', catalogId: 'cat-v1', dataModel: { keep: 'ok' } } }, { ownerId: 'o' }).ok, true);
  // Deep pointer rejected (> maxDepth 3)
  const deepV1 = v1.process({ version: '1.0', updateDataModel: { surfaceId: 's1', path: '/a/b/c/d', value: 1 } }, { ownerId: 'o' });
  assert.equal(deepV1.ok, false);
  // Structural sharing preserves untouched keys and ignores null delete on missing nested path
  assert.equal(v1.process({ version: '1.0', updateDataModel: { surfaceId: 's1', path: '/branch/x', value: 1 } }, { ownerId: 'o' }).ok, true);
  assert.equal(v1.process({ version: '1.0', updateDataModel: { surfaceId: 's1', path: '/missing/sub', value: null } }, { ownerId: 'o' }).ok, true);
  assert.deepEqual(v1.getSurface('s1')?.data, { keep: 'ok', branch: { x: 1 } });
  // Bottom-up component ordering cannot bypass maxDepth (4 edges > maxDepth 3)
  const bottomUpV1 = v1.process({
    version: '1.0',
    updateComponents: {
      surfaceId: 's1',
      components: [
        { id: 'c4', component: 'Box', label: 'leaf' },
        { id: 'c3', component: 'Box', children: ['c4'] },
        { id: 'c2', component: 'Box', children: ['c3'] },
        { id: 'c1', component: 'Box', children: ['c2'] },
        { id: 'root', component: 'Box', children: ['c1'] },
      ],
    },
  }, { ownerId: 'o' });
  assert.equal(bottomUpV1.ok, false);

  // v0.9.1 stable processor
  const v0Cat = createA2uiCatalog(viewCatalog, 'cat-v0');
  const v0 = new A2uiProcessor({ catalogs: [v0Cat], limits: { maxDepth: 3, maxBytes: 4096 } });
  assert.equal(v0.process({ version: 'v0.9.1', createSurface: { surfaceId: 's0', catalogId: 'cat-v0' } }, { ownerId: 'o' }).ok, true);
  const deepV0 = v0.process({ version: 'v0.9.1', updateDataModel: { surfaceId: 's0', path: '/a/b/c/d', value: 1 } }, { ownerId: 'o' });
  assert.equal(deepV0.ok, false);
  assert.equal(v0.process({ version: 'v0.9.1', updateDataModel: { surfaceId: 's0', path: '/branch/x', value: 1 } }, { ownerId: 'o' }).ok, true);
  assert.deepEqual(v0.getSurface('s0')?.data, { branch: { x: 1 } });
  const bottomUpV0 = v0.process({
    version: 'v0.9.1',
    updateComponents: {
      surfaceId: 's0',
      components: [
        { id: 'c4', component: 'box', label: 'leaf' },
        { id: 'c3', component: 'box', children: ['c4'] },
        { id: 'c2', component: 'box', children: ['c3'] },
        { id: 'c1', component: 'box', children: ['c2'] },
        { id: 'root', component: 'box', children: ['c1'] },
      ],
    },
  }, { ownerId: 'o' });
  assert.equal(bottomUpV0.ok, false);
});

test('applyJsonPatch subtracts removed and overwritten bytes in replace, remove, add and move', () => {
  const chunk = 'z'.repeat(900);
  const ops = Array.from({ length: 3 }, (_, i) => ({ op: 'replace' as const, path: '/data', value: `${i}-${'z'.repeat(898)}` }));
  const replaced = ok(applyJsonPatch({ data: chunk }, ops, { maxBytes: 3200 }));
  assert.equal((replaced as Record<string, string>)['data'], `2-${'z'.repeat(898)}`);

  const mid = 'm'.repeat(450);
  const removedAdded = ok(applyJsonPatch({ a: chunk }, [
    { op: 'remove', path: '/a' },
    { op: 'add', path: '/b', value: mid },
    { op: 'add', path: '/b', value: mid },
    { op: 'move', from: '/b', path: '/c' },
  ], { maxBytes: 1500 }));
  assert.deepEqual(removedAdded, { c: mid });

  const genuinelyTooBig = applyJsonPatch({ a: chunk }, [{ op: 'add', path: '/b', value: 'y'.repeat(900) }], { maxBytes: 1500 });
  assert.equal(genuinelyTooBig.ok, false);
  assert.equal(genuinelyTooBig.diagnostics[0]?.code, 'limit.bytes');
});

test('prototype-key lookups fail closed across content-policy, catalog-core, runtime, ag-ui and dashboard-plan', async () => {
  const plainCatalog = createCatalog({
    id: 'proto-check', version: '1',
    components: {
      stack: { tag: 'div', properties: {}, children: true },
      note: { tag: 'p', properties: { title: { type: 'string' } }, text: true },
    },
  });
  const protoSinks = Object.fromEntries([['toString', { kind: 'media' as const, origins: ['https://example.com'] }]]);
  assert.throws(() => assertComponentContentPolicy({ tag: 'img', properties: {}, urlSinks: protoSinks }), TypeError);
  assert.deepEqual(validateFieldPurpose({ id: 'n', type: 'toString' }, 's', plainCatalog), []);
  assert.throws(() => createCatalog({
    id: 'bad-series', version: '1',
    components: { chart: { tag: 'div', properties: {}, seriesKey: { property: 'toString', keep: false, collection: 'valueOf' } } },
  }), TypeError);
  const protoView: LyraGenView = { version: '1', catalog: { id: 'proto-check', version: '1' }, surfaceId: 's', revision: 0, root: { id: 'r', type: 'stack', children: [{ id: 'x', type: 'toString', dataQuery: { name: 'toString', params: {} } }] } };
  const plan = planDashboard(protoView, plainCatalog);
  assert.ok(plan.warnings.some(w => w.code === 'query.unknown'));
  assert.equal(createAction(wrap(plainCatalog, { id: 'r', type: 'note', text: 'x', action: { name: 'toString' } }), 'r', plainCatalog).ok, false);
  assert.equal(restoreSnapshot({ version: '1', view: wrap(plainCatalog, { id: 'r', type: 'note', text: 'x' }), state: { surfaceId: 's', revision: 0, values: { a: 1 }, dirty: [], owners: { '/a': { nodeId: 'r', property: 'toString', type: 'toString' } } } }, plainCatalog).ok, false);
  const dry = await dryRunDashboard(wrap(plainCatalog, { id: 'r', type: 'note', text: 'x' }), plainCatalog, { queryProvider: () => ({}) });
  assert.equal(dry.valid, true);
});

test('subsetCatalog enforces expandable block target dependencies', () => {
  const blocks = answerBlocksCatalog(initialCatalog);
  const missingKpi = subsetCatalog(blocks, ['stack', 'kpi-row']);
  assert.equal(missingKpi.ok, false);
  assert.equal(missingKpi.diagnostics[0]?.code, 'catalog.dependency');
  assert.equal(subsetCatalog(blocks, ['stack', 'kpi-row', 'row', 'stat']).ok, true);

  const missingComparison = subsetCatalog(blocks, ['stack', 'comparison']);
  assert.equal(missingComparison.ok, false);
  assert.equal(missingComparison.diagnostics[0]?.code, 'catalog.dependency');
  assert.equal(subsetCatalog(blocks, ['stack', 'comparison', 'table']).ok, true);

  const missingSteps = subsetCatalog(blocks, ['stack', 'steps']);
  assert.equal(missingSteps.ok, false);
  assert.equal(missingSteps.diagnostics[0]?.code, 'catalog.dependency');
  assert.equal(subsetCatalog(blocks, ['stack', 'steps', 'stepper']).ok, true);

  const custom = createCatalog({
    id: 'custom-exp', version: '1',
    components: {
      stack: { tag: 'div', properties: {}, children: true },
      leaf: { tag: 'p', properties: {}, text: true },
      macro: {
        tag: 'div', properties: {},
        expand: node => ({ id: node.id, type: 'leaf', text: 'expanded' }),
        examples: [{ id: 'ex', type: 'macro' }],
      },
    },
  });
  const missingCustom = subsetCatalog(custom, ['stack', 'macro']);
  assert.equal(missingCustom.ok, false);
  assert.equal(missingCustom.diagnostics[0]?.code, 'catalog.dependency');
  assert.equal(subsetCatalog(custom, ['stack', 'macro', 'leaf']).ok, true);
});

test('exportLyraTemplate merges defaults, hostOwned and a11y while rejecting visible, checks and computes', () => {
  const catalog = createCatalog({
    id: 'exp-full', version: '1',
    components: {
      stack: { tag: 'div', properties: {}, children: true },
      widget: {
        tag: 'lr-card',
        properties: { appearance: { type: 'string' }, label: { type: 'string' }, mode: { type: 'string' } },
        defaults: { appearance: 'outlined', mode: 'locked' },
        hostOwned: ['mode'],
        accessibleName: { required: true, properties: ['label'] },
      },
    },
  });
  const policy = {
    components: {
      stack: { tag: 'div', properties: [] },
      widget: { tag: 'lr-card', import: '@aceshooting/lyra-ui/components/lr-card.js', properties: ['appearance', 'label', 'mode'] },
    },
    allowProperty: () => true,
    allowText: () => true,
  };
  const exported = ok(exportLyraTemplate(wrap(catalog, {
    id: 'root', type: 'stack', children: [{
      id: 'w', type: 'widget',
      a11y: { label: 'Summary', description: 'Quarterly view', live: 'polite', hidden: true },
    }],
  }), catalog, policy));
  assert.ok(exported.code.includes('.appearance=${"outlined"}'));
  assert.ok(exported.code.includes('.mode=${"locked"}'));
  assert.ok(exported.code.includes('.label=${"Summary"}'));
  assert.ok(exported.code.includes('aria-description=${"Quarterly view"}'));
  assert.ok(exported.code.includes('aria-live="polite"'));
  assert.ok(exported.code.includes('aria-hidden="true"'));

  for (const extra of [
    { visible: { source: 'live' as const, pointer: '/x', op: 'truthy' as const } },
    { checks: [{ source: 'live' as const, pointer: '/x', op: 'truthy' as const }] },
    { computes: { label: { fn: 'formatNumber', arg: { source: 'live' as const, pointer: '/x' } } } },
  ]) {
    const rejected = exportLyraTemplate(wrap(catalog, {
      id: 'root', type: 'stack', children: [{ id: 'w', type: 'widget', props: { label: 'S' }, ...extra }],
    }), catalog, policy);
    assert.equal(rejected.ok, false);
    assert.equal(rejected.diagnostics[0]?.code, 'export.rejected');
  }
});

test('exportableNodes 2-arg overload, AI SDK frozen cache, single-pass repair and checkJsonBounds work', async () => {
  const dash = dashboardCatalog();
  const view = ok(validateView(wrap(dash, {
    id: 'root', type: 'stack', children: [
      { id: 's', type: 'stat', props: { label: 'Users', value: '42' } },
      { id: 't', type: 'table', props: { caption: 'Sales', columns: [{ key: 'c0', label: 'Item' }], rows: [{ c0: 'A' }] } },
    ],
  }), dash));
  const state = createSurfaceState(view);
  const source = { acceptedView: view, surfaceState: state };
  const filtered = exportableNodes(source, { excludeRoles: ['stat'] });
  assert.deepEqual(filtered.map(n => n.nodeId), ['t']);

  const bridge = new LyraGenAiSdkBridge({ messageId: 'm1', catalog: dash, dataNames: ['view'] });
  const first = bridge.resolve({ id: 'p1', type: 'data', name: 'view', state: 'complete', data: view });
  const second = bridge.resolve({ id: 'p1', type: 'data', name: 'view', state: 'complete', data: view });
  assert.equal(first?.status, 'ready');
  assert.equal(second?.document, first?.document);
  // Key-order equivalent clone also keeps previous retained document.
  const reordered = { root: view.root, revision: view.revision, surfaceId: view.surfaceId, catalog: view.catalog, version: view.version };
  const third = bridge.resolve({ id: 'p1', type: 'data', name: 'view', state: 'complete', data: reordered });
  assert.equal(third?.document, first?.document);

  // Repair session rejects bad envelopes on rejected boundary and repairs in one pass.
  const repairCat = createCatalog({ id: 'rep', version: '1', components: { text: { tag: 'p', properties: { label: { type: 'string' } }, text: true } } });
  const invalid = wrap(repairCat, { id: 't', type: 'text', props: { label: 7 as unknown as string }, text: 'hi' });
  const req = ok(createRepairRequest(invalid, ['t'], [{ code: 'schema.type', path: '/root/props/label', message: 'Expected string.', severity: 'error' }]));
  const badPatch = new LyraGenRepairSession(req).apply(invalid, { surfaceId: 'other', expectedRevision: 0, operations: [{ op: 'replace', nodeId: 't', node: { id: 't', type: 'text', props: { label: 'ok' }, text: 'hi' } }] }, repairCat, 1);
  assert.equal(badPatch.ok, false);
  const dupTarget = new LyraGenRepairSession(req).apply(invalid, { surfaceId: 's', expectedRevision: 0, operations: [
    { op: 'replace', nodeId: 't', node: { id: 't', type: 'text', props: { label: 'ok' }, text: 'hi' } },
    { op: 'replace', nodeId: 't', node: { id: 't', type: 'text', props: { label: 'ok2' }, text: 'hi' } },
  ] }, repairCat, 1);
  assert.equal(dupTarget.ok, false);
  const goodRepair = ok(new LyraGenRepairSession(req).apply(invalid, { surfaceId: 's', expectedRevision: 0, operations: [{ op: 'replace', nodeId: 't', node: { id: 't', type: 'text', props: { label: 'ok' }, text: 'hi' } }] }, repairCat, 1));
  assert.equal(goodRepair.revision, 1);

  // checkJsonBounds checks string length, array length, object keys, depth, nodes and bytes without copying.
  const tight = resolveLimitValues({ maxBytes: 40, maxDepth: 2, maxNodes: 4, maxStringLength: 4, maxArrayLength: 2, maxObjectKeys: 2 });
  assert.equal(checkJsonBounds({ a: 'ok' }, tight), undefined);
  assert.equal(checkJsonBounds({ a: 'toolong' }, tight)?.code, 'limit.string');
  assert.equal(checkJsonBounds([1, 2, 3], tight)?.code, 'limit.array');
  assert.equal(checkJsonBounds({ a: 1, b: 2, c: 3 }, tight)?.code, 'limit.keys');
  assert.equal(checkJsonBounds({ a: { b: { c: 1 } } }, tight)?.code, 'limit.depth');
  assert.equal(checkJsonBounds([1, [2, [3]]], resolveLimitValues({ maxDepth: 10, maxNodes: 4 }))?.code, 'limit.nodes');
  assert.equal(checkJsonBounds({ a: '1234', b: '5678' }, resolveLimitValues({ maxBytes: 10 }))?.code, 'limit.bytes');
});
