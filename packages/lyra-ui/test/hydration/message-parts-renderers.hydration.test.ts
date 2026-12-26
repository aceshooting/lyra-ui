import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraMessageParts } from '../../src/components/lr-message-parts.js';

it('keeps the server-rendered elements of parts whose renderers load on first use', async () => {
  const parts = [
    { id: 'thought', type: 'reasoning', text: 'Checking the sources' },
    { id: 'call', type: 'tool-call', invocation: { id: 'run', name: 'search', status: 'complete', args: { query: 'tides' } } },
    { id: 'source', type: 'citation', citation: { id: 'cite', label: 'Source' } },
  ];
  const el = await ssrFixture<LyraMessageParts>(html`<lr-message-parts content-mode="plain" .parts=${parts}></lr-message-parts>`);
  await el.updateComplete;
  for (const name of ['lr-thinking-panel', 'lr-tool-call-chip', 'lr-citation-badge']) {
    expect(el.shadowRoot!.querySelectorAll(`${name}:defined`).length, name).to.equal(1);
  }
  expect(el.shadowRoot!.querySelectorAll('[aria-busy="true"]').length).to.equal(0);
});
