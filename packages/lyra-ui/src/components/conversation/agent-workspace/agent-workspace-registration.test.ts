import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-agent-workspace.js';
import type { LyraAgentWorkspace } from './agent-workspace.class.js';

const panels = ['agent-run', 'tool-timeline', 'retrieval-results', 'grounding-summary', 'context-inspector'];

it('registers each details panel only when the workspace first has data for it', async () => {
  const workspace = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace></lr-agent-workspace>`);
  expect(panels.filter(name => customElements.get(`lr-${name}`))).to.deep.equal([]);
  expect(['chat-message', 'markdown', 'message-parts'].filter(name => customElements.get(`lr-${name}`))).to.deep.equal([]);
  workspace.run = { id: 'run-1', status: { kind: 'running' }, steps: [] };
  await workspace.updateComplete;
  const run = workspace.shadowRoot!.querySelector('lr-agent-run');
  const Run = customElements.get('lr-agent-run');
  expect(Boolean(Run && run instanceof Run)).to.equal(true);
  expect(panels.filter(name => customElements.get(`lr-${name}`))).to.deep.equal(['agent-run']);
  workspace.messages = [{ id: 'm1', role: 'assistant', text: 'Hello' }];
  await workspace.updateComplete;
  expect(['chat-message', 'markdown'].every(name => Boolean(customElements.get(`lr-${name}`)))).to.equal(true);
  expect(customElements.get('lr-message-parts') === undefined).to.equal(true);
});

it('forwards opt-in action suppression to the default run panel', async () => {
  const workspace = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace></lr-agent-workspace>`);
  for (const [status, flag, action] of [
    ['running', 'run-without-cancel', 'cancel-button'],
    ['error', 'run-without-retry', 'retry-button'],
  ] as const) {
    workspace.run = { id: 'run', status: { kind: status }, steps: [] };
    await workspace.updateComplete;
    const run = workspace.shadowRoot!.querySelector('lr-agent-run')!;
    await run.updateComplete;
    expect(run.shadowRoot!.querySelectorAll(`[part="${action}"]`).length).to.equal(1);
    workspace.setAttribute(flag, '');
    await workspace.updateComplete;
    await run.updateComplete;
    expect(run.shadowRoot!.querySelectorAll(`[part="${action}"]`).length).to.equal(0);
    workspace.removeAttribute(flag);
    await workspace.updateComplete;
    await run.updateComplete;
    expect(workspace.shadowRoot!.querySelector('lr-agent-run') === run).to.equal(true);
    expect(run.shadowRoot!.querySelectorAll(`[part="${action}"]`).length).to.equal(1);
  }
});
