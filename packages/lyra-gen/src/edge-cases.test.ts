import assert from 'node:assert/strict';
import test from 'node:test';
import { createA2uiCatalog, A2uiProcessor } from './adapters/a2ui.js';
import { snapshotA2uiData } from './adapters/a2ui-state.js';
import { createA2uiV1Catalog, A2uiV1Processor } from './adapters/a2ui-v1.js';
import { createAgUiViewReducer } from './adapters/ag-ui.js';
import { applyJsonPatch, jsonPatchToScopedPatch } from './adapters/json-patch.js';
import { emitMarkup } from './authoring.js';
import { createCatalog, initialCatalog } from './catalog.js';
import { formatTableValue } from './catalogs/formatting.js';
import { numberFormatter } from './catalogs/number-format.js';
import { createChatStream } from './chat.js';
import { isReviewedUrl } from './content-policy.js';
import { viewToChart, viewToTable } from './converters.js';
import { validateDashboardInput } from './dashboard-input.js';
import { dryRunDashboard } from './dashboard-plan.js';
import { exportPrintableHtml, exportableNodes } from './data-export.js';
import { createExampleAblation, exampleLibrary, exportExampleLibrary, selectExamples } from './examples.js';
import { createIslandParser } from './islands.js';
import { ViewValidationCache, knownValidEntries, validateCanonicalView, validatePatchedView } from './isolation.js';
import {
  checkJsonBounds,
  compiledSchemaEntries,
  firstMessage,
  resolveLimitValues,
  validateSchemaValue,
} from './json-admission.js';
import { createJsonViewStream } from './json-stream.js';
import { createLinesParser } from './lines.js';
import { liveDashboardCatalog } from './live-dashboard-catalog.js';
import { LiveValues } from './live-values.js';
import { createMockQueryProvider, mockLiveData } from './mock-data.js';
import { parseModelContext } from './model-context.js';
import { PartialViewTracker } from './partial-view.js';
import { createProgressiveMarkupParser } from './progressive.js';
import { formatRepairMessage } from './repair-message.js';
import { repairView } from './repair-workflow.js';
import { parseGeneratedSource, replayRecordedChunks } from './replay.js';
import { createSnapshot, createSurfaceState, restoreSnapshot } from './runtime.js';
import { renderGenSnapshot } from './ssr.js';
import type { JsonValue, LyraGenCatalog, LyraGenNode, LyraGenView } from './types.js';

const viewOf = (catalog: LyraGenCatalog, root: LyraGenNode, revision = 0, surfaceId = 'edge'): LyraGenView => ({
  version: '1',
  surfaceId,
  revision,
  catalog: { id: catalog.id, version: catalog.version },
  root,
});

test('examples: exportExampleLibrary returns authored JSON and budget/task rejections behave cleanly', () => {
  const exported = exportExampleLibrary();
  assert.deepEqual(exported, exampleLibrary);
  assert.equal(selectExamples(initialCatalog, 'unsupported' as never).ok, false);
  // Byte budget large enough for envelope (~130 bytes) but too small for any example drops candidates cleanly.
  const tight = selectExamples(initialCatalog, 'summary', { maxBytes: 180 });
  assert.equal(tight.ok, true);
  if (tight.ok) assert.equal(tight.value.artifact.examples.length, 0);
  // Ablation propagates budget failure from selectExamples (both without-examples and with-examples).
  assert.equal(createExampleAblation(initialCatalog, ['summary'], { maxBytes: 1 }).ok, false);
  assert.equal(createExampleAblation(initialCatalog, ['summary'], { maxExamples: -1 }).ok, false);
  assert.equal(createExampleAblation({ ...initialCatalog, version: 'other' }, ['summary']).ok, false);
});

