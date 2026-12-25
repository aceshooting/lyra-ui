import assert from 'node:assert/strict';
import test from 'node:test';
import { editor, session as fakeSession } from '../../test/docx-editor-harness.js';
import { deferred, fixture, opened, value } from '../../test/session-fixture.js';
import {
  docxPreviewToChangeReviewFiles,
  docxPreviewToConfirmBarProposal,
  filterDocxBatchByReviewDecisions,
  type DocxEditPreviewResult,
} from './edit-preview.js';
import type { DocxBatchStep, DocxRevision } from './types.js';

const rev = (valueNumber = 1): DocxRevision => ({ documentId: 'doc-1', value: valueNumber });

test('session.previewEdits computes structured before/after diffs without mutating snapshot, revision, dirty or receipt', async () => {
  const h = await opened();
  h.f.formatting = {
    paragraphStyleId: 'Normal',
    alignment: 'left',
    fontFamily: 'Calibri',
    fontSizePoints: 11,
    color: null,
    bulletList: false,
    numberedList: false,
  };
  h.f.emit('state');
  const receipt = value(await h.session.save());
  const tokens = [{}, {}];
  h.engine.fragment = request => {
    const start = request.token ? tokens.indexOf(request.token) : request.start ?? 0;
    const all = [
      { token: tokens[0]!, index: 0, kind: 'paragraph' as const, styleId: 'Normal', headingLevel: null, text: 'Executive Summary', textTruncated: false },
      { token: tokens[1]!, index: 1, kind: 'paragraph' as const, styleId: 'Normal', headingLevel: null, text: 'Body details', textTruncated: false },
    ];
    const blocks = all.slice(start, start + request.maxBlocks);
    return { ok: true, value: { start, blockCount: 2, next: start + blocks.length < 2 ? start + blocks.length : null, truncated: false, blocks } };
  };
  h.engine.paragraphStyles = () => ({
    items: [
      { id: 'Normal', label: 'Normal', outlineLevel: null },
      { id: 'Heading1', label: 'Heading 1', outlineLevel: 1 },
    ],
    truncated: false,
  });
  h.engine.selectionBlock = () => ({ ok: true, value: 1 });

  const fragment = value(h.session.readFragment());
  const beforeSnapshot = h.session.snapshot();
  let published = 0;
  h.session.subscribe(() => { published++; });

  const steps: DocxBatchStep[] = [
    { edit: 'bold' },
    { edit: { type: 'font-size', points: 14 } },
    { edit: { type: 'paragraph-style', styleId: 'Heading1' }, target: fragment.blocks[0]!.id! },
    { edit: { type: 'alignment', value: 'center' }, target: fragment.blocks[0]!.id! },
  ];
  const result = h.session.previewEdits(steps, { expectedRevision: h.revision });
  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(h.session.snapshot(), beforeSnapshot, 'preview does not publish a new snapshot');
  assert.equal(published, 0, 'preview emits zero subscriber notifications');
  assert.equal(h.f.executes, 0, 'preview executes zero engine mutations');
  assert.equal(h.session.snapshot().dirty, false, 'dirty flag remains unchanged');
  assert.deepEqual(h.session.snapshot().revision, h.revision, 'revision remains unchanged');
  // Existing receipt and fragment ids remain valid because nothing mutated.
  value(h.session.acknowledgeSaved(receipt));

  assert.equal(result.value.stepCount, 4);
  assert.equal(result.value.hasChanges, true);
  assert.equal(result.value.changes.length, 2);
  assert.ok(Object.isFrozen(result.value) && Object.isFrozen(result.value.changes));

  const [selectionChange, headingChange] = result.value.changes;
  assert.equal(selectionChange!.kind, 'text-format');
  assert.deepEqual(selectionChange!.stepIndexes, [0, 1]);
  assert.equal(selectionChange!.changed, true);
  assert.equal(selectionChange!.beforeState['bold'], false);
  assert.equal(selectionChange!.afterState['bold'], true);
  assert.equal(selectionChange!.beforeState['font-size'], 11);
  assert.equal(selectionChange!.afterState['font-size'], 14);
  assert.match(selectionChange!.before, /Body details/u);
  assert.match(selectionChange!.before, /font-size: 11/u);
  assert.match(selectionChange!.after, /font-size: 14/u);

  assert.equal(headingChange!.kind, 'paragraph-format');
  assert.deepEqual(headingChange!.stepIndexes, [2, 3]);
  assert.equal(headingChange!.target.kind, 'block');
  assert.equal(headingChange!.beforeState['paragraph-style'], 'Normal');
  assert.equal(headingChange!.afterState['paragraph-style'], 'Heading1');
  assert.equal(headingChange!.afterState['alignment'], 'center');
  assert.match(headingChange!.before, /Executive Summary/u);
  assert.match(headingChange!.after, /paragraph-style: Heading1/u);
  h.session.destroy();
});

