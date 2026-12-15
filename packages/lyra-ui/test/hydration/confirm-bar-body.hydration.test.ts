import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';

const bodyHidden = (host: Element): boolean =>
  host.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!.hidden === true;

describe('hydrated confirm bar body', () => {
  it('keeps slotted body text visible through hydration', async () => {
    const host = await ssrFixture<HTMLElement>(
      html`<lr-confirm-bar tool-name="send_email">Proposed diff preview</lr-confirm-bar>`,
    );
    await waitUntil(() => !bodyHidden(host), 'lr-confirm-bar keeps its slotted body hidden after hydration');
    expect(bodyHidden(host)).to.equal(false);
  });

  it('keeps an empty body hidden through hydration', async () => {
    const host = await ssrFixture<HTMLElement>(html`<lr-confirm-bar tool-name="send_email"></lr-confirm-bar>`);
    expect(bodyHidden(host)).to.equal(true);
  });
});
