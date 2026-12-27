import assert from 'node:assert/strict';
import test from 'node:test';
import { openEigenpalDocument } from './eigenpal-adapter.js';
import { WORD_NS as W } from '../shared/ooxml.js';
import type { DocxEngineBatchResult, DocxEngineEvent, DocxEnginePort } from './engine-port.js';
import type { DocxBatchEdit, DocxResult } from './types.js';
import { deferred, harness, reached, sessionStates, settled, type SessionControl } from '../../test/eigenpal-adapter-harness.js';

const node = (id: string, localName: string, children: unknown[] = [], attributes: Record<string, string> = {}) => ({
  kind: 'element', id, localName, namespaceUri: W, children,
  attributes: Object.entries(attributes).map(([localName, value]) => ({ localName, namespaceUri: W, value })),
});
/** An adapter over a two-paragraph package whose paragraph-style writes and undo the fake engine applies. */
async function batchHarness(options: { readOnly?: boolean; paragraphCount?: number; filler?: string } = {}) {
  const h = harness();
  const count = options.paragraphCount ?? 2;
  let revision = 0, owned = true, styles = Array.from({ length: count }, () => 'Normal'), lastGroup: object | null = null;
  const undo: string[][] = [];
  const build = () => {
    const paragraphs = styles.map((style, index) => node(`p${index + 1}`, 'p', [
      node(`r${index}-${revision}`, 'pPr', [node(`s${index}-${revision}`, 'pStyle', [], { val: style })]),
      node(`run${index}-${revision}`, 'r', [node(`t${index}-${revision}`, 't', [{ kind: 'textValue', id: `tv${index}-${revision}`, value: `Paragraph ${index + 1}${options.filler ?? ''}` }])]),
    ]));
    const body = { ...node('b', 'body', paragraphs), kind: 'body' };
    const part = { name: '/word/document.xml', contentType: 'main', root: { ...node('d', 'document', [body]), kind: 'document' } };
    return { mainDocumentPart: part.name, parts: new Map([[part.name, part]]), partBytes: new Map(), relationships: new Map() };
  };
  let pkg = build();
  const f = { refuseExec: false, brokenUndo: false, commands: [] as string[], groups: 0, flushes: 0, mode: 'edit', onFlush() {} };
  const commit = () => { revision++; pkg = build(); h.emit('change', { revision }); };
  Object.defineProperty(h.engine, 'surface', { configurable: true, value: {
    session: { packageRevision: () => revision, part: () => pkg.parts.get('/word/document.xml'), currentPackage: () => pkg },
    state: () => ({ selection: { anchor: { paragraphId: 'p1', offset: 0 }, head: { paragraphId: 'p1', offset: 0 } }, cellSelection: null }),
    flushPendingInput() { f.flushes++; f.onFlush(); },
    editingMode: () => f.mode,
  } });
  let caret = 'p1';
  Object.assign(h.engine, {
    mountGeneration: 0,
    getDocumentStyles: () => [{ type: 'paragraph', styleId: 'Title', name: 'Title' }, { type: 'paragraph', styleId: 'Quote', name: 'Quote' }],
    beginHistoryGroup() { f.groups++; const group = { state: 'open', end() { this.state = 'closed'; } }; return group; },
    can: () => ({ ok: true }),
    exec(command: { type: string; styleId?: string; range?: { anchor: { paragraphId: string } } }, execOptions: { historyGroup?: object } = {}) {
      f.commands.push(command.type);
      if (command.type === 'setSelection') { caret = command.range!.anchor.paragraphId; return { ok: true, changed: false }; }
      if (command.type === 'undo') { const previous = undo.pop(); if (previous && !f.brokenUndo) styles = previous; commit(); lastGroup = null; return { ok: true, changed: true }; }
      if (f.refuseExec && undo.length) return { ok: false, code: 'locked', reason: 'private' };
      const extended = execOptions.historyGroup !== undefined && execOptions.historyGroup === lastGroup;
      if (!extended) undo.push(styles);
      lastGroup = execOptions.historyGroup ?? null;
      styles = styles.map((style, index) => `p${index + 1}` === caret ? command.styleId ?? style : style);
      commit();
      return { ok: true, changed: true, history: { kind: extended ? 'extended' : 'started' } };
    },
  });
  const opened = await openEigenpalDocument({ mount: h.mount }, { kind: 'blank' },
    { readOnly: options.readOnly ?? false, signal: new AbortController().signal }, () => owned, h.loader);
  assert(opened.ok);
  const port = opened.value as DocxEnginePort & Required<Pick<DocxEnginePort, 'executeBatch' | 'fragment' | 'previewBatch'>>;
  const events: DocxEngineEvent[] = [];
  port.subscribe(event => { events.push(event); });
  const control = (validate: () => DocxResult<void> = settled) => {
    const trace = { arms: 0 };
    return { trace, control: { validate, arm: () => { trace.arms++; return validate(); } } };
  };
  const targets = () => {
    const fragment = port.fragment({ maxBlocks: 4, maxText: 100 });
    assert(fragment.ok);
    return fragment.value.blocks.map(block => block.token!);
  };
  return { ...h, port, f, events, control, targets, styles: () => styles, revision: () => revision, revise: () => { revision++; },
    loseOwnership: () => { owned = false; } };
}
const style = (styleId: string): DocxBatchEdit => ({ type: 'paragraph-style', styleId });

