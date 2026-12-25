import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createUIMessageStream, readUIMessageStream, type UIMessage, type UIMessageChunk } from 'ai';
import { adaptAiSdkMessage, type MessagePart } from '@aceshooting/lyra-ui/ai';
import { LyraGenAiSdkBridge } from './ai-sdk.js';
import type { LyraGenCatalog, LyraGenView } from './types.js';

const catalog: LyraGenCatalog = { id: 'sdk-answer', version: '1', components: {
  text: { tag: 'p', text: true, properties: {} },
} };
const view = (revision = 0, text = 'Generated answer'): LyraGenView => ({
  version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'answer-view', revision,
  root: { id: 'summary', type: 'text', text },
});
const bridge = (limits?: Parameters<typeof options>[0]) => new LyraGenAiSdkBridge(options(limits));
function options(limits?: { maxBytes?: number }) {
  return { messageId: 'answer', catalog, dataNames: ['view'], toolNames: ['show_view'], ...(limits ? { limits } : {}) };
}
function data(document: unknown, id = 'view-data', name = 'view'): MessagePart { return { id, type: 'data', name, data: document, state: 'complete' }; }

// The exact ai devDependency builds snapshots from its public UIMessageChunk API.
async function snapshots(chunks: UIMessageChunk[], previous?: UIMessage): Promise<UIMessage[]> {
  const stream = new ReadableStream<UIMessageChunk>({ start(controller) {
    for (const chunk of chunks) controller.enqueue(chunk);
    controller.close();
  } });
  const output: UIMessage[] = [];
  for await (const message of readUIMessageStream({ stream, message: previous, terminateOnError: true })) output.push(message);
  return output;
}
function adapted(message: UIMessage) {
  const output = adaptAiSdkMessage(message);
  assert.notEqual(output, null, 'Official SDK snapshot must pass the adapter boundary');
  return output!;
}

test('the documented SDK writer and reader route produces an admitted generated data answer', async () => {
  const selected = bridge();
  const stream = createUIMessageStream({ execute: ({ writer }) => {
    writer.write({ type: 'start', messageId: 'answer' });
    writer.write({ type: 'data-view', id: 'view-data', data: view() });
    writer.write({ type: 'finish', finishReason: 'stop' });
  } });
  let result: ReturnType<LyraGenAiSdkBridge['resolve']>;
  for await (const message of readUIMessageStream({ stream, terminateOnError: true })) {
    for (const part of adapted(message).parts ?? []) result = selected.resolve(part);
  }
  assert.equal(result?.status, 'ready');
  assert.equal(result?.document?.surfaceId, 'answer-view');
});

test('pinned SDK data snapshots replace by id and retain existing neighboring mappings', async () => {
  const messages = await snapshots([
    { type: 'start', messageId: 'answer' },
    { type: 'text-start', id: 'prose' },
    { type: 'text-delta', id: 'prose', delta: 'Here is the answer.' },
    { type: 'text-end', id: 'prose' },
    { type: 'data-notification', transient: true, data: { status: 'working' } },
    { type: 'data-view', id: 'view-data', data: view() },
    { type: 'data-view', id: 'view-data', data: view(1, 'Updated answer') },
    { type: 'source-url', sourceId: 'reference', url: 'https://example.com/reference', title: 'Reference' },
    { type: 'finish', finishReason: 'stop' },
  ]);
  const selected = bridge();
  const generated = messages.flatMap(message => adapted(message).parts?.map(part => selected.resolve(part)).filter(part => part !== undefined) ?? []);
  assert.equal(generated.every(part => part.status === 'ready'), true);
  const final = adapted(messages.at(-1)!);
  assert.deepEqual(final.parts?.map(part => part.type), ['text', 'data', 'citation']);
  assert.equal(final.parts?.[0]?.type === 'text' && final.parts[0].text, 'Here is the answer.');
  assert.equal(final.parts?.[1]?.id, 'view-data');
  assert.equal(final.parts?.[1]?.state, 'complete');
  assert.equal(generated.at(-1)?.document?.root.text, 'Updated answer');
  assert.equal(adaptAiSdkMessage(messages.at(-1), { maxBytes: 16 }), null);
});

