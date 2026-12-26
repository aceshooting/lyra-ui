import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LyraAgentWorkspace } from '../../lr-agent-workspace-core.js';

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

it('renders an empty body for a message without text and falls back past parts that are not text', async () => {
  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace .messages=${[
    { id: 'blank', role: 'user' },
    { id: 'other', role: 'assistant', text: 'Fallback', parts: [{ id: 'a', type: 'text', text: 7 }, { id: 'b', type: 'reasoning', text: 'Hidden' }] },
  ]}></lr-agent-workspace>`);
  expect([...el.shadowRoot!.querySelectorAll('lr-markdown-core')].map(body => body.content)).to.deep.equal(['', 'Fallback']);
});

it('forwards fenceRenderers to lr-markdown-core and bubbles lr-render-error', async () => {
  const boom = new Error('core fence failure');
  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace .messages=${[
    { id: 'one', role: 'assistant', text: '```chart\nx\n```' },
  ]}></lr-agent-workspace>`);
  const errors: unknown[] = [];
  el.addEventListener('lr-render-error', (event) => {
    errors.push(event.detail.error);
  });
  el.fenceRenderers = { chart: () => { throw boom; } };
  await el.updateComplete;
  await waitUntil(() => errors.includes(boom));
  expect(errors).to.include(boom);
});

it('forwards per-instance .strings overrides onto lr-markdown-core', async () => {
  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace
    .strings=${{ markdownTableRegion: 'Custom table region' }}
    .messages=${[{ id: 'tbl', role: 'assistant', text: '| A | B |\n| - | - |\n| 1 | 2 |' }]}
  ></lr-agent-workspace>`);
  await el.updateComplete;
  const body = el.shadowRoot!.querySelector('lr-markdown-core')!;
  expect(body.strings).to.deep.equal({ markdownTableRegion: 'Custom table region' });
  await waitUntil(() => body.shadowRoot?.querySelector('[part="table-wrapper"]')?.getAttribute('aria-label') === 'Custom table region');
  expect(body.shadowRoot!.querySelector('[part="table-wrapper"]')!.getAttribute('aria-label')).to.equal('Custom table region');

  el.strings = { markdownTableRegion: 'Updated table region' };
  await el.updateComplete;
  await waitUntil(() => body.shadowRoot?.querySelector('[part="table-wrapper"]')?.getAttribute('aria-label') === 'Updated table region');
  expect(body.shadowRoot!.querySelector('[part="table-wrapper"]')!.getAttribute('aria-label')).to.equal('Updated table region');
});

it('shows images as their alternative text unless without-images="false" is set', async () => {
  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace .messages=${[
    { id: 'one', role: 'assistant', text: 'See ![chart](data:image/gif;base64,R0lGODlhAQABAAAAACw=) here' },
  ]}></lr-agent-workspace>`);
  const body = () => el.shadowRoot!.querySelector('lr-markdown-core')!.shadowRoot!;
  await waitUntil(() => body().querySelector('p')?.textContent === 'See chart here', 'alternative text');
  expect(body().querySelectorAll('img').length).to.equal(0);
  el.setAttribute('without-images', 'false');
  await waitUntil(() => body().querySelectorAll('img').length === 1, 'image after the opt-in');
});

it('streams text messages and streaming text parts, and keeps the body of a part by its id', async () => {
  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace streaming-render="plain" .messages=${[
    { id: 'text', role: 'assistant', status: 'streaming', text: 'Partial' },
    { id: 'parts', role: 'assistant', parts: [{ id: 'a', type: 'text', text: 'Done' }, { id: 'b', type: 'text', text: 'Partial', state: 'streaming' }] },
  ]}></lr-agent-workspace>`);
  const bodies = () => [...el.shadowRoot!.querySelectorAll('lr-markdown-core')];
  expect(bodies().map(body => [body.streaming, body.streamingRender])).to.deep.equal([[true, 'plain'], [false, 'plain'], [true, 'plain']]);
  const last = bodies()[2]!;
  el.messages = [
    { id: 'text', role: 'assistant', status: 'sent', text: 'Complete' },
    { id: 'parts', role: 'assistant', parts: [{ id: 'b', type: 'text', text: 'Complete' }] },
  ];
  await el.updateComplete;
  expect(bodies().map(body => [body.streaming, body.content])).to.deep.equal([[false, 'Complete'], [false, 'Complete']]);
  expect(bodies()[1] === last).to.equal(true);
});