test('a batch moves to each target and writes inside one history group after its features are ready', async () => {
  const h = await batchHarness();
  const [first, second] = h.targets();
  const prepared: string[] = [];
  h.prepareWith(async features => { prepared.push(...features); });
  const { trace, control } = h.control();
  const result = await h.port.executeBatch([{ edit: style('Title'), target: second }, { edit: style('Quote'), target: first }], control);
  assert.deepEqual(result, { ok: true });
  assert.deepEqual(h.styles(), ['Quote', 'Title']);
  assert.deepEqual(prepared, ['setParagraphStyle', 'setParagraphStyle'], 'features are prepared before the first write');
  assert.deepEqual([trace.arms, h.f.groups, h.f.flushes], [1, 1, 1]);
  assert.deepEqual(h.f.commands, ['setSelection', 'setParagraphStyle', 'setSelection', 'setParagraphStyle', 'setSelection']);
  assert.equal(h.events.filter(event => event === 'change').length, 2);
});

test('a refused step reverts the batch, and an unverifiable revert faults the engine', async () => {
  const h = await batchHarness();
  h.f.refuseExec = true;
  const { control } = h.control();
  assert.deepEqual(await h.port.executeBatch([{ edit: style('Title') }, { edit: style('Quote') }], control),
    { ok: false, code: 'unsupported', step: 1, rolledBack: true });
  assert.deepEqual(h.styles(), ['Normal', 'Normal']);

  const broken = await batchHarness();
  broken.f.refuseExec = true; broken.f.brokenUndo = true;
  let inspectedAfterFault = false;
  broken.port.subscribe(event => { if (event === 'state') { try { broken.port.inspect(); } catch { inspectedAfterFault = true; } } });
  assert.deepEqual(await broken.port.executeBatch([{ edit: style('Title') }, { edit: style('Quote') }], broken.control().control),
    { ok: false, code: 'engine-failed', step: 1, rolledBack: false });
  assert.equal(inspectedAfterFault, true, 'the facade learns of the fault through a state event');
  assert.deepEqual(await broken.port.executeBatch([{ edit: style('Title') }], broken.control().control),
    { ok: false, code: 'engine-failed', step: null, rolledBack: false });
});

test('stale targets and unknown paragraph styles are refused by step before anything runs', async () => {
  const h = await batchHarness();
  const [first] = h.targets();
  const { trace, control } = h.control();
  assert.deepEqual(await h.port.executeBatch([{ edit: style('Title') }, { edit: style('Missing') }], control),
    { ok: false, code: 'invalid-option', step: 1, rolledBack: false });
  h.revise();
  assert.deepEqual(await h.port.executeBatch([{ edit: style('Title') }, { edit: style('Quote'), target: first }], control),
    { ok: false, code: 'stale-selection', step: 1, rolledBack: false });
  assert.deepEqual(await h.port.executeBatch([{ edit: style('Title'), target: {} }], control),
    { ok: false, code: 'stale-selection', step: 0, rolledBack: false });
  assert.deepEqual([trace.arms, h.f.flushes, h.f.commands], [0, 0, []]);
});

test('a change while input settles or features load refuses the batch before it arms', async () => {
  for (const moment of ['flush', 'prepare'] as const) {
    const h = await batchHarness();
    if (moment === 'flush') h.f.onFlush = () => h.revise();
    else h.prepareWith(async () => { h.revise(); });
    const { trace, control } = h.control();
    assert.deepEqual(await h.port.executeBatch([{ edit: style('Title') }], control),
      { ok: false, code: 'stale-revision', step: null, rolledBack: false }, moment);
    assert.equal(trace.arms, 0, moment);
    assert.equal(h.f.commands.length, 0, moment);
  }
  const h = await batchHarness();
  assert.deepEqual(await h.port.executeBatch([{ edit: style('Title') }], h.control(() => ({ ok: false, code: 'busy' })).control),
    { ok: false, code: 'busy', step: null, rolledBack: false }, 'the facade verdict applies before arming');
  let calls = 0;
  const refusesArm = { validate: settled, arm: (): DocxResult<void> => { calls++; return { ok: false, code: 'stale-revision' }; } };
  assert.deepEqual(await h.port.executeBatch([{ edit: style('Title') }], refusesArm), { ok: false, code: 'stale-revision', step: null, rolledBack: false });
  assert.deepEqual([calls, h.f.commands], [1, []]);
});