test('pinned SDK streamed tool input stays inert until input-available and keeps its invocation identity', async () => {
  const document = view();
  const source = JSON.stringify(document);
  const messages = await snapshots([
    { type: 'start', messageId: 'answer' },
    { type: 'tool-input-start', toolCallId: 'view-call', toolName: 'show_view' },
    { type: 'tool-input-delta', toolCallId: 'view-call', inputTextDelta: source.slice(0, 80) },
    { type: 'tool-input-delta', toolCallId: 'view-call', inputTextDelta: source.slice(80) },
    { type: 'tool-input-available', toolCallId: 'view-call', toolName: 'show_view', input: document },
    { type: 'tool-output-available', toolCallId: 'view-call', output: { accepted: true } },
    { type: 'finish', finishReason: 'stop' },
  ]);
  const selected = bridge();
  const calls = messages.map(message => adapted(message).parts?.find(part => part.type === 'tool-call')).filter(part => part !== undefined);
  assert.equal(new Set(calls.map(part => part.id)).size, 1);
  let safe: LyraGenView | undefined;
  for (const call of calls) {
    const result = selected.resolve(call)!;
    if (call.metadata?.['aiSdkInputState'] === 'input-streaming') {
      assert.equal(result.status, 'loading');
      assert.equal(result.document, undefined);
    } else {
      assert.equal(result.status, 'ready');
      if (safe) assert.equal(result.document, safe);
      safe = result.document;
    }
  }
  assert.equal(safe?.root.text, 'Generated answer');
  const firstToolMessage = messages.find(message => message.parts.some(part => part.type === 'tool-show_view'));
  assert.deepEqual(adapted(firstToolMessage!).parts?.map(part => part.type), ['tool-call']);
  const final = adapted(messages.at(-1)!);
  assert.deepEqual(final.parts?.map(part => part.type), ['tool-call', 'tool-result']);
  assert.equal(final.parts?.[1]?.type === 'tool-result' && final.parts[1].invocationId, 'view-call');
});

test('pinned SDK resumes persisted partial JSON tool input without admitting unfinished controls', async () => {
  const document = view();
  const source = JSON.stringify(document);
  for (const dynamic of [false, true]) {
    const selected = bridge();
    const first = await snapshots([
      { type: 'start', messageId: 'answer' },
      { type: 'tool-input-start', toolCallId: 'resumed-view', toolName: 'show_view', dynamic },
      { type: 'tool-input-delta', toolCallId: 'resumed-view', inputTextDelta: source.slice(0, 80) },
    ]);
    const persisted = structuredClone(first.at(-1)!);
    const before = adapted(persisted).parts?.find(part => part.type === 'tool-call');
    assert.notEqual(before, undefined);
    assert.equal(selected.resolve(before!)?.status, 'loading');
    const continued = await snapshots([
      { type: 'tool-input-delta', toolCallId: 'resumed-view', inputTextDelta: source.slice(80) },
      { type: 'tool-input-available', toolCallId: 'resumed-view', toolName: 'show_view', input: document, dynamic },
    ], persisted);
    assert.ok(continued.length > 0, 'The SDK must publish resumed input snapshots');
    let sawStreaming = false;
    let ready = false;
    for (const message of continued) {
      const part = adapted(message).parts?.find(part => part.type === 'tool-call');
      assert.equal(part?.id, before!.id);
      const result = selected.resolve(part!)!;
      if (part?.metadata?.['aiSdkInputState'] === 'input-streaming') {
        sawStreaming = true;
        assert.equal(result.status, 'loading');
        assert.equal(result.document, undefined);
        assert.deepEqual(part.type === 'tool-call' && JSON.parse(JSON.stringify(part.invocation.args)), document);
      } else {
        assert.equal(result.status, 'ready');
        assert.equal(result.document?.surfaceId, document.surfaceId);
        ready = true;
      }
    }
    assert.equal(sawStreaming, true, 'The resumed delta must publish reconstructed streaming input');
    assert.equal(ready, true, 'The complete resumed input must reach the ready state');
  }
});

