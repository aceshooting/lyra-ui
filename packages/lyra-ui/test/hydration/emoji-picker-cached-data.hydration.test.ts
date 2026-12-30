import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraEmojiPicker } from '../../src/components/lr-emoji-picker.js';

// The cached result can arrive while a server shadow root is still waiting for its
// first update. Use a client-only picker to warm the data without hydrating anything.
it('adopts the emoji picker with its built-in data already cached', async function () {
  this.timeout(60_000);
  const registration = '/dist/components/lr-emoji-picker.js';
  await import(registration);
  const first = document.createElement('lr-emoji-picker');
  document.body.append(first);
  try {
    await waitUntil(() => first.groups.length > 0, 'built-in data loaded', { timeout: 20_000 });
  } finally {
    first.remove();
  }
  const field = await ssrFixture<LyraEmojiPicker>(html`<lr-emoji-picker label="Reaction"></lr-emoji-picker>`);
  await waitUntil(() => field.groups.length > 0, 'cached emoji data available');
  await waitUntil(() => !!field.shadowRoot!.querySelector('[part="emoji"]'), 'cached emoji rendered in the grid');
  expect(field.shadowRoot!.querySelector('[part="grid"]')?.getAttribute('aria-invalid')).to.equal('false');
});
