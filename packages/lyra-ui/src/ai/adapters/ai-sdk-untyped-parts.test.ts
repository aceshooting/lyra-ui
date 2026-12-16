import { expect } from '@open-wc/testing';
import { adaptAiSdkMessage } from './ai-sdk.js';

it('skips parts without a usable type and keeps the named tool calls around them', () => {
  const message = adaptAiSdkMessage({ id: 'm1', role: 'assistant', parts: [
    { type: 5, toolCallId: 'a' }, { toolCallId: 'b' }, { type: 'mystery', toolCallId: 'c' }, { type: 'tool-', toolCallId: 'd' },
    { type: 'tool-search', toolCallId: 'e', state: 'input-available', input: {} }, { type: 'dynamic-tool', toolCallId: 'f', state: 'input-available', input: {} },
  ] })!;
  expect(message.parts!.filter(part => part.type === 'tool-call').map(part => (part as { invocation?: { name?: string } }).invocation?.name)).to.deep.equal(['search', 'tool']);
});
