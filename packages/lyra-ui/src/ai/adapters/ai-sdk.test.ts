import { expect } from '@open-wc/testing';
import { adaptAiSdkMessage } from './ai-sdk.js';

function requireAdaptedMessage(input: unknown): NonNullable<ReturnType<typeof adaptAiSdkMessage>> {
  const message = adaptAiSdkMessage(input);
  if (!message) throw new Error('Expected a valid AI SDK message fixture');
  return message;
}

it('maps AI SDK-style ordered parts without requiring the vendor package', () => {
  const message = requireAdaptedMessage({
    id: 'message-1',
    role: 'assistant',
    metadata: { model: 'example-model' },
    parts: [
      { type: 'reasoning', text: 'Checking the report', state: 'done' },
      { type: 'text', text: 'Revenue increased.' },
      {
        type: 'tool-search',
        toolCallId: 'call-1',
        state: 'output-available',
        input: { query: 'revenue' },
        output: { hits: 2 },
      },
      { type: 'source-document', sourceId: 'doc-1', title: 'Annual report', filename: 'report.pdf' },
      { type: 'data-chart', data: { values: [1, 2, 3] } },
    ],
  });

  expect(message.parts).to.have.lengthOf(6);
  expect(message.parts?.map((part) => part.type)).to.deep.equal([
    'reasoning',
    'text',
    'tool-call',
    'tool-result',
    'citation',
    'data',
  ]);
  expect(message.parts?.[2]).to.deep.include({ type: 'tool-call', state: 'complete' });
  expect(message.metadata).to.deep.equal({ model: 'example-model' });
});

it('falls back safely for malformed roles and part values', () => {
  const message = requireAdaptedMessage({
    id: 'message-2',
    role: 'unexpected',
    parts: [{ type: 'text', text: 42 }, null, 'bad'],
  });
  expect(message.role).to.equal('assistant');
  expect(message.parts).to.deep.equal([]);
});

it('maps dynamic and named tool parts across pending, running, success, and error states', () => {
  const message = requireAdaptedMessage({
    id: 'message-tools',
    role: 'assistant',
    parts: [
      {
        type: 'dynamic-tool',
        toolName: 'weather',
        state: 'approval-requested',
        input: null,
      },
      {
        type: 'tool-search',
        toolCallId: 'call-error',
        state: 'output-error',
        input: { query: 'Lyra' },
        errorText: 'Search failed',
      },
      {
        type: 'tool-calculate',
        toolCallId: 'call-running',
        state: 'input-streaming',
        input: { expression: '1 + 1' },
      },
    ],
  });

  expect(message.parts).to.have.lengthOf(4);
  expect(message.parts?.[0]).to.deep.include({
    id: 'message-tools:tool:0:call',
    type: 'tool-call',
    state: 'streaming',
    invocation: {
      id: 'message-tools:tool:0',
      name: 'weather',
      args: {},
      status: 'pending',
    },
  });
  expect(message.parts?.[1]).to.deep.nested.include({
    type: 'tool-call',
    state: 'complete',
    'invocation.status': 'error',
    'invocation.error': 'Search failed',
  });
  expect(message.parts?.[2]).to.deep.include({
    type: 'tool-result',
    state: 'complete',
    invocationId: 'call-error',
    name: 'search',
    error: 'Search failed',
  });
  expect(message.parts?.[3]).to.deep.nested.include({
    type: 'tool-call',
    state: 'streaming',
    'invocation.status': 'running',
  });
});

it('maps tool outputs, including falsy result values', () => {
  const message = requireAdaptedMessage({
    id: 'message-output',
    role: 'assistant',
    parts: [
      {
        type: 'dynamic-tool',
        toolName: 'counter',
        toolCallId: 'call-0',
        state: 'output-available',
        input: [],
        output: 0,
      },
    ],
  });

  expect(message.parts).to.have.lengthOf(2);
  expect(message.parts?.[0]).to.deep.nested.include({
    'invocation.name': 'counter',
    'invocation.status': 'success',
    'invocation.args': {},
  });
  expect(message.parts?.[1]).to.deep.include({
    type: 'tool-result',
    invocationId: 'call-0',
    result: 0,
  });
});

