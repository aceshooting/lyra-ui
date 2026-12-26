/** Client hydration smoke test for `<lr-live-chat>` with `@aceshooting/lyra-ui/hydration.js` loaded first. */
import '@aceshooting/lyra-ui/hydration.js';
import { elementUpdated, expect, waitUntil } from '@open-wc/testing';
import { diagnoseLyraHydration } from '@aceshooting/lyra-ui/ssr.js';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { doneEvent, fakeTransport, loadDeferredParts, sendAndWait, serverConfig, transcript } from './fake-transport.js';

describe('lr-live-chat hydration', () => {
  before(loadDeferredParts);

  it('hydrates server markup in place without errors and becomes interactive', async () => {
    const errors: string[] = [];
    const originalError = console.error;
    const originalWarn = console.warn;
    console.error = (...args: unknown[]) => { errors.push(`error: ${args.map(String).join(' ')}`); };
    console.warn = (...args: unknown[]) => { errors.push(`warn: ${args.map(String).join(' ')}`); };

    const container = document.createElement('div');
    document.body.append(container);
    try {
      const transport = fakeTransport({
        config: serverConfig([{ id: 'model-a', label: 'Model A' }]),
        turns: [[{ type: 'text', text: 'Hydrated reply.' }, doneEvent('Hello', 'Hydrated reply.')]],
      });
      const response = await fetch('/__lyra_live_ssr_fixture');
      expect(response.ok).to.equal(true);
      const markup = (await response.text()).replace(/<lr-live-chat\b/u, '$& defer-hydration');
      container.setHTMLUnsafe(markup);
      const element = container.querySelector<LyraLiveChatElement>('lr-live-chat')!;
      const served = element.shadowRoot?.querySelector('[part="header"]');
      expect(served === null || served === undefined, 'the server rendered no shadow root').to.equal(false);
      await Promise.resolve();
      // While defer-hydration is set, Lit holds back initial connection/rendering.
      expect(element.hasUpdated).to.equal(false);

      element.removeAttribute('defer-hydration');
      await elementUpdated(element);
      expect(element.shadowRoot!.querySelector('[part="header"]') === served, 'the server header was replaced').to.equal(true);

      // The first browser render has to match the server's, so the application's data follows it.
      element.catalog = initialCatalog;
      element.transport = transport;
      await elementUpdated(element);
      await waitUntil(() => element.shadowRoot?.querySelector('[part~="composer"]') !== null, 'hydrated shadow DOM rendered');
      const diagnostics = await diagnoseLyraHydration(container);
      expect(diagnostics.length).to.be.greaterThan(0);
      expect(diagnostics.every(entry => entry.status === 'ready')).to.equal(true);

      await sendAndWait(element, 'Hello');
      expect(transcript(element)).to.deep.equal(['Hello', 'Hydrated reply.']);
      expect(errors).to.deep.equal([]);
    } finally {
      console.error = originalError;
      console.warn = originalWarn;
      container.remove();
    }
  });
});
