import { expect, fixture, html } from '@open-wc/testing';
import type { Citation, GroundedClaim } from '../../../ai/types.js';
import '../../lr-claim-evidence.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraClaimEvidence } from '../../lr-claim-evidence.js';

const claims: GroundedClaim[] = [
  { id: 'claim-1', text: 'First claim.', status: 'supported', citationIds: ['cite-1'] },
  { id: 'claim-2', text: 'Second claim.', status: 'unsupported', citationIds: [] },
];
const citations: Citation[] = [{ id: 'cite-1', sourceId: 'doc-1', label: 'Architecture' }];

const activePart = (el: LyraClaimEvidence): string | null =>
  el.shadowRoot!.activeElement?.getAttribute('part') ?? null;

describe('lr-claim-evidence hardening', () => {
  it('moves focus to the surviving claim when the focused claim is removed', async () => {
    const el = await fixture<LyraClaimEvidence>(html`<lr-claim-evidence .claims=${claims} .citations=${citations}></lr-claim-evidence>`);
    const second = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="claim-trigger"]')[1]!;
    await focusByKeyboard(second);
    el.claims = [claims[0]!];
    await el.updateComplete;
    expect(activePart(el)).to.equal('claim-trigger');
    expect(el.shadowRoot!.activeElement?.textContent).to.contain('First claim.');
  });

  it('moves focus to the base region when every claim is removed', async () => {
    const el = await fixture<LyraClaimEvidence>(html`<lr-claim-evidence .claims=${claims} .citations=${citations}></lr-claim-evidence>`);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="claim-trigger"]')!);
    el.claims = [];
    await el.updateComplete;
    expect(activePart(el)).to.equal('base');
    await expect(el).to.be.accessible();
  });

  it('forwards strings overrides to its composed citation badges', async () => {
    const el = await fixture<LyraClaimEvidence>(html`<lr-claim-evidence .claims=${claims} .citations=${citations}></lr-claim-evidence>`);
    el.strings = { citationWithCustomLabel: 'Quelle {index}: {label}' };
    await el.updateComplete;
    const badge = el.shadowRoot!.querySelector('lr-citation-badge') as HTMLElement & { updateComplete: Promise<boolean> };
    await badge.updateComplete;
    expect(badge.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Quelle 1: Architecture');
  });
});
