import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fixture, opened, refusal, value } from '../../test/session-fixture.js';
import { captureSelectionIntent } from './selection-intent.js';
import type { DocxEngineBatchResult } from './engine-port.js';
import type { DocxSerializationOptions, DocxSource } from './types.js';

test('a source getter that destroys the session cannot reopen it', async () => {
  const { f, create } = fixture(), session = value(create());
  const source = { get kind() { session.destroy(); return 'blank'; } };
  refusal(await session.open(source as unknown as DocxSource), 'destroyed');
  assert.equal(session.snapshot().status, 'destroyed');
  assert.equal(f.opens, 0);
});

test('a source getter that opens the session again leaves exactly one open', async () => {
  const { f, create } = fixture(), session = value(create());
  let inner: Promise<unknown> | null = null;
  const source = { get kind() { inner ??= session.open({ kind: 'blank' }); return 'blank'; } };
  refusal(await session.open(source as unknown as DocxSource), 'busy');
  value(await (inner as unknown as ReturnType<typeof session.open>));
  assert.equal(f.opens, 1);
  assert.equal(session.snapshot().status, 'ready');
});

test('a spoofed byteLength cannot pass the input copy cap', async () => {
  const { f, create } = fixture(), session = value(create());
  const bytes = new Uint8Array(17 * 1024 * 1024);
  Object.defineProperty(bytes, 'byteLength', { value: 1 });
  refusal(await session.open({ kind: 'docx', bytes }), 'resource-limit');
  assert.equal(f.opens, 0);
  assert.equal(session.snapshot().status, 'idle');
});

test('signal-like options are refused before any state changes; native signal members are used as given', async () => {
  const { f, create } = fixture(), session = value(create());
  const fakes = [{}, { aborted: false, addEventListener() {}, removeEventListener() {} },
    { get aborted() { throw new Error('hostile'); }, addEventListener() {}, removeEventListener() {} }];
  for (const signal of fakes) refusal(await session.open({ kind: 'blank' }, { signal } as unknown as { signal: AbortSignal }), 'invalid-option');
  assert.equal(f.opens, 0);
  value(await session.open({ kind: 'blank' }));
  const receipt = value(await session.save());
  for (const signal of fakes) refusal(await session.save({ signal } as unknown as DocxSerializationOptions), 'invalid-option');
  // A real signal whose own members throw is still observed through the platform accessors.
  const hostile = new AbortController().signal;
  Object.defineProperties(hostile, { aborted: { get() { throw new Error('hostile'); } },
    addEventListener: { value() { throw new Error('hostile'); } }, removeEventListener: { value() { throw new Error('hostile'); } } });
  value(session.acknowledgeSaved(receipt));
  const next = value(await session.save({ signal: hostile }));
  assert.equal(session.snapshot().activity, null, 'the session is not left busy');
  value(session.acknowledgeSaved(next));
});

test('a batch publishes once after it commits, and a pre-batch receipt cannot be acknowledged mid-batch', async () => {
  const h = await opened();
  const receipt = value(await h.session.save());
  const seen: { revision: number | undefined; dirty: boolean }[] = [];
  let midBatch: unknown = null;
  h.session.subscribe(() => { const snapshot = h.session.snapshot(); seen.push({ revision: snapshot.revision?.value, dirty: snapshot.dirty }); });
  h.engine.executeBatch = async (_steps, control): Promise<DocxEngineBatchResult> => {
    const armed = control.arm(); if (!armed.ok) return { ok: false, code: armed.code, step: null, rolledBack: false };
    h.f.emit('change');
    h.f.emit('state');
    h.f.emit('user-selection');
    midBatch = h.session.acknowledgeSaved(receipt);
    return { ok: true };
  };
  const result = value(await h.session.applyEdits([{ edit: 'bold' }], { expectedRevision: h.revision }));
  assert.deepEqual(midBatch, { ok: false, code: 'busy' });
  assert.equal(result.value, h.revision.value + 1);
  assert.deepEqual(seen, [{ revision: h.revision.value + 1, dirty: true }]);
});

test('a composition revokes a retained selection intent, even after it ends without a change', async () => {
  const h = await opened();
  h.f.selection = 'caret'; h.f.emit('user-selection');
  const intent = captureSelectionIntent(h.session, () => true);
  assert(intent);
  assert(intent.valid(h.session));
  h.f.composing = true; h.f.emit('composition');
  assert.equal(intent.valid(h.session), false, 'invalid while composing');
  h.f.composing = false; h.f.emit('composition');
  assert.equal(intent.valid(h.session), false, 'still invalid after the composition ended');
});
