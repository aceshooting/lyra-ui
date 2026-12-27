import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
// Like lr-dialog and lr-callout, this entry registers lr-icon-button without the lr-icon its `icon` renders.
import '@aceshooting/lyra-ui/components/lr-copy-button.js';
// Already-defined layout controls must not be what triggers registration of the missing icon.
import '@aceshooting/lyra-ui/components/lr-split-panel.js';
import '@aceshooting/lyra-ui/components/lr-tooltip.js';
import '@aceshooting/lyra-live/live-chat.js';
import { fakeTransport, waitFor } from './fake-transport.js';

it('draws its toolbar icons on a page that registered lr-icon-button without lr-icon', async () => {
  expect(customElements.get('lr-icon-button') !== undefined).to.equal(true);
  expect(customElements.get('lr-icon') === undefined).to.equal(true);
  const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .transport=${fakeTransport({ turns: [] })}></lr-live-chat>`);
  await waitFor(element, 'lr-icon-button[data-action="reset"]');
  const drawn = (): boolean => [...element.shadowRoot!.querySelectorAll('lr-icon-button')].every(button => {
    const icon = button.shadowRoot?.querySelector('lr-icon');
    return Boolean(icon?.shadowRoot?.querySelector('svg'));
  });
  await waitUntil(drawn, 'every toolbar icon is drawn', { timeout: 5000 });
  await nextFrame();
  const reset = element.shadowRoot!.querySelector('lr-icon-button[data-action="reset"]');
  const svg = reset?.shadowRoot?.querySelector('lr-icon')?.shadowRoot?.querySelector('svg');
  expect(svg?.getBoundingClientRect().width).to.be.greaterThan(0);
});
