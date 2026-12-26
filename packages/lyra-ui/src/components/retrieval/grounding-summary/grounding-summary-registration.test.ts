import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-grounding-summary.js';
import type { LyraGroundingSummary } from './grounding-summary.class.js';

describe('lr-grounding-summary lazy sub-tag registration', () => {
  it('registers empty, citation-badge and claim-evidence only when their branches render', async () => {
    const el = await fixture<LyraGroundingSummary>(
      html`<lr-grounding-summary
        without-claims
        .assessment=${{ supportedClaims: 2, unsupportedClaims: 0, coverage: 1, warnings: [] }}
      ></lr-grounding-summary>`,
    );
    expect(customElements.get('lr-stat') !== undefined).to.equal(true);
    for (const tagName of ['lr-empty', 'lr-citation-badge', 'lr-claim-evidence']) {
      expect(customElements.get(tagName) === undefined, `${tagName} stays undefined for stats-only assessment`).to.equal(true);
    }

    el.citations = [{ id: 'cite-1', sourceId: 'doc-1', label: '[1]' }];
    await el.updateComplete;
    expect(customElements.get('lr-citation-badge') !== undefined).to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-citation-badge')?.matches(':defined')).to.equal(true);
    expect(customElements.get('lr-claim-evidence') === undefined).to.equal(true);
    expect(customElements.get('lr-empty') === undefined).to.equal(true);

    el.withoutClaims = false;
    el.assessment = {
      supportedClaims: 1,
      unsupportedClaims: 0,
      coverage: 1,
      claims: [{ id: 'cl-1', text: 'Verified statement', status: 'supported', citationIds: ['cite-1'] }],
    };
    await el.updateComplete;
    expect(customElements.get('lr-claim-evidence') !== undefined).to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-claim-evidence')?.matches(':defined')).to.equal(true);

    el.assessment = null;
    await el.updateComplete;
    expect(customElements.get('lr-empty') !== undefined).to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-empty')?.matches(':defined')).to.equal(true);
  });
});