test('isolation: knownValidEntries evicts past 8 limit combinations, rejects unusable catalogs, and enforces requireIntactSection', () => {
  assert.equal(knownValidEntries({}), 0);
  const base = viewOf(initialCatalog, { id: 'root', type: 'text', text: 'ok' }, 0);
  const next = Object.freeze(viewOf(initialCatalog, { id: 'root', type: 'text', text: 'next' }, 1));
  const first = validateCanonicalView(base, initialCatalog);
  assert.equal(first.ok, true);
  if (!first.ok) return;
  for (let i = 0; i < 10; i++) {
    const checked = validatePatchedView(next, first.value, initialCatalog, { limits: { maxBytes: 10_000 + i } });
    assert.equal(checked.ok, true);
  }
  assert.equal(knownValidEntries(next), 8);

  // Unusable catalog rejects immediately.
  assert.equal(validateCanonicalView(base, null as unknown as LyraGenCatalog).ok, false);

  // ViewValidationCache replays binding conflict when a cached subtree at the same path collides with a newly added binding.
  const cache = new ViewValidationCache();
  const fieldA: LyraGenNode = { id: 'a', type: 'input', props: { label: 'A' }, bindings: { value: '/x' } };
  const filler: LyraGenNode = { id: 't', type: 'text', text: 'Filler' };
  const v1 = viewOf(initialCatalog, { id: 'root', type: 'stack', children: [filler, fieldA] });
  assert.equal(validateCanonicalView(v1, initialCatalog, {}, v1, cache).ok, true);
  const fieldB: LyraGenNode = { id: 'b', type: 'input', props: { label: 'B' }, bindings: { value: '/x' } };
  const v2 = viewOf(initialCatalog, { id: 'root', type: 'stack', children: [fieldB, fieldA] });
  const conflict = validateCanonicalView(v2, initialCatalog, {}, v2, cache);
  assert.equal(conflict.ok, false);

  // requireIntactSection succeeds when one top-level section is intact and fails when all top-level sections have defects.
  const mixed = viewOf(initialCatalog, {
    id: 'root',
    type: 'stack',
    children: [
      { id: 'sec1', type: 'stack', children: [{ id: 'bad', type: 'missing-role' }] },
      { id: 'sec2', type: 'text', text: 'Intact section' },
    ],
  });
  const okIso = validateCanonicalView(mixed, initialCatalog, { recovery: 'isolate', requireIntactSection: true });
  assert.equal(okIso.ok, true);
  const allBad = viewOf(initialCatalog, {
    id: 'root',
    type: 'stack',
    children: [
      { id: 'sec1', type: 'stack', children: [{ id: 'bad1', type: 'missing-role' }] },
      { id: 'bad2', type: 'missing-role' },
    ],
  });
  const failIso = validateCanonicalView(allBad, initialCatalog, { recovery: 'isolate', requireIntactSection: true });
  assert.equal(failIso.ok, false);
  if (!failIso.ok) assert.ok(failIso.diagnostics.some(d => d.code === 'isolation.no-intact-section'));
});

test('ssr: rejects named slots and invalid table formats, and renders textarea, select option text, typed input, and a11y form', () => {
  // Named slot on root rejected during validation.
  const slotted = viewOf(initialCatalog, { id: 'root', type: 'text', text: 'hi', slot: 'header' });
  const slotResult = renderGenSnapshot(createSnapshot(slotted), initialCatalog);
  assert.equal(slotResult.ok, false);
  if (!slotResult.ok) assert.equal(slotResult.diagnostics[0]?.code, 'node.slot');

  // Table with valid currency column format renders with locale, while contradictory currency format is rejected.
  const goodTable = viewOf(initialCatalog, {
    id: 'root',
    type: 'table',
    props: {
      caption: 'Revenue',
      columns: [{ key: 'c0', label: 'Amount', format: { kind: 'number', style: 'currency', currency: 'USD' } }],
      rows: [{ c0: 10 }],
    },
  });
  assert.equal(renderGenSnapshot(createSnapshot(goodTable), initialCatalog, { locale: 'en' }).ok, true);
  assert.equal(renderGenSnapshot(createSnapshot(goodTable), initialCatalog).ok, false);
  const badTable = viewOf(initialCatalog, {
    id: 'root',
    type: 'table',
    props: {
      caption: 'Revenue',
      columns: [{ key: 'c0', label: 'Amount', format: { kind: 'number', style: 'currency' } }],
      rows: [{ c0: 10 }],
    },
  });
  assert.equal(renderGenSnapshot(createSnapshot(badTable), initialCatalog, { locale: 'en' }).ok, false);

  // Form with a11y.label, required textarea, select option falling back to text & unselected placeholder, typed input, and unlabeled form.
  const richForm = viewOf(initialCatalog, {
    id: 'root',
    type: 'form',
    a11y: { label: 'Feedback form' },
    children: [
      { id: 'ta', type: 'textarea', props: { label: 'Notes', required: true, value: 'Hi' } },
      { id: 'ta2', type: 'textarea', props: { label: 'Optional', required: false, value: '' } },
      {
        id: 'sel',
        type: 'select',
        props: { label: 'Tier', value: 'pro' },
        children: [{ id: 'opt1', type: 'option', props: { value: 'pro' }, text: 'Pro plan' }],
      },
      {
        id: 'sel2',
        type: 'select',
        props: { label: 'Region', placeholder: 'Pick one', value: '' },
        children: [{ id: 'opt2', type: 'option', props: { value: 'eu', label: 'EU' } }],
      },
      { id: 'email', type: 'input', props: { label: 'Email', type: 'email', value: 'a@example.com' } },
      { id: 'plain', type: 'input', props: { label: 'Plain', value: 'x' } },
      { id: 'a11y-only', type: 'input', a11y: { label: 'Keyword' }, props: { value: 'go' } },
    ],
  });
  const rendered = renderGenSnapshot(createSnapshot(richForm), initialCatalog);
  assert.equal(rendered.ok, true);
  // An unnamed form fails a11y validation cleanly.
  const unnamedForm = viewOf(initialCatalog, { id: 'root', type: 'form', children: [{ id: 'txt', type: 'text', text: 'x' }] });
  assert.equal(renderGenSnapshot(createSnapshot(unnamedForm), initialCatalog).ok, false);
});