test('pinned SDK reader separates a new message identity from resumed history', async () => {
  const old = (await snapshots([
    { type: 'start', messageId: 'previous' },
    { type: 'data-view', id: 'old-view', data: view() },
  ])).at(-1)!;
  const nextDocument = { ...view(), surfaceId: 'next-view' };
  const next = await snapshots([
    { type: 'start', messageId: 'next' },
    { type: 'data-view', id: 'next-part', data: nextDocument },
    { type: 'finish', finishReason: 'stop' },
  ], old);
  assert.ok(next.length > 0, 'The SDK must publish the replacement message');
  const message = adapted(next.at(-1)!);
  assert.equal(message.id, 'next');
  assert.deepEqual(message.parts?.map(part => part.id), ['next-part']);
  const selected = new LyraGenAiSdkBridge({ messageId: 'next', catalog, dataNames: ['view'] });
  assert.equal(selected.resolve(message.parts![0]!)?.document?.surfaceId, 'next-view');
});

test('pinned SDK string tool input is rejected instead of being reparsed as a generated view', async () => {
  const messages = await snapshots([
    { type: 'start', messageId: 'answer' },
    { type: 'tool-input-available', toolCallId: 'string-view', toolName: 'show_view', input: JSON.stringify(view()) },
  ]);
  assert.ok(messages.length > 0);
  const call = adapted(messages.at(-1)!).parts?.find(part => part.type === 'tool-call');
  assert.notEqual(call, undefined);
  const result = bridge().resolve(call!)!;
  assert.equal(result.status, 'error');
  assert.equal(result.document, undefined);
});

test('pinned dynamic tool snapshots preserve denied and error outcomes without activating input', async () => {
  for (const terminal of [
    { type: 'tool-output-denied' as const, toolCallId: 'dynamic' },
    { type: 'tool-output-error' as const, toolCallId: 'dynamic', errorText: 'Not available' },
  ]) {
    const messages = await snapshots([
      { type: 'start', messageId: 'answer' },
      { type: 'tool-input-start', toolCallId: 'dynamic', toolName: 'show_view', dynamic: true },
      { type: 'tool-input-available', toolCallId: 'dynamic', toolName: 'show_view', input: view(), dynamic: true },
      terminal,
    ]);
    const final = adapted(messages.at(-1)!);
    const call = final.parts?.find(part => part.type === 'tool-call');
    assert.notEqual(call, undefined);
    assert.equal(bridge().resolve(call!)?.status, 'error');
  }
});

test('default selection and unknown neighbors delegate; selected invalid views fail closed', () => {
  const selected = bridge();
  assert.equal(new LyraGenAiSdkBridge({ messageId: 'answer', catalog }).resolve(data(view())), undefined);
  assert.equal(selected.resolve({ id: 'prose', type: 'text', text: 'Keep me' }), undefined);
  assert.equal(selected.resolve({ id: 'other', type: 'data', name: 'unknown', data: view() }), undefined);
  assert.equal(selected.resolve({ id: 'widget', type: 'data', name: 'view', widget: {} }), undefined);
  for (const document of [null, { ...view(), catalog: { id: 'unknown', version: '1' } },
    { ...view(), root: { id: 'script', type: 'script', text: 'unsafe' } },
    JSON.parse('{"__proto__":{"unsafe":true}}')]) {
    const result = selected.resolve(data(document));
    assert.equal(result?.status, 'error');
    assert.equal(result?.document, undefined);
    assert.ok(result!.diagnostics.length > 0);
  }
});

test('unchanged snapshots share validated identity; revisions and interruption retain safe boundaries', () => {
  const selected = bridge();
  const source = view();
  const ready = selected.resolve(data(source))!;
  assert.equal(ready.status, 'ready');
  assert.equal(selected.resolve(data(structuredClone(source)))?.document, ready.document);
  assert.equal(selected.resolve(data(source, 'duplicate-part'))?.diagnostics[0]?.code, 'identity.conflict');
  assert.equal(selected.resolve(data(view(0, 'Conflicting content')))?.status, 'error');
  assert.equal(selected.resolve(data({ ...view(1), surfaceId: 'different' }))?.status, 'error');
  const interrupted = selected.resolve({ ...data(view()), state: 'interrupted', interruption: { resumable: true, reason: 'Reconnect' } });
  assert.equal(interrupted?.status, 'interrupted');
  assert.equal(interrupted?.resumable, true);
  assert.equal(interrupted?.document, ready.document);
  assert.equal(selected.resolve(data(view(1, 'New revision')))?.document?.revision, 1);
  assert.equal(selected.resolve(data(view()))?.status, 'error');
  selected.reset();
  assert.equal(selected.resolve({ ...data(view()), state: 'interrupted' })?.document, undefined);
  assert.equal(selected.resolve(data(view()))?.status, 'ready');
});

