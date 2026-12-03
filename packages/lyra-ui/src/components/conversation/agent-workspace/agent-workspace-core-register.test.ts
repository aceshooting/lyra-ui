import { expect, fixture, html } from '@open-wc/testing';
import { LyraAgentWorkspace } from './agent-workspace-core-register.js';

it('renders retained messages through Markdown Core and registers run details on demand', async () => {
  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace .messages=${[
    { id: 'one', role: 'user', text: 'Original' },
    { id: 'one', role: 'user', text: 'Duplicate' },
    { id: 'two', role: 'assistant', text: 'Fallback', parts: [
      { id: 'a', type: 'text', text: 'First' }, { id: 'b', type: 'text', text: 'Second' },
    ] },
  ]}></lr-agent-workspace>`);
  const bodies = [...el.shadowRoot!.querySelectorAll('lr-markdown-core')];
  expect(bodies.map(body => body.content)).to.deep.equal(['Original', 'First', 'Second']);
  expect(el.shadowRoot!.querySelectorAll('lr-chat-message').length).to.equal(2);
  expect(customElements.get('lr-agent-run') === undefined).to.equal(true);
  el.run = { id: 'run', status: { kind: 'done' }, steps: [] };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('lr-agent-run')?.matches(':defined')).to.equal(true);
  for (const tag of ['lr-markdown', 'lr-message-parts']) expect(customElements.get(tag) === undefined, tag).to.equal(true);
});