test('mock-data: array pointers and delayed/aborted query providers behave safely', async () => {
  const customCatalog = createCatalog({
    id: 'mock-arr',
    version: '1',
    components: {
      box: { tag: 'div', properties: { title: { type: 'string' }, tag: { type: 'string' } } },
    },
    queries: {
      q1: { params: { type: 'object', properties: {} }, result: { type: 'object', properties: { n: { type: 'number' } } } },
    },
  });
  const view = viewOf(customCatalog, {
    id: 'root',
    type: 'box',
    liveReads: { title: '/0/title', tag: '/0/nested/0' },
  });
  const live = mockLiveData(view, customCatalog);
  assert.ok(Array.isArray(live));
  // Unsafe pointer segment (__proto__) and out-of-range array indices are ignored safely by writeAt.
  const unsafeView = viewOf(customCatalog, { id: 'root', type: 'box', liveReads: { title: '/__proto__/x' } });
  assert.deepEqual(mockLiveData(unsafeView, customCatalog), {});
  const oobArrayView = viewOf(customCatalog, { id: 'root', type: 'box', liveReads: { title: '/0/title', tag: '/999/title' } });
  assert.ok(Array.isArray(mockLiveData(oobArrayView, customCatalog)));
  const appendArrayView = viewOf(customCatalog, { id: 'root', type: 'box', liveReads: { title: '/0/title', tag: '/-/title' } });
  assert.ok(Array.isArray(mockLiveData(appendArrayView, customCatalog)));

  // Provider delay completing normally cleans up abort listener and rejects undeclared queries.
  const ac = new AbortController();
  const provider = createMockQueryProvider(customCatalog, { latencyMs: 5 });
  const ok = await provider({ name: 'q1', params: {}, signal: ac.signal });
  assert.equal(typeof ok, 'object');
  await assert.rejects(provider({ name: 'missing', params: {}, signal: ac.signal }), TypeError);

  // Zero-delay provider with an already-aborted signal still rejects with AbortError.
  const instantProvider = createMockQueryProvider(customCatalog, { latencyMs: 0 });
  const preAborted = new AbortController();
  preAborted.abort();
  await assert.rejects(instantProvider({ name: 'q1', params: {}, signal: preAborted.signal }), { name: 'AbortError' });

  // Aborting during latencyMs rejects with AbortError.
  const ac2 = new AbortController();
  const pending = provider({ name: 'q1', params: {}, signal: ac2.signal });
  ac2.abort();
  await assert.rejects(pending, { name: 'AbortError' });
});