test('session.previewEdits mirrors applyEdits validation and lifecycle refusals without side effects', async () => {
  const unopened = value(fixture().create());
  assert.deepEqual(unopened.previewEdits([{ edit: 'bold' }], { expectedRevision: rev() }), { ok: false, code: 'not-ready', step: null });

  const readonlySession = await opened(true);
  assert.deepEqual(
    readonlySession.session.previewEdits([{ edit: 'bold' }], { expectedRevision: readonlySession.revision }),
    { ok: false, code: 'read-only', step: null },
  );
  readonlySession.session.destroy();

  const h = await opened();
  h.engine.paragraphStyles = () => ({ items: [{ id: 'Normal', label: 'Normal', outlineLevel: null }], truncated: false });
  assert.deepEqual(h.session.previewEdits([], { expectedRevision: h.revision }), { ok: false, code: 'invalid-option', step: null });
  assert.deepEqual(
    h.session.previewEdits([{ edit: 'bold' }], { expectedRevision: { documentId: h.revision.documentId, value: 99 } }),
    { ok: false, code: 'stale-revision', step: null },
  );
  assert.deepEqual(
    h.session.previewEdits([{ edit: { type: 'alignment', value: 'center' }, target: 'forged-id' }], { expectedRevision: h.revision }),
    { ok: false, code: 'stale-selection', step: 0 },
  );
  assert.deepEqual(
    h.session.previewEdits([{ edit: 'bold' }, { edit: { type: 'paragraph-style', styleId: 'Missing' } }], { expectedRevision: h.revision }),
    { ok: false, code: 'invalid-option', step: 1 },
  );

  h.f.composing = true;
  h.f.emit('composition');
  assert.deepEqual(h.session.previewEdits([{ edit: 'bold' }], { expectedRevision: h.revision }), { ok: false, code: 'composing', step: null });
  h.f.composing = false;
  h.f.emit('composition');

  h.f.saveGate = deferred();
  const saving = h.session.save();
  assert.deepEqual(h.session.previewEdits([{ edit: 'bold' }], { expectedRevision: h.revision }), { ok: false, code: 'busy', step: null });
  h.f.saveGate.resolve(h.f.output);
  await saving;

  h.session.destroy();
  assert.deepEqual(h.session.previewEdits([{ edit: 'bold' }], { expectedRevision: h.revision }), { ok: false, code: 'destroyed', step: null });
});

test('LyraDocxEditor.previewEdits delegates cleanly without syncSession and handles missing or throwing sessions', () => {
  const empty = editor();
  const preview = (target: typeof empty.i, steps: readonly DocxBatchStep[], options: { expectedRevision: DocxRevision }) =>
    (target['previewEdits'] as (s: readonly DocxBatchStep[], o: { expectedRevision: DocxRevision }) => DocxEditPreviewResult).call(target, steps, options);

  assert.deepEqual(preview(empty.i, [{ edit: 'bold' }], { expectedRevision: rev() }), { ok: false, code: 'not-ready', step: null });

  let syncs = 0;
  const expected: DocxEditPreviewResult = {
    ok: true,
    value: { revision: rev(), stepCount: 1, hasChanges: false, changes: [] },
  };
  const live = editor({ session: fakeSession({ previewEdits: () => expected }) });
  live.stub('syncSession', () => { syncs++; });
  assert.equal(preview(live.i, [{ edit: 'bold' }], { expectedRevision: rev() }), expected);
  assert.equal(syncs, 0, 'dry-run preview does not sync or mutate host state');

  const failing = editor({ session: fakeSession({ previewEdits: () => { throw new Error('private'); } }) });
  assert.deepEqual(preview(failing.i, [{ edit: 'bold' }], { expectedRevision: rev() }), { ok: false, code: 'engine-failed', step: null });
});

