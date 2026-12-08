import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import '../../lr-citation-badge.js';
import type { CitationBadgeStatus, LyraCitationBadge } from '../../lr-citation-badge.js';

const base = (el: LyraCitationBadge): HTMLButtonElement =>
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!;

describe('lr-citation-badge remediation', () => {
  it('names an unrecognized runtime status like the default status, without a message lookup', async () => {
    // A non-English locale: an inherited Object.prototype member reaching localize() as a key would
    // trip the missing-message diagnostic, which the strict console turns into a failure.
    const strings = { citation: 'Citation {index}' };
    const plain = await fixture<LyraCitationBadge>(html`<lr-citation-badge index="3" locale="fr" .strings=${strings}></lr-citation-badge>`);
    const odd = await fixture<LyraCitationBadge>(html`<lr-citation-badge index="3" locale="fr" .strings=${strings}></lr-citation-badge>`);
    for (const status of ['toString', 'constructor', 'hasOwnProperty']) {
      odd.status = status as CitationBadgeStatus;
      await odd.updateComplete;
      expect(base(odd).getAttribute('aria-label'), status).to.equal(base(plain).getAttribute('aria-label'));
    }
  });

  it('suppresses every auto-repeat of a held Space while opening once', async () => {
    const el = await fixture<LyraCitationBadge>(html`<lr-citation-badge index="2"></lr-citation-badge>`);
    let opens = 0;
    el.addEventListener('lr-citation-open', () => {
      opens += 1;
    });
    const press = (repeat: boolean): boolean => {
      const event = new KeyboardEvent('keydown', { key: ' ', repeat, bubbles: true, composed: true, cancelable: true });
      base(el).dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect([press(false), press(true), press(true)]).to.deep.equal([true, true, true]);
    expect(opens).to.equal(1);
  });

  it('reports an empty source id after the source-id attribute is removed', async () => {
    const el = await fixture<LyraCitationBadge>(html`<lr-citation-badge source-id="doc-1"></lr-citation-badge>`);
    el.removeAttribute('source-id');
    await el.updateComplete;
    const activated = oneEvent(el, 'lr-citation-activate');
    el.click();
    expect((await activated).detail.sourceId).to.equal('');
  });

  it('keeps a valid tab index when rovingTabIndex is not finite', async () => {
    const el = await fixture<LyraCitationBadge>(html`<lr-citation-badge></lr-citation-badge>`);
    el.rovingTabIndex = Number.NaN;
    await el.updateComplete;
    expect(base(el).getAttribute('tabindex')).to.equal('0');
    el.rovingTabIndex = -1;
    await el.updateComplete;
    expect(base(el).getAttribute('tabindex')).to.equal('-1');
  });
});
