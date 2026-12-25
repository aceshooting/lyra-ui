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

  it('honors defer-hydration, hydrates cleanly without errors, and becomes interactive', async () => {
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
      container.innerHTML = '<lr-live-chat mode="server" defer-hydration></lr-live-chat>';
      const element = container.querySelector<LyraLiveChatElement>('lr-live-chat')!;
      element.catalog = initialCatalog;
      element.transport = transport;
      await Promise.resolve();
      // While defer-hydration is set, Lit holds back initial connection/rendering.
      expect(element.hasUpdated).to.equal(false);

      element.removeAttribute('defer-hydration');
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
