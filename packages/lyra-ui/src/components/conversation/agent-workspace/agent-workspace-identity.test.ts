import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { ChatMessage } from '../../../ai/types.js';
import type { LyraMessageParts } from '../message-parts/message-parts.class.js';
import '../../lr-agent-workspace.js';
import type { LyraAgentWorkspace } from './agent-workspace.class.js';

/** Every call builds new message objects; only the last message differs between two texts. */
function transcript(text: string, value: number): ChatMessage[] {
  return [
    { id: 'first', role: 'assistant', timestamp: new Date(0), parts: [
      { id: 'result', type: 'tool-result', invocationId: 'call', name: 'no_renderer', result: { rows: [{ value }] } },
    ] },
    { id: 'second', role: 'assistant', parts: [{ id: 'answer', type: 'text', state: 'streaming', text }] },
  ];
}

it('renders only the message that grows, and renders another one again when its content changes', async () => {
  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace without-composer without-details></lr-agent-workspace>`);
  let errors = 0;
  el.addEventListener('lr-render-error', () => { errors++; });
  el.messages = transcript('', 1);
  const parts = () => [...el.shadowRoot!.querySelectorAll<LyraMessageParts>('lr-message-parts')];
  await waitUntil(() => parts().length === 2 && errors === 1, 'mounted', { timeout: 10_000 });
  await aTimeout(50);
  const mounted = parts().map(element => element.parts);
  const text = () => (parts()[1]!.parts[0] as { text: string }).text;

  for (let index = 1; index <= 20; index++) {
    el.messages = transcript('word '.repeat(index), 1);
    await el.updateComplete;
  }
  await aTimeout(50);
  expect(text()).to.equal('word '.repeat(20));
  expect(parts()[0]!.parts === mounted[0], 'the finished message keeps its parts').to.equal(true);
  expect(errors).to.equal(1);

  el.messages = transcript('done', 2);
  await waitUntil(() => errors === 2, 'a deep change renders again', { timeout: 10_000 });
  expect(parts()[0]!.parts).to.deep.equal(transcript('done', 2)[0]!.parts);
  expect(text()).to.equal('done');
});
