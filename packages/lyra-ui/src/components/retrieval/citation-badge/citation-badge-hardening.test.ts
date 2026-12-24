import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-citation-badge.js';
import type { LyraCitationBadge } from '../../lr-citation-badge.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';

describe('lr-citation-badge hardening', () => {
  it('treats a whitespace-only label as absent so the status name applies', async () => {
    const blank = await fixture<LyraCitationBadge>(html`<lr-citation-badge status="verified" label="   "></lr-citation-badge>`);
    const plain = await fixture<LyraCitationBadge>(html`<lr-citation-badge status="verified"></lr-citation-badge>`);
    const name = (el: LyraCitationBadge) => el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label');
    expect(name(blank)).to.equal(name(plain));
    const padded = await fixture<LyraCitationBadge>(html`<lr-citation-badge label="  Guide  "></lr-citation-badge>`);
    expect(name(padded)).to.equal('Citation 1, Guide');
  });

  it('gives a status badge visible hover feedback under forced colors', async function () {
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const el = await fixture<LyraCitationBadge>(html`<lr-citation-badge status="verified"></lr-citation-badge>`);
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      expect(getComputedStyle(base).outlineStyle).to.equal('none');
      await hoverUntilMatched(base, 'pointer reached the badge');
      await waitUntil(() => getComputedStyle(base).outlineStyle === 'solid', 'hovered badge shows a system outline');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('names an unknown status plainly and reports an empty source id once the attribute is removed', async () => {
    const el = await fixture<LyraCitationBadge>(html`<lr-citation-badge source-id="s1" index="2"></lr-citation-badge>`);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const plain = base.getAttribute('aria-label');
    el.setAttribute('status', 'toString');
    el.removeAttribute('source-id');
    await el.updateComplete;
    expect(base.getAttribute('aria-label')).to.equal(plain);
    const details: unknown[] = [];
    for (const type of ['lr-citation-open', 'lr-citation-activate'] as const)
      el.addEventListener(type, event => details.push((event as CustomEvent<{ sourceId: string }>).detail.sourceId));
    base.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    el.click();
    expect(details).to.deep.equal(['', '']);
  });
});
