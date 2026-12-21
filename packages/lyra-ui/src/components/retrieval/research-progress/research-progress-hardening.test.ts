import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-research-progress.js';
import type { LyraResearchProgress, ResearchStep } from './research-progress.class.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';

describe('lr-research-progress hardening', () => {
  it('describes the kept rows accurately, without a misleading count when none render', async () => {
    expectDevWarning(collectionTruncationWarningKey('lr-research-progress', 'steps'));
    // The newest 10,000 entries survive the collection boundary, and none of them is a valid step.
    const steps = [
      { id: 'old', label: 'Old valid step', status: 'completed' },
      ...Array.from({ length: 10_000 }, (_, index) => ({ id: `bad-${index}`, status: 'completed' })),
    ] as unknown as ResearchStep[];
    const el = await fixture<LyraResearchProgress>(html`<lr-research-progress .steps=${steps}></lr-research-progress>`);
    expect(el.shadowRoot!.querySelectorAll('[part="step"]').length).to.equal(0);
    const limit = el.shadowRoot!.querySelector('[part="limit"]')?.textContent;
    expect(limit).to.equal('Some earlier research steps are not shown.');
    expect(limit).not.to.contain('0');
  });

  it('skips a step whose fields are accessors without running them and keeps later steps', async () => {
    expectDevWarning(collectionTruncationWarningKey('lr-research-progress', 'steps'));
    let reads = 0;
    const hostile = { id: 'hostile', get label(): string { reads += 1; throw new Error('read'); }, status: 'running' };
    const steps = [hostile, { id: 'kept', label: 'Search sources', status: 'completed' }] as unknown as ResearchStep[];
    const el = await fixture<LyraResearchProgress>(html`<lr-research-progress .steps=${steps}></lr-research-progress>`);
    expect(reads).to.equal(0);
    const labels = [...el.shadowRoot!.querySelectorAll('[part="step"]')].map(step => step.textContent!.includes('Search sources'));
    expect(labels).to.deep.equal([true]);
  });
});