test('combined retained content stays bounded and a rejected part cannot displace an admitted one', () => {
  const selected = bridge({ maxBytes: 512 });
  const first = selected.resolve(data(view(0, 'x'.repeat(140)), 'first'));
  assert.equal(first?.status, 'ready');
  const second = selected.resolve(data({ ...view(0, 'y'.repeat(140)), surfaceId: 'second-view' }, 'second'));
  assert.equal(second?.status, 'error');
  assert.equal(second?.diagnostics[0]?.code, 'limit.bytes');
  assert.equal(selected.resolve(data(view(0, 'x'.repeat(140)), 'first'))?.document, first?.document);
});

test('data parts reconcile by name and id, as the SDK replaces parts with the same type and id', () => {
  const selected = new LyraGenAiSdkBridge({ ...options(), dataNames: ['view', 'panel'] });
  const first = selected.resolve(data(view(), 'shared'));
  const other = selected.resolve(data({ ...view(), surfaceId: 'panel-view' }, 'shared', 'panel'));
  assert.equal(first?.status, 'ready');
  assert.equal(other?.status, 'ready');
  assert.equal(selected.resolve(data(view(1, 'Next'), 'shared'))?.document?.revision, 1);
  assert.equal(selected.resolve(data(view(2), 'shared', 'panel'))?.diagnostics[0]?.code, 'identity.conflict');
});

test('raw onData chunks: persistent chunks reconcile like parts; transient chunks advance without replacing history', () => {
  const selected = bridge();
  const persistent: UIMessageChunk = { type: 'data-view', id: 'view-data', data: view() };
  const ready = selected.resolveData(persistent);
  assert.equal(ready?.status, 'ready');
  assert.equal(ready?.transient, undefined);
  const live: UIMessageChunk = { type: 'data-view', id: 'view-data', data: view(3, 'Live'), transient: true };
  const transient = selected.resolveData(live);
  assert.equal(transient?.status, 'ready');
  assert.equal(transient?.transient, true);
  assert.equal(transient?.document?.revision, 3);
  assert.equal(selected.resolveData({ ...live, data: view(2) })?.diagnostics[0]?.code, 'revision.conflict');
  const anonymous = selected.resolveData({ type: 'data-view', data: view(4, 'Anonymous'), transient: true });
  assert.equal(anonymous?.partId, 'view-data');
  assert.equal(anonymous?.document?.revision, 4);
  // Persisted history is reconciled against persisted parts only, so replaying it stays valid.
  assert.equal(selected.resolve(data(view()))?.document, ready?.document);
  assert.equal(selected.resolve(data(view(1, 'Persisted')))?.document?.revision, 1);
  assert.equal(selected.resolveData({ type: 'data-view', id: 'intruder', data: view(9), transient: true })?.diagnostics[0]?.code, 'identity.conflict');
  assert.equal(selected.resolveData({ type: 'data-view', data: view(9) })?.diagnostics[0]?.code, 'identity.invalid');
  assert.equal(selected.resolveData({ type: 'data-view', id: 'view-data', data: { ...view(9), root: { id: 'x', type: 'script' } }, transient: true })?.status, 'error');
  assert.equal(selected.resolveData({ type: 'data-other', id: 'x', data: view() }), undefined);
  assert.equal(selected.resolveData({ type: 'text-delta', id: 'x', delta: 'x' }), undefined);
  assert.equal(selected.resolveData(null), undefined);
  selected.reset();
  assert.equal(selected.resolveData({ ...live, data: view(2) })?.status, 'ready');
});