test('approval bridge converts preview diffs into lr-change-review files and lr-confirm-bar proposals with decision filtering', async () => {
  const h = await opened();
  h.f.formatting = {
    paragraphStyleId: 'Normal', alignment: 'left', fontFamily: 'Calibri', fontSizePoints: 11,
    color: null, bulletList: false, numberedList: false,
  };
  h.f.emit('state');
  const tokens = [{}, {}];
  h.engine.fragment = request => {
    const start = request.token ? tokens.indexOf(request.token) : request.start ?? 0;
    const all = [
      { token: tokens[0]!, index: 0, kind: 'paragraph' as const, styleId: 'Normal', headingLevel: null, text: 'Intro', textTruncated: false },
      { token: tokens[1]!, index: 1, kind: 'paragraph' as const, styleId: 'Normal', headingLevel: null, text: 'Notes', textTruncated: false },
    ];
    return { ok: true, value: { start, blockCount: 2, next: null, truncated: false, blocks: all.slice(start, start + request.maxBlocks) } };
  };
  h.engine.selectionBlock = () => ({ ok: true, value: 0 });
  const fragment = value(h.session.readFragment());

  const steps: DocxBatchStep[] = [
    { edit: 'bold' },
    { edit: { type: 'alignment', value: 'center' }, target: fragment.blocks[1]!.id! },
  ];
  const preview = h.session.previewEdits(steps, { expectedRevision: h.revision });
  assert.equal(preview.ok, true);
  if (!preview.ok) return;

  // Routine formatting produces neutral variant and one review file with two hunks.
  const files = docxPreviewToChangeReviewFiles(preview.value, { path: 'Quarterly.docx' });
  assert.equal(files.length, 1);
  assert.equal(files[0]!.path, 'Quarterly.docx');
  assert.equal(files[0]!.hunks.length, 2);
  assert.deepEqual(files[0]!.hunks.map(hunk => hunk.decision), ['pending', 'pending']);

  const firstId = files[0]!.hunks[0]!.id;
  const secondId = files[0]!.hunks[1]!.id;
  const proposal = docxPreviewToConfirmBarProposal(preview.value, steps, {
    path: 'Quarterly.docx',
    decisions: { [firstId]: 'keep', [secondId]: 'discard' },
  });
  assert.equal(proposal.tool, 'apply-docx-edits');
  assert.equal(proposal.variant, 'neutral');
  assert.equal(proposal.files[0]!.hunks[0]!.decision, 'keep');
  assert.equal(proposal.files[0]!.hunks[1]!.decision, 'discard');
  assert.deepEqual(proposal.args.steps, [{ edit: 'bold' }]);
  assert.deepEqual(proposal.args.keptChangeIds, [firstId]);
  assert.equal(proposal.args.changeCount, 1);
  assert.deepEqual(proposal.args.expectedRevision, h.revision);

  // Explicit-keep mode excludes pending hunks until explicitly kept.
  assert.deepEqual(
    filterDocxBatchByReviewDecisions(preview.value, steps, { [secondId]: 'keep' }, { requireExplicitKeep: true }),
    [steps[1]],
  );

  // Destructive steps (clear-formatting) automatically propose danger variant.
  const clearSteps: DocxBatchStep[] = [{ edit: { type: 'clear-formatting' } }];
  const clearPreview = h.session.previewEdits(clearSteps, { expectedRevision: h.revision });
  assert.equal(clearPreview.ok, true);
  if (!clearPreview.ok) return;
  const clearProposal = docxPreviewToConfirmBarProposal(clearPreview.value, clearSteps);
  assert.equal(clearProposal.variant, 'danger');

  // A no-op preview produces zero review files so <lr-change-review> never renders an empty file row.
  const noopSteps: DocxBatchStep[] = [{ edit: { type: 'alignment', value: 'left' } }];
  const noopPreview = h.session.previewEdits(noopSteps, { expectedRevision: h.revision });
  assert.equal(noopPreview.ok, true);
  if (!noopPreview.ok) return;
  assert.equal(noopPreview.value.hasChanges, false);
  assert.deepEqual(docxPreviewToChangeReviewFiles(noopPreview.value), []);
  h.session.destroy();
});