test('repair-workflow: transport errors, non-replace patch ops, and post-repair state validation failures', async () => {
  const broken = viewOf(initialCatalog, {
    id: 'root',
    type: 'stack',
    children: [
      { id: 'ok-input', type: 'input', props: { label: 'Name', value: 'Alice' }, bindings: { value: '/name' } },
      { id: 'bad', type: 'input', props: { label: 123 as unknown as JsonValue } },
    ],
  });
  const state = createSurfaceState(broken);

  // 1) Transport throws synchronously -> repair.transport.
  const thrown = await repairView({
    getCurrent: () => ({ view: broken, generation: 1 }),
    catalog: initialCatalog,
    nodeIds: ['bad'],
    transport: () => { throw new Error('network down'); },
  });
  assert.equal(thrown.ok, false);
  if (!thrown.ok) assert.equal(thrown.diagnostics[0]?.code, 'repair.transport');

  // 2) Attempt 1 returns a replace patch that still leaves a repairable error -> attempt 2 runs and succeeds.
  let attempt = 0;
  const twoStep = await repairView({
    getCurrent: () => ({ view: broken, state, generation: 1 }),
    catalog: initialCatalog,
    nodeIds: ['bad'],
    transport: async () => {
      attempt++;
      if (attempt === 1) {
        return {
          tokensUsed: 10,
          patch: { surfaceId: 'edge', expectedRevision: 0, operations: [{ op: 'replace', nodeId: 'bad', node: { id: 'bad', type: 'input', props: { label: 456 as unknown as JsonValue } } }] },
        };
      }
      return {
        tokensUsed: 10,
        patch: { surfaceId: 'edge', expectedRevision: 0, operations: [{ op: 'replace', nodeId: 'bad', node: { id: 'bad', type: 'input', props: { label: 'Fixed' } } }] },
      };
    },
  });
  assert.equal(twoStep.ok, true);
  assert.equal(attempt, 2);

  // 3) Post-repair state fails restoreSnapshot schema check when bound value violates new repaired node schema.
  const badStateView = viewOf(initialCatalog, {
    id: 'root',
    type: 'stack',
    children: [
      { id: 'bad', type: 'input', props: { label: 123 as unknown as JsonValue }, bindings: { value: '/val' } },
    ],
  });
  const badNumericState = createSurfaceState(badStateView, { val: 999 });
  const schemaFail = await repairView({
    getCurrent: () => ({ view: badStateView, state: badNumericState, generation: 1 }),
    catalog: initialCatalog,
    nodeIds: ['bad'],
    transport: async () => ({
      tokensUsed: 5,
      patch: {
        surfaceId: 'edge',
        expectedRevision: 0,
        operations: [{ op: 'replace', nodeId: 'bad', node: { id: 'bad', type: 'input', props: { label: 'Fixed' }, bindings: { value: '/val' } } }],
      },
    }),
  });
  assert.equal(schemaFail.ok, false);
});

