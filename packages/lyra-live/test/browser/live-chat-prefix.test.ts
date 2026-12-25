/** Custom element tag registration smoke test for LyraLiveChatElement under a custom host tag name. */
import { elementUpdated, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.class.js';
import '@aceshooting/lyra-live/live-chat.js';
import { doneEvent, fakeTransport, loadDeferredParts, sendAndWait, serverConfig, transcript } from './fake-transport.js';

class AcmeLiveChatElement extends LyraLiveChatElement {}
if (!customElements.get('acme-live-chat')) customElements.define('acme-live-chat', AcmeLiveChatElement);

describe('LyraLiveChatElement custom tag registration', () => {
  before(loadDeferredParts);

  it('renders, upgrades its sub-controls, and completes a turn under a custom tag name', async () => {
    const transport = fakeTransport({
      config: serverConfig([{ id: 'model-a', label: 'Model A' }]),
      turns: [[{ type: 'text', text: 'Custom prefix ok.' }, doneEvent('Hello', 'Custom prefix ok.')]],
    });
    const element = await fixture<LyraLiveChatElement>(html`<acme-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport}></acme-live-chat>`);
    await elementUpdated(element);
    await waitUntil(() => element.shadowRoot?.querySelector('[part~="composer"]') !== null, 'composer rendered');
    await waitUntil(() => element.shadowRoot?.querySelector('[data-control="model"]') !== null, 'model picker rendered');
    await sendAndWait(element, 'Hello');
    expect(transcript(element)).to.deep.equal(['Hello', 'Custom prefix ok.']);
  });
});
