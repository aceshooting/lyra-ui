import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraMessageParts } from '../../src/components/lr-message-parts.js';

const RENDERERS = ['lr-thinking-panel', 'lr-tool-call-chip', 'lr-citation-badge'];

it('keeps the server-rendered elements of parts whose renderers load on first use', async () => {
  const parts = [
    { id: 'thought', type: 'reasoning', text: 'Checking the sources' },
    { id: 'call', type: 'tool-call', invocation: { id: 'run', name: 'search', status: 'complete', args: { query: 'tides' } } },
    { id: 'source', type: 'citation', citation: { id: 'cite', label: 'Source' } },
  ];
  // The fixture registers every element before it hydrates. A page with the granular import has no
  // renderer yet, so each one is reported missing the first time the hydrating host asks for it.
  const missing = new Set(RENDERERS);
  const original = customElements.get;
  customElements.get = function (this: CustomElementRegistry, name: string) {
    const host = document.querySelector<LyraMessageParts>('lr-message-parts');
    const hydrating = host as unknown as { hydratingServerShadow?: boolean; hasUpdated?: boolean } | null;
    if (hydrating?.hydratingServerShadow && !hydrating.hasUpdated && missing.delete(name)) return undefined;
    return original.call(this, name);
  } as typeof customElements.get;
  try {
    // The fixture fails when hydration replaces a node that the server rendered.
    const el = await ssrFixture<LyraMessageParts>(html`<lr-message-parts content-mode="plain" .parts=${parts}></lr-message-parts>`);
    await el.updateComplete;
    expect([...missing], 'renderers that were never missing').to.deep.equal([]);
    for (const name of RENDERERS) {
      expect(el.shadowRoot!.querySelectorAll(`${name}:defined`).length, name).to.equal(1);
    }
    expect(el.shadowRoot!.querySelectorAll('[aria-busy="true"]').length).to.equal(0);
  } finally {
    customElements.get = original;
  }
});