test('the adapter is busy while a batch prepares, and a batch is refused in every unavailable state', async () => {
  const h = await batchHarness();
  const gate = deferred<void>(), entered = deferred<void>();
  h.prepareWith(async () => { entered.resolve(); await gate.promise; });
  const running = h.port.executeBatch([{ edit: style('Title') }], h.control().control);
  assert(await reached(entered.promise, running));
  assert.deepEqual(await h.port.executeBatch([{ edit: style('Quote') }], h.control().control), { ok: false, code: 'busy', step: null, rolledBack: false });
  assert.deepEqual(h.port.fragment({ maxBlocks: 1, maxText: 1 }), { ok: false, code: 'busy' });
  gate.resolve();
  assert.deepEqual(await running, { ok: true });

  for (const [state, code, arrange] of sessionStates('teardown', 'ownership loss', 'engine failure', 'composition', 'native input dispatching', 'save in flight')) {
    const s = await batchHarness();
    const release = await arrange(s as unknown as SessionControl);
    assert.deepEqual(await s.port.executeBatch([{ edit: style('Title') }], s.control().control), { ok: false, code, step: null, rolledBack: false }, state);
    assert.equal(s.f.commands.length, 0, state);
    await release();
  }
  const readOnly = await batchHarness({ readOnly: true });
  assert.deepEqual(await readOnly.port.executeBatch([{ edit: style('Title') }], readOnly.control().control),
    { ok: false, code: 'read-only', step: null, rolledBack: false });
});

test('a batch result reaches the session through the port contract', async () => {
  const h = await batchHarness();
  const results: DocxEngineBatchResult[] = [];
  results.push(await h.port.executeBatch([{ edit: 'bold' }], h.control().control));
  assert.deepEqual(results, [{ ok: true }]);
  assert.deepEqual(h.f.commands, ['toggleMark']);
});

test('previewBatch computes targeted paragraph and block-move diffs without flushing, executing or mutating', async () => {
  const h = await batchHarness();
  const [first, second] = h.targets();
  const rev = { documentId: 'doc', value: 0 };

  const preview = h.port.previewBatch(rev, [
    { edit: style('Title'), target: second, targetId: 'blk-2' },
    { edit: { type: 'alignment', value: 'center' }, target: second, targetId: 'blk-2' },
    { edit: style('Quote'), target: first, targetId: 'blk-1' },
  ]);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  assert.equal(preview.value.hasChanges, true);
  assert.equal(preview.value.changes.length, 2);
  assert.equal(preview.value.changes[0]!.beforeState['paragraph-style'], 'Normal');
  assert.equal(preview.value.changes[0]!.afterState['paragraph-style'], 'Title');
  assert.equal(preview.value.changes[0]!.afterState['alignment'], 'center');
  assert.equal(preview.value.changes[1]!.afterState['paragraph-style'], 'Quote');

  // Untargeted selection formatting dry-run preview reads current formatting and toggle states.
  const selectionPreview = h.port.previewBatch(rev, [
    { edit: 'bold' },
    { edit: { type: 'font-size', points: 14 } },
  ]);
  assert.equal(selectionPreview.ok, true);
  if (!selectionPreview.ok) return;
  assert.equal(selectionPreview.value.hasChanges, true);
  assert.equal(selectionPreview.value.changes[0]!.kind, 'text-format');
  assert.equal(selectionPreview.value.changes[0]!.beforeState['bold'], false);
  assert.equal(selectionPreview.value.changes[0]!.afterState['bold'], true);
  assert.equal(selectionPreview.value.changes[0]!.afterState['font-size'], 14);

  // Block-move dry-run preview (actual move and no-op move).
  const movePreview = h.port.previewBatch(rev, [{ edit: { type: 'move-blocks', start: 0, end: 1, before: 2 } }]);
  assert.equal(movePreview.ok, true);
  if (!movePreview.ok) return;
  assert.equal(movePreview.value.changes[0]!.kind, 'move-blocks');
  assert.equal(movePreview.value.changes[0]!.changed, true);
  assert.match(movePreview.value.changes[0]!.before, /^1\./u);
  assert.match(movePreview.value.changes[0]!.after, /^2\./u);

  const noopMove = h.port.previewBatch(rev, [{ edit: { type: 'move-blocks', start: 0, end: 1, before: 0 } }]);
  assert.equal(noopMove.ok, true);
  if (!noopMove.ok) return;
  assert.equal(noopMove.value.hasChanges, false);
  assert.equal(noopMove.value.changes[0]!.changed, false);
  assert.equal(noopMove.value.changes[0]!.before, noopMove.value.changes[0]!.after);

  // Unknown style refused by step without mutating anything.
  assert.deepEqual(
    h.port.previewBatch(rev, [{ edit: style('Title'), target: first, targetId: 'blk-1' }, { edit: style('Missing'), target: second, targetId: 'blk-2' }]),
    { ok: false, code: 'invalid-option', step: 1 },
  );

  assert.deepEqual(h.styles(), ['Normal', 'Normal'], 'package styles untouched');
  assert.deepEqual([h.f.groups, h.f.flushes, h.f.commands.length, h.events.length], [0, 0, 0, 0], 'zero engine mutations or events');
});

