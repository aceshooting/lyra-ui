import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-divider.js';
import type { LyraDivider } from '../../lr-divider.js';

// Its own file: the label runtime loads once per page, and these dividers render before it has.
it('names a text label before the label runtime arrives, and ignores a divider removed meanwhile', async () => {
  // A first element settles the shared token layer, so the next renders within a few microtasks.
  await fixture(html`<lr-divider></lr-divider>`);
  const host = document.createElement('div');
  host.innerHTML = '<lr-divider>Gone</lr-divider><lr-divider> Today </lr-divider><lr-divider>A <b>rich</b></lr-divider>';
  document.body.append(host);
  try {
    const [gone, text, rich] = [...host.querySelectorAll<LyraDivider>('lr-divider')];
    const name = (el: LyraDivider): string | null | undefined =>
      el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label');
    gone!.remove();
    for (let turn = 0; turn < 50 && !name(text!); turn += 1) await Promise.resolve();
    expect(name(text!)).to.equal('Today');
    await Promise.all([text!.updateComplete, rich!.updateComplete]);
    await waitUntil(() => name(rich!) === 'A rich');
    expect(name(text!)).to.equal('Today');
  } finally {
    host.remove();
  }
});