test('resolveData ignores revoked or throwing chunk proxies', () => {
  const selected = bridge();
  const revoked = Proxy.revocable({ type: 'data-view', data: view() }, {});
  revoked.revoke();
  assert.equal(selected.resolveData(revoked.proxy), undefined);
  const hostile = new Proxy({ type: 'data-view', data: view() }, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(selected.resolveData(hostile), undefined);
});

test('an interrupted part keeps the isolated metadata of its retained view', () => {
  const isolating: LyraGenCatalog = { id: catalog.id, version: catalog.version, components: { ...catalog.components, stack: { tag: 'div', properties: {}, children: true } } };
  const selected = new LyraGenAiSdkBridge({ ...options(), catalog: isolating, recovery: 'isolate' });
  const document = { ...view(), root: { id: 'root', type: 'stack', children: [{ id: 'ok', type: 'text', text: 'Fine' }, { id: 'bad', type: 'no-such-role' }] } };
  const ready = selected.resolve(data(document));
  assert.equal(ready?.status, 'ready');
  assert.ok(ready?.isolated?.length);
  const interrupted = selected.resolve({ ...data(document), state: 'interrupted' });
  assert.equal(interrupted?.isolated, ready?.isolated);
});

test('transient revisions cannot roll back when a persistent owner registers later', () => {
  const selected = bridge();
  assert.equal(selected.resolveData({ type: 'data-view', transient: true, data: view(5) })?.status, 'ready');
  assert.equal(selected.resolve(data(view(1), 'persisted'))?.status, 'ready');
  assert.equal(selected.resolveData({ type: 'data-view', transient: true, data: view(2) })?.status, 'error');
  assert.equal(selected.resolveData({ type: 'data-view', transient: true, data: view(6) })?.status, 'ready');
});

test('an SDK bridge needs a bounded message identity and refuses parts and chunks without one', () => {
  for (const messageId of ['', 7, 'x'.repeat(1025)]) assert.throws(() => new LyraGenAiSdkBridge({ ...options(), messageId: messageId as string }), TypeError);
  for (const id of ['', 7, 'x'.repeat(1025)]) {
    assert.equal(bridge().resolve(data(view(), id as string))?.diagnostics[0]?.code, 'identity.invalid');
    assert.equal(bridge().resolveData({ type: 'data-view', id: id as string, data: view() })?.diagnostics[0]?.code, 'identity.invalid');
  }
  assert.equal(bridge().resolve({ ...data(view()), state: 'streaming' })?.status, 'loading');
  assert.equal(bridge().resolveData({ type: 'data-view', id: 'x' }), undefined, 'a chunk without data is not a view');
});

test('transient views are checked like stored ones: invalid, another surface, too many surfaces, a contained part', () => {
  const selected = bridge();
  const chunk = (document: unknown, id?: string) => ({ type: 'data-view', data: document, transient: true, ...(id ? { id } : {}) });
  assert.deepEqual([selected.resolveData(chunk({ no: 'view' }))?.status, selected.resolveData(chunk({ no: 'view' }))?.partId], ['error', '']);
  assert.equal(selected.resolve(data(view()))?.status, 'ready');
  assert.equal(selected.resolveData(chunk({ ...view(3), surfaceId: 'elsewhere' }, 'view-data'))?.diagnostics[0]?.code, 'revision.conflict');
  const small = new LyraGenAiSdkBridge({ ...options(), limits: { maxNodes: 20 } });
  const codes = Array.from({ length: 21 }, (_, index) => small.resolveData(chunk({ ...view(), surfaceId: `s${index}` }))?.diagnostics[0]?.code);
  assert.deepEqual([codes[19], typeof codes[20]], [undefined, 'string']);
  const stack: LyraGenCatalog = { ...catalog, components: { ...catalog.components, stack: { tag: 'div', properties: {}, children: true } } };
  const contained = new LyraGenAiSdkBridge({ ...options(), catalog: stack, recovery: 'isolate' }).resolveData(chunk({ ...view(), root: { id: 'r', type: 'stack', children: [{ id: 'ok', type: 'text', text: 'x' }, { id: 'bad', type: 'text', props: { nope: 1 } }] } }));
  assert.equal(contained?.status, 'ready');
  assert.equal(contained?.isolated?.length, 1);
});

test('only plain frozen data is taken as unchanged; shared, classed and computed members are read again', () => {
  const root = Object.freeze({ id: 'summary', type: 'text', text: 'Generated answer' });
  const shared = Object.freeze({ id: catalog.id, version: catalog.version });
  const selected = bridge();
  assert.equal(selected.resolve(data(Object.freeze({ ...view(), catalog: shared, root })))?.status, 'ready');
  let reads = 0;
  const computed = Object.freeze({ ...view(1), get root() { reads++; return root; } });
  assert.equal(bridge().resolve(data(computed))?.status, 'error');
  assert.equal(reads, 0, 'an accessor is never run');
  assert.equal(bridge().resolve(data(Object.freeze(Object.assign(Object.create({ inherited: 1 }) as object, view()))))?.status, 'error');
});