test('a batch whose code cannot be loaded is refused before anything is written, and works on the next call', async () => {
  const h = await batchHarness(), [first] = h.targets(), { control, trace } = h.control();
  h.prepareWith(() => Promise.reject(new Error('download failed')));
  assert.deepEqual(await h.port.executeBatch([{ edit: style('Title'), target: first! }], control), { ok: false, code: 'unsupported', step: null, rolledBack: false });
  assert.equal(trace.arms, 0); assert.deepEqual(h.styles(), ['Normal', 'Normal']);
  h.prepareWith(async () => {});
  assert.equal((await h.port.executeBatch([{ edit: style('Title'), target: first! }], control)).ok, true);
  assert.deepEqual(h.styles(), ['Title', 'Normal']);
});

test('previewBatch refuses a move that applying would refuse while changes are tracked', async () => {
  const h = await batchHarness({ paragraphCount: 3 }), revision = { documentId: 'doc', value: 0 };
  h.f.mode = 'suggest';
  const preview = (before: number) => h.port.previewBatch(revision, [{ edit: { type: 'move-blocks', start: 0, end: 1, before } }]);
  const refused = preview(3);
  assert.equal(refused.ok, false); assert.equal(!refused.ok && refused.code, 'unsupported');
  assert.equal(preview(0).ok, true, 'a move to the same place changes nothing');
  h.f.mode = 'edit';
  assert.equal(preview(3).ok, true);
});

test('previewBatch keeps the text of every block when a move spans 64 long paragraphs', async () => {
  const h = await batchHarness({ paragraphCount: 64, filler: ' text'.repeat(40) });
  const moved = h.port.previewBatch({ documentId: 'doc-75', value: 0 }, [{ edit: { type: 'move-blocks', start: 62, end: 64, before: 0 } }]);
  assert.equal(moved.ok, true);
  if (!moved.ok) return;
  assert.match(moved.value.changes[0]!.after, /^63\. Paragraph 63/u);
  assert.doesNotMatch(moved.value.changes[0]!.after, /\[paragraph\]/u);
});

test('previewBatch preserves >64-block backward and forward move-blocks diffs without dropping changes', async () => {
  const h = await batchHarness({ paragraphCount: 75 });
  const rev = { documentId: 'doc-75', value: 0 };

  const backward = h.port.previewBatch(rev, [{ edit: { type: 'move-blocks', start: 70, end: 72, before: 0 } }]);
  assert.equal(backward.ok, true);
  if (!backward.ok) return;
  assert.equal(backward.value.hasChanges, true, 'backward move >64 blocks must report hasChanges=true');
  assert.equal(backward.value.changes[0]!.changed, true);
  assert.notEqual(backward.value.changes[0]!.before, backward.value.changes[0]!.after);
  assert.match(backward.value.changes[0]!.after, /^71\. Paragraph 71/u, 'moved tail appears first in after');
  assert.match(backward.value.changes[0]!.before, /omitted/u, 'omitted middle range shows ellipsis');

  const forward = h.port.previewBatch(rev, [{ edit: { type: 'move-blocks', start: 0, end: 2, before: 70 } }]);
  assert.equal(forward.ok, true);
  if (!forward.ok) return;
  assert.equal(forward.value.hasChanges, true, 'forward move >64 blocks must report hasChanges=true');
  assert.equal(forward.value.changes[0]!.changed, true);
  assert.notEqual(forward.value.changes[0]!.before, forward.value.changes[0]!.after);
  assert.match(forward.value.changes[0]!.before, /^1\. Paragraph 1/u);
  assert.match(forward.value.changes[0]!.after, /^3\. Paragraph 3/u, 'displaced blocks shift ahead in after');
  assert.match(forward.value.changes[0]!.after, /2\. Paragraph 2$/u, 'moved blocks land at destination');

  // >64-block no-op move still reports moved: false cleanly.
  const largeNoop = h.port.previewBatch(rev, [{ edit: { type: 'move-blocks', start: 0, end: 70, before: 0 } }]);
  assert.equal(largeNoop.ok, true);
  if (!largeNoop.ok) return;
  assert.equal(largeNoop.value.hasChanges, false);
  assert.equal(largeNoop.value.changes[0]!.changed, false);
});