it('maps source and file parts with documented identifier and label fallbacks', () => {
  const message = requireAdaptedMessage({
    id: 'message-documents',
    role: 'system',
    parts: [
      { type: 'source-url', url: 'https://example.com/source' },
      { type: 'source-document', id: 'source-part', filename: 'report.pdf' },
      {
        type: 'file',
        id: 'attachment-1',
        filename: 'image.png',
        mediaType: 'image/png',
        url: 'blob:preview',
        state: 'done',
      },
      { type: 'file', id: 'attachment-2', name: 'notes.txt' },
    ],
  });

  expect(message.role).to.equal('system');
  expect(message.parts?.[0]).to.deep.nested.include({
    type: 'citation',
    'citation.sourceId': 'message-documents:part:0',
    'citation.label': 'https://example.com/source',
  });
  expect(message.parts?.[1]).to.deep.nested.include({
    'citation.sourceId': 'source-part',
    'citation.label': 'report.pdf',
  });
  expect(message.parts?.[2]).to.deep.include({
    type: 'attachment',
    state: 'complete',
    document: {
      id: 'attachment-1',
      name: 'image.png',
      mimeType: 'image/png',
      uri: 'blob:preview',
    },
  });
  expect(message.parts?.[3]).to.deep.include({
    type: 'attachment',
    state: 'streaming',
    document: {
      id: 'attachment-2',
      name: 'notes.txt',
    },
  });
});

it('drops unknown parts and applies safe fallbacks without disturbing valid neighbors', () => {
  const message = requireAdaptedMessage({
    id: 'message-mixed',
    role: 'user',
    parts: [
      {},
      { type: 42 },
      { type: 'unknown', value: 'ignored' },
      { type: 'dynamic-tool' },
      { type: 'file' },
      { type: 'text', id: 'valid-text', text: 'Kept', state: 'output-error' },
    ],
  });

  expect(message.role).to.equal('user');
  expect(message.parts).to.have.lengthOf(4);
  expect(message.parts?.map((part) => part.type)).to.deep.equal(['tool-call', 'attachment', 'text', 'error']);
  expect(message.parts?.[0]).to.deep.nested.include({
    'invocation.id': 'message-mixed:tool:3',
    'invocation.name': 'tool',
  });
  expect(message.parts?.[1]).to.deep.nested.include({
    'document.id': 'message-mixed:part:4',
    'document.name': 'message-mixed:part:4',
  });
  expect(message.parts?.[2]).to.deep.include({
    id: 'valid-text',
    text: 'Kept',
    state: 'complete',
  });
  expect(message.parts?.[3]).to.deep.include({
    id: 'valid-text:error',
    type: 'error',
    code: 'provider_part_error',
  });
});

it('fails closed for malformed provider messages without throwing', () => {
  for (const value of [null, undefined, [], 'message', { id: 42, role: 'assistant' }, { id: 'x', role: 'user', parts: {} }]) {
    expect(() => adaptAiSdkMessage(value as never)).not.to.throw();
    expect(adaptAiSdkMessage(value as never)).to.equal(null);
  }
});

it('recursively snapshots metadata, tool inputs, outputs, citations, and data', () => {
  const metadata = { nested: { model: 'original' } };
  const input = { nested: { query: 'original' } };
  const output = { nested: { hits: 1 } };
  const data = { nested: { value: 1 } };
  const source = { nested: { rank: 1 } };
  const message = requireAdaptedMessage({
    id: 'immutable',
    role: 'assistant',
    metadata,
    parts: [
      { type: 'tool-search', toolCallId: 'call', state: 'output-available', input, output },
      { type: 'source-document', id: 'source', title: 'Source', metadata: source },
      { type: 'data-chart', data },
    ],
  });
  metadata.nested.model = 'mutated';
  input.nested.query = 'mutated';
  output.nested.hits = 2;
  data.nested.value = 2;
  source.nested.rank = 2;

  expect(message?.metadata).to.deep.equal({ nested: { model: 'original' } });
  expect(message?.parts?.[0]).to.deep.nested.include({ 'invocation.args.nested.query': 'original' });
  expect(message?.parts?.[1]).to.deep.nested.include({ 'result.nested.hits': 1 });
  expect(message?.parts?.[2]).to.deep.nested.include({ 'citation.metadata.metadata.nested.rank': 1 });
  expect(message?.parts?.[3]).to.deep.nested.include({ 'data.nested.value': 1 });
});

it('rejects non-serializable nested provider values rather than retaining aliases', () => {
  const cyclic: Record<string, unknown> = {};
  cyclic['self'] = cyclic;
  const values = [
    { id: 'function', role: 'assistant', metadata: { callback: () => undefined } },
    { id: 'cycle', role: 'assistant', metadata: cyclic },
  ];
  for (const value of values) expect(adaptAiSdkMessage(value as never)).to.equal(null);
});