test('json-admission, converters, authoring, content-policy, formatting, repair-message, partial-view, replay', async () => {
  // json-admission
  assert.ok(resolveLimitValues(null as unknown as Record<string, number>).maxBytes > 0);
  assert.equal(firstMessage([], 'fallback'), 'fallback');
  assert.equal(compiledSchemaEntries({}), 0);
  assert.equal(validateSchemaValue('abc', { type: 'string', pattern: '^[0-9]+$' }, resolveLimitValues()).ok, false);
  const throwingProxy = new Proxy({}, { ownKeys() { throw new Error('hostile'); } });
  assert.equal(checkJsonBounds(throwingProxy as unknown as JsonValue, resolveLimitValues())?.code, 'json.unreadable');

  // converters invalid props
  assert.equal(viewToTable(viewOf(initialCatalog, { id: 't', type: 'table', props: { columns: 'bad' as unknown as JsonValue } })).ok, false);
  assert.equal(viewToChart(viewOf(initialCatalog, { id: 'c', type: 'chart', props: { datasets: 'bad' as unknown as JsonValue } })).ok, false);

  // authoring: valid markup syntax failing catalog validation
  const badMarkup = emitMarkup(viewOf(initialCatalog, { id: 'root', type: 'missing' }), initialCatalog);
  assert.equal(badMarkup.ok, false);

  // content-policy: rejects https URL with username or password credentials
  assert.equal(isReviewedUrl(`https://${'user'}:${'pass'}@example.com/file.png`), false);
  assert.equal(isReviewedUrl(`https://${'user'}@example.com/file.png`), false);
  assert.equal(isReviewedUrl(`https://:${'pass'}@example.com/file.png`), false);

  // formatting: invalid date string falls back cleanly
  assert.equal(formatTableValue('not-a-valid-date', { kind: 'date', timeZone: 'UTC' }, 'en'), 'not-a-valid-date');

  // repair-message: minimum maxCharacters (200) truncates cleanly when many diagnostics exceed budget
  const manyDiags = Array.from({ length: 6 }, (_, i) => ({
    code: 'props.invalid',
    path: `/root/children/${i}/props/label`,
    message: `Diagnostic error message number ${i} explaining why this property value is invalid.`,
    severity: 'error' as const,
  }));
  const truncated = formatRepairMessage(manyDiags, { maxCharacters: 200 });
  assert.ok(truncated.length <= 200);
  assert.ok(truncated.length > 0);

  // number-format: empty/underscore locale fallback
  const fmt = numberFormatter({ style: 'decimal' }, '   ');
  assert.equal(fmt(12), '12');

  // lines & progressive & live-values edge cases
  const lineParser = createLinesParser(initialCatalog, { surfaceId: 'ln', revision: 0, progressive: { minCodeUnits: 0 } });
  const badLine = lineParser.push(`lines/1 ${initialCatalog.id} ${initialCatalog.version}\ntext#root props={bad json}\n`);
  assert.equal(badLine.status, 'error');
  const emptyProg = createProgressiveMarkupParser({ catalog: initialCatalog, surfaceId: 'pr', revision: 0, allowedTags: Object.keys(initialCatalog.components), progressive: { minCodeUnits: 0 } });
  assert.equal(emptyProg.push('<text id="t">unclosed').partial, undefined);
  const liveValues = new LiveValues(() => false);
  const badRead = liveValues.accept('n1', 'label', { ok: false, diagnostics: [{ code: 'limit.bytes', path: '', message: 'too big', severity: 'error' }] }, { type: 'string' });
  assert.equal(badRead, undefined);

  // partial-view: offer with changed node type returns undefined
  const tracker = new PartialViewTracker(initialCatalog, { minCodeUnits: 0 });
  const vText = viewOf(initialCatalog, { id: 'root', type: 'text', text: 'a' });
  assert.notEqual(tracker.offer(vText, new Set(), 100), undefined);
  const vHeading = viewOf(initialCatalog, { id: 'root', type: 'heading', text: 'a' });
  assert.equal(tracker.offer(vHeading, new Set(), 200), undefined);

  // replay: mid-wait abort interrupts cleanly; incomplete markup returns diagnostics
  const ac = new AbortController();
  const seen: unknown[] = [];
  const rec = {
    version: '1',
    recordingKind: 'authored-synthetic',
    source: { kind: 'fixture', id: 'edge' },
    model: null,
    package: { name: '@aceshooting/lyra-gen', version: '2.5.0' },
    catalog: { id: initialCatalog.id, version: initialCatalog.version },
    format: 'json',
    text: '{}',
    chunks: [{ atMs: 50, text: '{}' }],
  };
  setTimeout(() => ac.abort(), 5);
  const replayResult = await replayRecordedChunks(rec, chunk => { seen.push(chunk); }, { signal: ac.signal });
  assert.equal(replayResult.ok, true);
  if (replayResult.ok) assert.equal(replayResult.value.status, 'interrupted');
  assert.equal(seen.length, 0);
  const incomplete = parseGeneratedSource('<text id="a"', 'markup', initialCatalog, { surfaceId: 's', revision: 0 });
  assert.equal(incomplete.ok, false);
});

