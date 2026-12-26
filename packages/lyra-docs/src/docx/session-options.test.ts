import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { deferred, fixture, opened, refusal, value } from '../../test/session-fixture.js';
import { createInternalDocxSession } from './session.js';
import type { DocxRevision, DocxSerializationOptions, DocxSource } from './types.js';

const malformed = (value: unknown) => value as DocxSerializationOptions;

test('save and export refuse malformed options without throwing or discarding the current receipt', async () => {
  const { session, revision } = await opened();
  const receipt = value(await session.save());
  for (const [label, options] of [
    ['null options', null],
    ['a primitive', 1],
    ['a malformed revision', { expectedRevision: { documentId: revision.documentId } }],
    ['a revision of the wrong type', { expectedRevision: 'latest' }],
  ] as const) {
    refusal(await session.save(malformed(options)), 'invalid-option');
    refusal(await session.exportBytes(malformed(options)), 'invalid-option');
    assert.equal(session.snapshot().activity, null, label);
  }
  value(session.acknowledgeSaved(receipt));
  refusal(await session.save({ expectedRevision: { documentId: revision.documentId, value: revision.value + 1 } as DocxRevision }), 'stale-revision');
});

test('open, save and export refuse unknown option keys before changing state', async () => {
  const { f, create } = fixture(), unopened = value(create());
  refusal(await unopened.open({ kind: 'blank' }, malformed({ expectedRevision: { documentId: 'x', value: 0 } })), 'invalid-option');
  refusal(await unopened.open({ kind: 'blank' }, malformed({ extra: true })), 'invalid-option');
  assert.equal(f.opens, 0);
  const { session, revision } = await opened();
  for (const [label, options] of [
    ['misspelled revision key', { revision }],
    ['misspelled abort signal key', { abortSignal: new AbortController().signal }],
    ['unexpected extra key', { expectedRevision: revision, extra: true }],
  ] as const) {
    refusal(await session.save(malformed(options)), 'invalid-option');
    refusal(await session.exportBytes(malformed(options)), 'invalid-option');
    assert.equal(session.snapshot().activity, null, label);
  }
});

test('opening refuses malformed options and reads the caller source exactly once', async () => {
  const { f, create } = fixture(), session = value(create());
  refusal(await session.open({ kind: 'blank' }, malformed(null)), 'invalid-option');
  assert.equal(f.opens, 0);
  let reads = 0;
  const source = { kind: 'docx', get bytes() { return ++reads === 1 ? new Uint8Array([1, 2]) : new Uint8Array(17 * 1024 * 1024); } };
  value(await session.open(source as DocxSource));
  assert.equal(reads, 1);
  assert.deepEqual(f.source, { kind: 'docx', bytes: new Uint8Array([1, 2]) });
});

test('opening accepts bytes and signals from another realm', async () => {
  const { f, create } = fixture(), session = value(create());
  const foreign = runInNewContext('new Uint8Array([4, 5, 6])') as Uint8Array;
  assert.equal(foreign instanceof Uint8Array, false);
  value(await session.open({ kind: 'docx', bytes: foreign }, { signal: new AbortController().signal }));
  assert.deepEqual(f.source, { kind: 'docx', bytes: new Uint8Array([4, 5, 6]) });
});

test('a save that rejects after destruction outran it settles without an unhandled rejection', async () => {
  const { f, session } = await opened();
  const unhandled: unknown[] = [];
  const record = (reason: unknown) => { unhandled.push(reason); };
  process.on('unhandledRejection', record);
  try {
    f.saveGate = deferred();
    const pending = session.save();
    session.destroy();
    refusal(await pending, 'destroyed');
    f.saveGate.reject(new Error('late engine failure'));
    await new Promise<void>(resolve => setImmediate(resolve));
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(unhandled.length, 0);
  } finally { process.off('unhandledRejection', record); }
});

test('createInternalDocxSession refuses non-object options without touching the port', () => {
  const { port } = fixture();
  refusal(createInternalDocxSession(null as never, port), 'invalid-option');
});
