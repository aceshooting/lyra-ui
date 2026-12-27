import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';

// The module that loads the positioner on the first opening; an open popup stays unseen until then.
const placement = '/dist/internal/anchored-overlay-runtime.js';

const popupOf = (host: Element): HTMLElement => host.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;

const cases = [
  ['lr-popup with a slotted anchor', 'lr-popup', html`<lr-popup active><button slot="anchor">Anchor</button>Body</lr-popup>`],
  ['lr-popover with a for anchor', 'lr-popover', html`<button id="anchored">Anchor</button><lr-popover open for="anchored">Body</lr-popover>`],
] as const;

for (const [name, tag, template] of cases) {
  it(`shows a server-rendered open ${name} after hydration`, async () => {
    const served = await ssrStaticDocument(template);
    expect(popupOf(served.querySelector(tag)!).hidden).to.equal(true);

    const root = await ssrFixture<HTMLElement>(html`<div>${template}</div>`, {
      skipClientRenderComparison: 'opening the second copy dismisses the first popover',
    });
    const host = root.querySelector(tag)!;
    const runtime = (await import(placement)) as typeof import('../../src/internal/anchored-overlay-runtime.js');
    await runtime.loadAnchoredOverlayRuntime();
    await waitUntil(() => {
      const popup = popupOf(host);
      return !popup.hidden && popup.getBoundingClientRect().height > 0 && getComputedStyle(popup).visibility === 'visible';
    }, 'the open popup stayed invisible');
  });
}