it('represents tool failures through domain error fields without a generic error stream state', () => {
  const message = requireAdaptedMessage({
    id: 'tool-error',
    role: 'assistant',
    parts: [{
      type: 'tool-search',
      toolCallId: 'call-error',
      state: 'output-error',
      input: {},
      errorText: 'failed',
    }],
  });
  expect(message?.parts?.map((part) => part.state)).to.deep.equal(['complete', 'complete']);
  expect(message?.parts?.[1]).to.deep.include({ type: 'tool-result', error: 'failed' });
});

it('honors a custom part limit without partially adapting oversized messages', () => {
  const accepted = adaptAiSdkMessage({
    id: 'within-limit',
    role: 'assistant',
    parts: [{ type: 'text', text: 'one' }],
  }, { maxParts: 1 });
  const rejected = adaptAiSdkMessage({
    id: 'over-limit',
    role: 'assistant',
    parts: [{ type: 'text', text: 'one' }, { type: 'text', text: 'two' }],
  }, { maxParts: 1 });

  expect(accepted?.parts).to.have.lengthOf(1);
  expect(rejected).to.equal(null);
});

it('preserves reasoning failures and source identifier label fallbacks', () => {
  const message = requireAdaptedMessage({
    id: 'fallbacks',
    role: 'assistant',
    parts: [
      { id: 'reasoning', type: 'reasoning', text: 'Unable to continue', state: 'output-error' },
      { type: 'source-document', sourceId: 'provider-source' },
    ],
  });

  expect(message?.parts?.[0]).to.deep.include({ type: 'reasoning', state: 'complete' });
  expect(message?.parts?.[1]).to.deep.include({
    id: 'reasoning:error',
    type: 'error',
    code: 'provider_part_error',
  });
  expect(message?.parts?.[2]).to.deep.nested.include({
    'citation.sourceId': 'provider-source',
    'citation.label': 'provider-source',
  });
});

it('accepts an omitted parts collection and rejects non-record metadata', () => {
  expect(adaptAiSdkMessage({ id: 'empty', role: 'user' })?.parts).to.deep.equal([]);
  expect(adaptAiSdkMessage({ id: 'bad-metadata', role: 'user', metadata: null } as never))
    .to.equal(null);
});

it('maps AI SDK tool denials to denied instead of a running call', () => {
  const message = requireAdaptedMessage({
    id: 'message-denials',
    role: 'assistant',
    parts: [
      { type: 'tool-search', toolCallId: 'denied', state: 'output-denied', input: { query: 'Lyra' } },
      {
        type: 'tool-search',
        toolCallId: 'rejected',
        state: 'approval-responded',
        input: {},
        approval: { id: 'a1', approved: false },
      },
      {
        type: 'tool-search',
        toolCallId: 'approved',
        state: 'approval-responded',
        input: {},
        approval: { id: 'a2', approved: true },
      },
      { type: 'tool-search', toolCallId: 'unanswered', state: 'approval-responded', input: {} },
    ],
  });

  expect(message.parts).to.have.lengthOf(4);
  expect(message.parts?.map((part) => part.type)).to.deep.equal(['tool-call', 'tool-call', 'tool-call', 'tool-call']);
  expect(message.parts?.[0]).to.deep.nested.include({
    id: 'denied:call',
    state: 'complete',
    'invocation.status': 'denied',
  });
  expect(message.parts?.[1]).to.deep.nested.include({ state: 'streaming', 'invocation.status': 'denied' });
  expect(message.parts?.[2]).to.deep.nested.include({ state: 'streaming', 'invocation.status': 'running' });
  expect(message.parts?.[3]).to.deep.nested.include({ state: 'streaming', 'invocation.status': 'running' });
});

it('drops a tool part without a name and keeps partial output beside a tool error', () => {
  const message = requireAdaptedMessage({
    id: 'message-tools',
    role: 'assistant',
    parts: [
      { type: 'tool-' },
      { type: 'tool-search', toolCallId: 'call-1', state: 'output-error', errorText: 'Timed out', output: { partial: true } },
    ],
  });
  expect(message.parts?.map((part) => part.type)).to.deep.equal(['tool-call', 'tool-result']);
  expect(message.parts?.[1]).to.deep.include({ type: 'tool-result', error: 'Timed out', result: { partial: true } });
});

