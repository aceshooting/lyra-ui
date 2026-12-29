import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraResponsivePanel } from '../../src/components/lr-responsive-panel.js';
import { expectDevWarning } from '../expected-dev-warnings.js';

for (const anchored of [true, false]) {
  it(`takes over an open popover panel ${anchored ? 'at its anchor' : 'without an anchor as modal'}`, async () => {
    if (!anchored) expectDevWarning('lr-responsive-panel:popover-anchor');
    const anchor = Object.assign(document.createElement('button'), { id: 'ssr-anchor', textContent: 'Filters' });
    if (anchored) document.body.prepend(anchor);
    try {
      const el = await ssrFixture<LyraResponsivePanel>(html`<lr-responsive-panel
        mode="overlay" shape="popover" for="ssr-anchor" label="Filters" open
      >Body</lr-responsive-panel>`);
      const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
      await waitUntil(() => (anchored ? panel.style.left !== '' : panel.getAttribute('aria-modal') === 'true'));
      expect(anchor.getAttribute('aria-expanded')).to.equal(anchored ? 'true' : null);
      el.remove();
    } finally {
      anchor.remove();
    }
  });
}