test('dashboard-input, dashboard-plan, data-export, model-context, export, islands, json-stream, chat, adapters, runtime', async () => {
  // dashboard-input: revoked proxy input and valid non-isolated input
  const { proxy: revokedInput, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.equal(validateDashboardInput(liveDashboardCatalog, revokedInput, { surfaceId: 'd', revision: 0 }).ok, false);
  const validDash = validateDashboardInput(
    liveDashboardCatalog,
    { title: 'Ops', board: { id: 'board', type: 'board', children: [{ id: 'p', type: 'panel', props: { label: 'One' }, children: [{ id: 't', type: 'text', text: 'Ok' }] }] } },
    { surfaceId: 'd', revision: 0 },
  );
  assert.equal(validDash.ok, true);
  // maxLength: 0 rejects immediately as dashboard-input.too-large.
  const zeroMaxDash = validateDashboardInput(
    liveDashboardCatalog,
    { title: 'Ops', board: { id: 'board', type: 'board', children: [{ id: 'p', type: 'panel', props: { label: 'One' }, children: [{ id: 't', type: 'text', text: 'Ok' }] }] } },
    { surfaceId: 'd', revision: 0, maxLength: 0 },
  );
  assert.equal(zeroMaxDash.ok, false);
  // Wide panel on an unbalanced last row emits a plan warning mapped cleanly onto warnings[].
  const warnDash = validateDashboardInput(
    liveDashboardCatalog,
    {
      title: 'Ops',
      board: {
        id: 'board',
        type: 'board',
        children: [
          { id: 'p1', type: 'panel', props: { label: 'One', span: 'full' }, children: [{ id: 't1', type: 'text', text: 'A' }] },
          { id: 'p2', type: 'panel', props: { label: 'Two', span: 1 }, children: [{ id: 't2', type: 'text', text: 'B' }] },
        ],
      },
    },
    { surfaceId: 'd', revision: 0 },
  );
  assert.equal(warnDash.ok, true);
  if (warnDash.ok) assert.ok(warnDash.warnings.some(w => w.code === 'layout.last-row'));

  // dashboard-plan: liveValueState with undefined and throwing getter; dryRunDashboard with invalid query params
  const queryCatalog = createCatalog({
    id: 'dry-edge',
    version: '1',
    components: {
      panel: { tag: 'div', properties: { title: { type: 'string' }, value: { type: 'string' } } },
      input: { tag: 'input', properties: { value: { type: 'string' } }, bindings: { value: { event: 'input', property: 'value' } } },
      board: { tag: 'div', properties: {}, children: true },
    },
    queries: {
      metrics: {
        params: { type: 'object', properties: { filter: { type: 'string', minLength: 3 } }, required: ['filter'] },
      },
    },
  });
  const dryView = viewOf(queryCatalog, {
    id: 'board',
    type: 'board',
    children: [
      { id: 'f', type: 'input', props: { value: 'ab' }, bindings: { value: '/filter' } },
      { id: 'p1', type: 'panel', props: { title: 'P1' }, liveReads: { value: '/missing' } },
      { id: 'p2', type: 'panel', props: { title: 'P2' }, dataQuery: { name: 'metrics', paramReads: { filter: '/filter' } }, liveReads: { value: '/v' } },
    ],
  });
  const getterLive = {};
  Object.defineProperty(getterLive, 'missing', { get() { throw new Error('nope'); }, enumerable: true });
  const dry1 = await dryRunDashboard(dryView, queryCatalog, {
    liveData: getterLive as unknown as JsonValue,
    bindingState: { filter: 'ab' },
    queryProvider: async () => ({ v: 'ok' }),
  });
  assert.equal(dry1.valid, true);
  // Undefined live member, primitive traversal, and maxQueries: 0 are handled safely.
  const dry2 = await dryRunDashboard(dryView, queryCatalog, {
    liveData: { missing: undefined } as unknown as JsonValue,
    maxQueries: 0,
    queryProvider: async () => ({ v: 'ok' }),
  });
  assert.equal(dry2.valid, true);
  const nestedReadView = viewOf(queryCatalog, {
    id: 'board',
    type: 'board',
    children: [{ id: 'p1', type: 'panel', props: { title: 'P1' }, liveReads: { value: '/scalar/deep' } }],
  });
  const dry3 = await dryRunDashboard(nestedReadView, queryCatalog, {
    liveData: { scalar: 42 },
    queryProvider: async () => ({}),
  });
  assert.equal(dry3.valid, true);

  // data-export: punctuation-only caption, empty heading/markdown/code-block, plain text root, and print depth limit
  const unnamedTableView = viewOf(initialCatalog, {
    id: 'root',
    type: 'table',
    props: { caption: '!!!', columns: [{ key: 'c0', label: 'A' }], rows: [{ c0: 1 }] },
  });
  const nodes = exportableNodes(unnamedTableView);
  assert.equal(nodes.length, 1);
  const plainTextPrint = await exportPrintableHtml({ exportDisplayedView: () => viewOf(initialCatalog, { id: 'root', type: 'text', text: 'Solo line' }) });
  assert.equal(plainTextPrint.ok, true);
  const emptyPartsPrint = await exportPrintableHtml({
    exportDisplayedView: () => viewOf(initialCatalog, {
      id: 'root',
      type: 'stack',
      children: [
        { id: 'h', type: 'heading', text: '' },
        { id: 'empty-tbl', type: 'table', props: { caption: 'Empty', columns: [{ key: 'c0', label: 'A' }], rows: [] } },
        { id: 't', type: 'text', text: 'kept' },
      ],
    }),
  });
  assert.equal(emptyPartsPrint.ok, true);
  let deepNode: LyraGenNode = { id: 'leaf', type: 'text', text: 'deep' };
  for (let i = 0; i < 70; i++) deepNode = { id: `n${i}`, type: 'stack', children: [deepNode] };
  const deepView = viewOf(initialCatalog, deepNode);
  const printLimited = await exportPrintableHtml({ exportDisplayedView: () => deepView });
  assert.equal(printLimited.ok, false);

  // model-context: exceeds maxBytes
  const bigContext = parseModelContext({ surfaceId: 's', revision: 0, values: { text: 'x'.repeat(600) } }, { maxBytes: 512 });
  assert.equal(bigContext.ok, false);
  if (!bigContext.ok) assert.equal(bigContext.diagnostics[0]?.code, 'limit.bytes');

  // islands: streaming preview hitting a syntax error stops preview cleanly
  const islandParser = createIslandParser({
    catalog: initialCatalog,
    surfaceId: 'i',
    revision: 0,
    allowedTags: Object.keys(initialCatalog.components),
    progressive: { catalog: initialCatalog, minCodeUnits: 0 },
  });
  islandParser.push('```lyra\n<text id="a">ok</text><bad\u0000\n');
  const islandDone = islandParser.finish();
  assert.ok(islandDone.parts.length >= 1);

  // json-stream: invalid escape, unescaped control char, and already-terminal push
  const js1 = createJsonViewStream({ catalog: initialCatalog });
  assert.equal(js1.push('{"a":"\\q"}').status, 'error');
  assert.equal(js1.push('more').status, 'error');
  const js2 = createJsonViewStream({ catalog: initialCatalog });
  assert.equal(js2.push('{"a":"\x01"}').status, 'error');
  const js3 = createJsonViewStream({ catalog: initialCatalog });
  assert.equal(js3.push('{"a":"\\u123Z"}').status, 'error');

  // chat: finish completes stream even when a trailing fenced island is unclosed
  const chat = createChatStream({
    messageId: 'm1',
    catalog: initialCatalog,
    surfaceId: 'c',
    revision: 0,
    strings: { loading: 'Loading', incomplete: 'Incomplete', invalid: 'Invalid', sourceUnavailable: 'Unavailable' },
  });
  chat.push('```lyra\n<text id="t">ok</text>\n```\n```lyra\n<text id="bad"');
  const chatEnd = chat.finish();
  assert.equal(chatEnd.status, 'complete');

  // adapters/json-patch: array add/remove & duplicate node identity rejection
  const arrPatched = applyJsonPatch([1, 2], [{ op: 'add', path: '/1', value: 9 }, { op: 'remove', path: '/0' }]);
  assert.equal(arrPatched.ok, true);
  if (arrPatched.ok) assert.deepEqual(arrPatched.value, [9, 2]);
  const twoKids = viewOf(initialCatalog, {
    id: 'root',
    type: 'stack',
    children: [
      { id: 'c1', type: 'text', text: 'One' },
      { id: 'c2', type: 'text', text: 'Two' },
    ],
  });
  const dupPatch = jsonPatchToScopedPatch(twoKids, [{ op: 'copy', from: '/root/children/0', path: '/root/children/1' }]);
  assert.equal(dupPatch.ok, false);
  if (!dupPatch.ok) assert.equal(dupPatch.diagnostics[0]?.code, 'identity.conflict');

  // adapters/a2ui-state: checkJsonBounds limit failure
  const tooDeepA2ui = snapshotA2uiData({ a: { b: { c: { d: 1 } } } }, { maxDepth: 2 });
  assert.equal(tooDeepA2ui.ok, false);

  // adapters/a2ui & adapters/a2ui-v1: depth limits, pure local action edge cases, and validation paths
  const baseA2uiCat = createA2uiCatalog(initialCatalog);
  const a2uiCat = {
    ...baseA2uiCat,
    functions: {
      ...baseA2uiCat.functions,
      echo: {
        args: { value: { schema: { type: 'string' as const }, dynamic: true } },
        returnType: 'string' as const,
        evaluate: (args: Record<string, unknown>) => (args['value'] as string | undefined) ?? '',
      },
      failFn: {
        args: {},
        returnType: 'any' as const,
        evaluate: () => { throw new Error('boom'); },
      },
    },
  };
  const proc09 = new A2uiProcessor({ catalogs: [a2uiCat], limits: { maxDepth: 4 } });
  const badData = proc09.process(
    { version: 'v0.9.1', createSurface: { surfaceId: 's', catalogId: a2uiCat.id } },
    { ownerId: 'u1' },
  );
  assert.equal(badData.ok, true);
  const deepData = proc09.process(
    { version: 'v0.9.1', updateDataModel: { surfaceId: 's', value: { a: { b: { c: { d: { e: 1 } } } } } } },
    { ownerId: 'u1' },
  );
  assert.equal(deepData.ok, false);
  // Deeply nested function call expression exceeds maxDepth inside validateExpression.
  const deepCallExpr = proc09.process({
    version: 'v0.9.1',
    updateComponents: {
      surfaceId: 's',
      components: [{
        id: 'root',
        component: 'text',
        text: {
          call: 'echo',
          args: {
            value: {
              call: 'echo',
              args: {
                value: {
                  call: 'echo',
                  args: { value: 'deep' },
                },
              },
            },
          },
        },
      }],
    },
  }, { ownerId: 'u1' });
  assert.equal(deepCallExpr.ok, false);
  // Pure local action whose evaluator throws returns a2ui-action-execution cleanly.
  const proc09Act = new A2uiProcessor({ catalogs: [a2uiCat] });
  assert.equal(proc09Act.process({ version: 'v0.9.1', createSurface: { surfaceId: 'sact', catalogId: a2uiCat.id } }, { ownerId: 'u1' }).ok, true);
  const btnRes = proc09Act.process({
    version: 'v0.9.1',
    updateComponents: {
      surfaceId: 'sact',
      components: [
        { id: 'root', component: 'button', text: 'Run', action: { functionCall: { call: 'failFn' } } },
      ],
    },
  }, { ownerId: 'u1' });
  assert.equal(btnRes.ok, true);
  if (btnRes.ok) {
    const resolvedBtn = proc09Act.resolveSurface('sact');
    assert.equal(resolvedBtn.ok, true);
    if (resolvedBtn.ok && resolvedBtn.value.root) {
      const execRes = await proc09Act.executeLocalAction(
        'sact',
        resolvedBtn.value.root.id,
        { ownerId: 'u1', expectedRevision: btnRes.value.revision },
        { authorize: () => true, execute: () => undefined },
      );
      assert.equal(execRes.ok, false);
      if (!execRes.ok) assert.equal(execRes.diagnostics[0]?.code, 'a2ui-action-execution');
    }
  }

  const v1Cat = createA2uiV1Catalog(initialCatalog);
  const proc1 = new A2uiV1Processor({ viewCatalog: initialCatalog, catalogs: [v1Cat], limits: { maxDepth: 4 } });
  const s1 = proc1.process({ version: '1.0', createSurface: { surfaceId: 's1', catalogId: v1Cat.catalogId } }, { ownerId: 'u1' });
  assert.equal(s1.ok, true);
  const rootEmptyPath = proc1.process({ version: '1.0', updateDataModel: { surfaceId: 's1', path: '', value: { ok: true } } }, { ownerId: 'u1' });
  assert.equal(rootEmptyPath.ok, true);
  const deepLit = proc1.process({
    version: '1.0',
    updateComponents: {
      surfaceId: 's1',
      components: [{ id: 'root', component: 'text', text: { a: { b: { c: { d: { e: 1 } } } } } as unknown as JsonValue }],
    },
  }, { ownerId: 'u1' });
  assert.equal(deepLit.ok, false);

  // adapters/ag-ui & runtime: binding referencing missing property schema rejects with state.unauthorized
  const schemaLessCatalog: LyraGenCatalog = {
    ...initialCatalog,
    components: {
      ...initialCatalog.components,
      weird: { tag: 'input', properties: {}, bindings: { ghost: { event: 'input', property: 'value' } } },
    },
  };
  const weirdView = viewOf(schemaLessCatalog, { id: 'root', type: 'weird', bindings: { ghost: '/ghost' } });
  const weirdSnap = {
    version: '1',
    view: weirdView,
    state: {
      surfaceId: 'edge',
      revision: 0,
      values: { ghost: 'val' },
      dirty: [],
      owners: { '/ghost': { nodeId: 'root', property: 'ghost', type: 'weird' } },
    },
  };
  const restoredWeird = restoreSnapshot(weirdSnap, schemaLessCatalog);
  assert.equal(restoredWeird.ok, false);
  const agUi = createAgUiViewReducer({ surfaceId: 'edge', catalog: schemaLessCatalog });
  const agRes = agUi.reduce(agUi.initial, {
    type: 'STATE_SNAPSHOT',
    snapshot: { lyraGen: { view: weirdView, bindingState: { ghost: 'val' } } },
  });
  assert.equal(agRes.status, 'rejected');
});