it('accepts documented optional undefined fields from SDK snapshots without relaxing payload validation', () => {
  const message = adaptAiSdkMessage({
    id: 'sdk-snapshot', role: 'assistant', metadata: undefined,
    parts: [
      { type: 'text', text: 'Answer', state: 'streaming', providerMetadata: undefined },
      { type: 'tool-show_view', toolCallId: 'view-call', state: 'input-streaming',
        input: undefined, output: undefined, errorText: undefined, rawInput: undefined,
        providerExecuted: undefined, preliminary: undefined, title: undefined },
      { type: 'data-view', id: undefined, data: { value: 1 } },
    ],
  });
  expect(message?.parts).to.have.lengthOf(3);
  expect(message?.parts?.[1]).to.deep.nested.include({ 'metadata.aiSdkInputState': 'input-streaming' });
  expect(message?.parts?.[2]).to.deep.include({ type: 'data', name: 'view', state: 'complete' });
  expect(adaptAiSdkMessage({ id: 'bad-data', role: 'assistant', parts: [{ type: 'data-view', data: undefined }] })).to.equal(null);
  expect(adaptAiSdkMessage({ id: 'bad-input', role: 'assistant', parts: [
    { type: 'tool-show_view', input: { nested: undefined } },
  ] })).to.equal(null);
  expect(adaptAiSdkMessage({ id: 'bad-metadata', role: 'assistant', metadata: { nested: undefined } })).to.equal(null);
});

it('does not invoke optional SDK property accessors or normalize non-plain records', () => {
  let getterCalls = 0;
  const part = { type: 'text', text: 'Unsafe', get providerMetadata() { getterCalls++; return undefined; } };
  expect(adaptAiSdkMessage({ id: 'accessor', role: 'assistant', parts: [part] })).to.equal(null);
  expect(getterCalls).to.equal(0);
  expect(adaptAiSdkMessage(new class { id = 'class'; role = 'assistant'; metadata = undefined; parts = []; }())).to.equal(null);
});


for (const trap of ['ownKeys', 'getOwnPropertyDescriptor', 'getPrototypeOf'] as const) {
  it(`rejects a provider snapshot whose ${trap} trap throws without affecting the next message`, () => {
    const source = { id: 'proxy', role: 'assistant', parts: [{ type: 'text', text: 'Answer' }] };
    const hostile = new Proxy(source, { [trap]: () => { throw new Error('Provider reflection unavailable'); } });
    expect(adaptAiSdkMessage(hostile)).to.equal(null);
    expect(adaptAiSdkMessage(source)?.parts).to.deep.equal([
      { id: 'proxy:part:0', type: 'text', text: 'Answer', state: 'streaming' },
    ]);
    expect(source.parts).to.deep.equal([{ type: 'text', text: 'Answer' }]);
  });
}

it('rejects normalization that exhausts its node budget before copying records or parts', () => {
  const source = { id: 'budget', role: 'assistant', parts: [{ type: 'text', text: 'Answer' }] };
  for (const maxNodes of [1, 3, 5]) expect(adaptAiSdkMessage(source, { maxNodes })).to.equal(null);
  expect(adaptAiSdkMessage(source, { maxNodes: 100 })?.parts?.[0]).to.include({ type: 'text', text: 'Answer' });
});

it('rejects accessor-backed part slots without invoking them', () => {
  let reads = 0;
  const parts: unknown[] = [];
  Object.defineProperty(parts, '0', { enumerable: true, configurable: true, get() { reads++; return { type: 'text', text: 'Unsafe' }; } });
  expect(adaptAiSdkMessage({ id: 'parts', role: 'assistant', parts })).to.equal(null);
  expect(reads).to.equal(0);
});

it('normalizes frozen SDK snapshots without changing their optional undefined fields', () => {
  const part = Object.freeze({ type: 'text', text: 'Answer', providerMetadata: undefined });
  const parts = Object.freeze([part]);
  const source = Object.freeze({ id: 'frozen', role: 'assistant', metadata: undefined, parts });
  expect(adaptAiSdkMessage(source)?.parts).to.deep.equal([
    { id: 'frozen:part:0', type: 'text', text: 'Answer', state: 'streaming' },
  ]);
  expect(Object.hasOwn(source, 'metadata')).to.equal(true);
  expect(Object.hasOwn(part, 'providerMetadata')).to.equal(true);
  expect(Object.isFrozen(source.parts)).to.equal(true);
});