test('session.previewEdits tracks line-spacing, font-family, text-color and highlight edits', async () => {
  const h = await opened();
  h.f.formatting = {
    paragraphStyleId: 'Normal', alignment: 'left', fontFamily: 'Calibri', fontSizePoints: 11,
    color: '#000000', bulletList: false, numberedList: false,
  };
  h.f.emit('state');

  const steps: DocxBatchStep[] = [
    { edit: { type: 'line-spacing', multiple: 1.5 } },
    { edit: { type: 'font-family', family: 'Georgia' } },
    { edit: { type: 'text-color', color: '#112233' } },
    { edit: { type: 'highlight', color: 'yellow' } },
  ];
  const result = h.session.previewEdits(steps, { expectedRevision: h.revision });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.hasChanges, true);
  assert.equal(result.value.changes.length, 1);
  const change = result.value.changes[0]!;
  assert.equal(change.beforeState['line-spacing'], null);
  assert.equal(change.afterState['line-spacing'], 1.5);
  assert.equal(change.beforeState['font-family'], 'Calibri');
  assert.equal(change.afterState['font-family'], 'Georgia');
  assert.equal(change.beforeState['text-color'], '#000000');
  assert.equal(change.afterState['text-color'], '#112233');
  assert.equal(change.beforeState['highlight'], null);
  assert.equal(change.afterState['highlight'], 'yellow');
  assert.match(change.after, /line-spacing: 1\.5/u);
  assert.match(change.after, /font-family: Georgia/u);
  assert.match(change.after, /text-color: #112233/u);
  assert.match(change.after, /highlight: yellow/u);
  h.session.destroy();
});

test('session.previewEdits delegates to engine.previewBatch, refuses fallback block moves and catches engine throws', async () => {
  const h = await opened();
  // Without engine.previewBatch, block-move previews fail closed as unsupported.
  assert.deepEqual(
    h.session.previewEdits([{ edit: { type: 'move-blocks', start: 0, end: 1, before: 2 } }], { expectedRevision: h.revision }),
    { ok: false, code: 'unsupported', step: 0 },
  );

  // When engine.previewBatch is provided, session delegates directly and preserves its result.
  const delegated: DocxEditPreviewResult = Object.freeze({
    ok: true,
    value: Object.freeze({ revision: h.revision, stepCount: 1, hasChanges: false, changes: Object.freeze([]) }),
  });
  let received: unknown[] = [];
  h.engine.previewBatch = (revision, plan) => {
    received = [revision, plan];
    return delegated;
  };
  assert.equal(h.session.previewEdits([{ edit: 'bold' }], { expectedRevision: h.revision }), delegated);
  assert.deepEqual(received, [h.revision, [{ edit: 'bold' }]]);

  // Exceptions thrown by engine.previewBatch are caught and normalized without mutating the session.
  h.engine.previewBatch = () => { throw new Error('private preview failure'); };
  assert.deepEqual(
    h.session.previewEdits([{ edit: 'bold' }], { expectedRevision: h.revision }),
    { ok: false, code: 'unsupported', step: null },
  );
  h.session.destroy();
});

test('session.previewEdits merges distinct readFragment target IDs addressing the same paragraph into one unique hunk', async () => {
  const h = await opened();
  const tokenA = {}, tokenB = {};
  let call = 0;
  h.engine.fragment = request => {
    if (request.token) {
      return {
        ok: true,
        value: {
          start: 0, blockCount: 1, next: null, truncated: false,
          blocks: [{ token: request.token, index: 0, kind: 'paragraph', styleId: 'Normal', headingLevel: null, text: 'Shared paragraph', textTruncated: false }],
        },
      };
    }
    const token = call++ === 0 ? tokenA : tokenB;
    return {
      ok: true,
      value: {
        start: 0, blockCount: 1, next: null, truncated: false,
        blocks: [{ token, index: 0, kind: 'paragraph', styleId: 'Normal', headingLevel: null, text: 'Shared paragraph', textTruncated: false }],
      },
    };
  };
  h.engine.paragraphStyles = () => ({
    items: [{ id: 'Normal', label: 'Normal', outlineLevel: null }, { id: 'Heading1', label: 'Heading 1', outlineLevel: 1 }],
    truncated: false,
  });

  const firstId = value(h.session.readFragment()).blocks[0]!.id!;
  const secondId = value(h.session.readFragment()).blocks[0]!.id!;
  assert.notEqual(firstId, secondId, 'two readFragment() calls mint distinct opaque target IDs');

  const steps: DocxBatchStep[] = [
    { edit: { type: 'paragraph-style', styleId: 'Heading1' }, target: firstId },
    { edit: { type: 'alignment', value: 'center' }, target: secondId },
  ];
  const preview = h.session.previewEdits(steps, { expectedRevision: h.revision });
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  assert.equal(preview.value.changes.length, 1, 'both aliases merge into one change bucket with a unique hunk ID');
  const change = preview.value.changes[0]!;
  assert.equal(change.id, 'block-0');
  assert.deepEqual(change.stepIndexes, [0, 1]);
  assert.equal(change.afterState['paragraph-style'], 'Heading1');
  assert.equal(change.afterState['alignment'], 'center');
  assert.deepEqual(filterDocxBatchByReviewDecisions(preview.value, steps, { 'block-0': 'keep' }), steps);
  h.session.destroy();
});
