import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deferred, opened, refusal, value } from '../../test/session-fixture.js';
import type { DocxResult, DocxRevision, DocxSession } from './types.js';

function byteExporter(session: DocxSession) {
  const method = Reflect.get(session, 'exportBytes') as
    (options?: { signal?: AbortSignal; expectedRevision?: DocxRevision }) => Promise<DocxResult<Uint8Array>>;
  assert.equal(typeof method, 'function', 'the public session exposes exportBytes');
  return method.bind(session);
}

test('byte exports return an independent copy and retain the latest real receipt', async () => {
  const { f, session } = await opened();
  const exportBytes = byteExporter(session);
  f.emit('change');
  const receipt = value(await session.save());
  const bytes = value(await exportBytes({ expectedRevision: receipt.revision }));
  assert.deepEqual(bytes, f.output);
  bytes.fill(0);
  assert.deepEqual(receipt.bytes, new Uint8Array([9, 8, 7]));
  assert.deepEqual(f.output, receipt.bytes);
  assert.equal(session.snapshot().dirty, true);
  value(session.acknowledgeSaved(receipt));
  assert.equal(session.snapshot().dirty, false);
});

test('refused and canceled exports preserve the current receipt and hold the serialization barrier until settlement', async () => {
  const { f, session, revision } = await opened();
  const exportBytes = byteExporter(session);
  f.emit('change');
  const receipt = value(await session.save());
  refusal(await exportBytes({ expectedRevision: revision }), 'stale-revision');
  f.saveGate = deferred();
  const aborted = new AbortController();
  const pending = exportBytes({ signal: aborted.signal });
  assert.equal(session.snapshot().activity, 'saving');
  refusal(await session.save(), 'busy');
  aborted.abort();
  refusal(await exportBytes(), 'busy');
  f.saveGate.resolve(f.output);
  refusal(await pending, 'aborted');
  f.saveGate = deferred();
  const failed = exportBytes();
  f.saveGate.reject(new Error('serialization failed'));
  refusal(await failed, 'save-failed');
  assert.equal(session.snapshot().activity, null);
  assert.equal(session.snapshot().dirty, true);
  value(session.acknowledgeSaved(receipt));
});

test('a host can acknowledge its persisted save while a byte export is pending', async () => {
  const { f, session } = await opened();
  const exportBytes = byteExporter(session);
  f.emit('change');
  const receipt = value(await session.save());
  f.saveGate = deferred();
  const pending = exportBytes();
  value(session.acknowledgeSaved(receipt));
  f.saveGate.resolve(f.output);
  assert.deepEqual(value(await pending), f.output);
  assert.equal(session.snapshot().dirty, false);
});

test('a save waits for an accepted paste and contains it', async () => {
  const { f, engine, session, revision } = await opened();
  let paste: ReturnType<typeof deferred<void>> | null = deferred<void>();
  engine.pendingInput = () => paste?.promise ?? null;
  const saving = session.save();
  f.emit('change');
  const { resolve } = paste; paste = null; resolve();
  const receipt = value(await saving);
  assert.equal(receipt.revision.value, revision.value + 1);
  value(session.acknowledgeSaved(receipt));
  assert.equal(session.snapshot().dirty, false);

  let lost = true;
  engine.takeLostInput = () => { const was = lost; lost = false; return was; };
  refusal(await session.save(), 'save-failed');
  value(await session.save());

  paste = deferred<void>();
  const aborted = new AbortController(), canceled = session.save({ signal: aborted.signal });
  assert.equal(session.snapshot().activity, 'saving');
  refusal(await session.exportBytes(), 'busy');
  // The paste is never ready: neither a canceled request nor a destroyed session waits for it.
  aborted.abort();
  refusal(await canceled, 'aborted');
  assert.equal(session.snapshot().activity, null, 'the session takes requests again');
  const stale = session.save({ expectedRevision: session.snapshot().revision! });
  f.emit('change');
  paste.resolve(); paste = null;
  refusal(await stale, 'stale-revision');
  paste = deferred<void>();
  const destroyed = session.exportBytes();
  session.destroy();
  refusal(await destroyed, 'destroyed');
});
