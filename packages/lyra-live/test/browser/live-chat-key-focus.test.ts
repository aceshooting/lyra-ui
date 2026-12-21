import { fixture, html, waitUntil } from '@open-wc/testing';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { browserTransport } from '@aceshooting/lyra-live/browser-transport.js';
import { createKeyStorage } from '@aceshooting/lyra-live/key-storage.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { loadDeferredParts, providerFetch, textStream } from './fake-transport.js';

const NAMESPACE = 'lyra-live-key-focus';

/**
 * Reproduces a key input that upgrades after the dialog's own initial focus ran (a slow chunk): the
 * dialog's initial focus is vetoed and put on Save key instead, where it lands then.
 */
function initialFocusOnSaveKey(): () => void {
  const onInitialFocus = (event: Event): void => {
    const dialog = event.composedPath()[0];
    if (!(dialog instanceof Element) || !dialog.matches('[part~="settings-dialog"]')) return;
    event.preventDefault();
    dialog.querySelector<HTMLElement>('[data-control="save-key"]')?.focus();
  };
  document.addEventListener('lr-initial-focus', onInitialFocus, true);
  return () => document.removeEventListener('lr-initial-focus', onInitialFocus, true);
}

describe('lr-live-chat key dialog focus', () => {
  before(loadDeferredParts);
  afterEach(() => {
    for (const storage of [sessionStorage, localStorage]) {
      for (const name of Object.keys(storage)) if (name.startsWith(`${NAMESPACE}:`)) storage.removeItem(name);
    }
  });

  it('moves focus to the API key field once it is ready, even when the dialog first focused Save key', async () => {
    const restore = initialFocusOnSaveKey();
    try {
      const transport = browserTransport({ presets: ['openai'], keys: createKeyStorage({ namespace: NAMESPACE }), catalog: initialCatalog, fetch: providerFetch([textStream('Hi.')]) });
      const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
      const root = element.shadowRoot!;
      await waitUntil(() => root.querySelector('[data-control="key"]') !== null, 'key field rendered', { timeout: 5000 });
      const field = root.querySelector('[data-control="key"]')!;
      await waitUntil(() => root.activeElement === field, 'focus moves to the key field', { timeout: 5000 });
    } finally {
      restore();
    }
  });
});
