import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-grounding-summary.js';
import type { LyraGroundingSummary } from '../../lr-grounding-summary.js';
import type { Citation, GroundingAssessment } from '../../../ai/types.js';

const assessment: GroundingAssessment = { supportedClaims: 2, unsupportedClaims: 0, coverage: 1 };
const citations: Citation[] = [{ id: 'cite-1', sourceId: 'doc-1', label: '[1]' }];
const evidenceCount = (el: LyraGroundingSummary): number => el.shadowRoot!.querySelectorAll('[part="evidence-item"]').length;

describe('<lr-grounding-summary> null citations', () => {
  it('lists no evidence while citations is null and lists it again once assigned', async () => {
    const el = await fixture<LyraGroundingSummary>(html`<lr-grounding-summary .assessment=${assessment}
      .citations=${null}></lr-grounding-summary>`);
    expect(evidenceCount(el)).to.equal(0);

    el.citations = citations;
    await el.updateComplete;
    expect(evidenceCount(el)).to.equal(1);
    await expect(el).shadowDom.to.be.accessible();
  });
});
