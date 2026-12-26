import { expect, fixture, html } from '@open-wc/testing';
import './agent-workspace-register.js';
import type { LyraAgentWorkspace } from './agent-workspace-register.js';

const OPTIONAL_PANELS = ['agent-run', 'context-inspector', 'grounding-summary', 'retrieval-results', 'tool-timeline'] as const;

describe('lean registration entry', () => {
  it('defines the host without eagerly registering its optional children', () => {
    expect(typeof customElements.get('lr-agent-workspace')).to.equal('function');
    for (const name of OPTIONAL_PANELS) {
      expect(customElements.get(`lr-${name}`) === undefined, name).to.equal(true);
    }
  });

  it('registers the shell children lazily when rendered while leaving optional panels undefined', async () => {
    const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace></lr-agent-workspace>`);
    await el.updateComplete;
    expect(customElements.get('lr-empty') !== undefined).to.equal(true);
    expect(customElements.get('lr-chat-composer') !== undefined).to.equal(true);

    el.messages = [
      { id: 'plain', role: 'user', text: 'Hello' },
      { id: 'structured', role: 'assistant', parts: [{ id: 'p1', type: 'text', text: 'Answer' }] },
    ];
    await el.updateComplete;
    for (const name of ['chat-message', 'markdown', 'message-parts', 'chat-composer', 'empty']) {
      expect(customElements.get(`lr-${name}`) !== undefined, name).to.equal(true);
    }
    for (const name of OPTIONAL_PANELS) {
      expect(customElements.get(`lr-${name}`) === undefined, name).to.equal(true);
    }
  });
});