it('accepts optional parts: undefined while rejecting accessor-backed parts', () => {
  const adapted = adaptAiSdkMessage({ id: 'no-parts', role: 'assistant', parts: undefined });
  expect(adapted).to.deep.equal({ id: 'no-parts', role: 'assistant', status: 'sent', parts: [] });

  let reads = 0;
  const accessorMessage = {
    id: 'accessor-parts',
    role: 'assistant',
    get parts() {
      reads += 1;
      return undefined;
    },
  };
  expect(adaptAiSdkMessage(accessorMessage)).to.equal(null);
  expect(reads).to.equal(0);
});

it('rejects oversized and sparse parts arrays before snapshotting or pre-allocating', () => {
  let getterReads = 0;
  const oversized: unknown[] = [
    { type: 'text', text: 'first' },
    {
      type: 'text',
      get text() {
        getterReads += 1;
        return 'should not be read';
      },
    },
  ];
  expect(adaptAiSdkMessage({ id: 'over', role: 'assistant', parts: oversized }, { maxParts: 1 })).to.equal(null);
  expect(getterReads).to.equal(0);

  const sparse = new Array<unknown>(100_000);
  expect(adaptAiSdkMessage(
    { id: 'sparse', role: 'assistant', parts: sparse },
    { maxParts: 200_000, maxNodes: 100 },
  )).to.equal(null);
  expect(adaptAiSdkMessage(
    { id: 'sparse-small', role: 'assistant', parts: new Array<unknown>(5) },
  )).to.equal(null);
});

it('rejects empty message ids and falls back across empty part ids and labels', () => {
  expect(adaptAiSdkMessage({ id: '', role: 'assistant', parts: [] })).to.equal(null);

  const adapted = requireAdaptedMessage({
    id: 'msg-1',
    role: 'assistant',
    parts: [
      { id: '', type: 'text', text: 'Hello' },
      { type: 'dynamic-tool', toolCallId: '', toolName: '' },
      {
        id: '',
        type: 'source-url',
        sourceId: '',
        title: '',
        filename: '',
        url: 'https://example.com/doc',
      },
      { id: '', type: 'file', filename: '', name: 'report.txt' },
      { id: '', type: 'file', filename: '', name: '' },
    ],
  });

  expect(adapted.parts?.[0]).to.deep.include({ id: 'msg-1:part:0', type: 'text', text: 'Hello' });
  expect(adapted.parts?.[1]).to.deep.nested.include({
    id: 'msg-1:tool:1:call',
    'invocation.id': 'msg-1:tool:1',
    'invocation.name': 'tool',
  });
  expect(adapted.parts?.[2]).to.deep.nested.include({
    id: 'msg-1:part:2',
    'citation.id': 'msg-1:part:2',
    'citation.sourceId': 'msg-1:part:2',
    'citation.label': 'https://example.com/doc',
  });
  expect(adapted.parts?.[3]).to.deep.nested.include({
    id: 'msg-1:part:3',
    'document.id': 'msg-1:part:3',
    'document.name': 'report.txt',
  });
  expect(adapted.parts?.[4]).to.deep.nested.include({
    id: 'msg-1:part:4',
    'document.id': 'msg-1:part:4',
    'document.name': 'msg-1:part:4',
  });
});

it('skips fields a message proxy lists but does not describe, and counts extra properties of the parts array', () => {
  const unlisted = <Value extends object>(target: Value, name: string): Value => new Proxy(target, {
    ownKeys: (value) => [...Reflect.ownKeys(value), name],
    getOwnPropertyDescriptor: (value, key) => key === name ? undefined : Reflect.getOwnPropertyDescriptor(value, key),
  });
  const parts = [unlisted({ type: 'text', text: 'Answer' }, 'ghost')];
  expect(adaptAiSdkMessage(unlisted({ id: 'proxy', role: 'assistant', parts }, 'ghost'))?.parts?.[0])
    .to.include({ type: 'text', text: 'Answer' });
  const hidden = new Proxy([{ type: 'text', text: 'Answer' }], {
    getOwnPropertyDescriptor: (value, key) => key === '0' ? undefined : Reflect.getOwnPropertyDescriptor(value, key),
  });
  expect(adaptAiSdkMessage({ id: 'hidden', role: 'assistant', parts: hidden }), 'a parts array that hides an entry').to.equal(null);
  const crowded = Object.assign([{ type: 'text', text: 'Answer' }], Object.fromEntries(Array.from({ length: 20 }, (_, index) => [`extra${index}`, index])));
  expect(adaptAiSdkMessage({ id: 'crowded', role: 'assistant', parts: crowded }, { maxNodes: 10 })).to.equal(null);
});
