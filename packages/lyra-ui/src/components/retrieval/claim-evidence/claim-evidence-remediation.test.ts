import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-claim-evidence.js';
import type { Citation, GroundedClaim } from '../../../ai/types.js';
import type { LyraClaimEvidence } from '../../lr-claim-evidence.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const claim = (id: string, extra: Partial<GroundedClaim> = {}): GroundedClaim =>
  ({ id, text: `${id} claim`, status: 'supported', citationIds: [], ...extra });

const triggers = (el: LyraClaimEvidence): HTMLButtonElement[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="claim-trigger"]')];

describe('lr-claim-evidence remediation', () => {
  it('leaves an arrow key an earlier listener already handled alone', async () => {
    const el = await fixture<LyraClaimEvidence>(html`<lr-claim-evidence .claims=${[claim('a'), claim('b')]}></lr-claim-evidence>`);
    const [first] = triggers(el);
    await focusByKeyboard(first!);
    el.addEventListener('keydown', (event) => event.preventDefault(), { capture: true, once: true });
    first!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
    expect(el.shadowRoot!.activeElement === first).to.equal(true);
  });

  it('moves the claim Tab stop without re-rendering the claim list', async () => {
    const el = await fixture<LyraClaimEvidence>(html`<lr-claim-evidence .claims=${[claim('a'), claim('b'), claim('c')]}></lr-claim-evidence>`);
    const buttons = triggers(el);
    await focusByKeyboard(buttons[0]!);
    let requests = 0;
    const requestUpdate = el.requestUpdate.bind(el);
    el.requestUpdate = ((...args: Parameters<LyraClaimEvidence['requestUpdate']>) => {
      requests += 1;
      requestUpdate(...args);
    }) as LyraClaimEvidence['requestUpdate'];
    try {
      buttons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      buttons[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      await el.updateComplete;
      expect(el.shadowRoot!.activeElement === buttons[2]).to.equal(true);
      expect(buttons.map((button) => button.tabIndex)).to.deep.equal([-1, -1, 0]);
      expect(requests).to.equal(0);
    } finally {
      delete (el as unknown as Record<string, unknown>)['requestUpdate'];
    }
  });

  it('wraps long caller text and keeps the stacked status badge its own width at 300px', async () => {
    const citations: Citation[] = [{ id: 'cite', sourceId: 'doc', quote: 'q'.repeat(200) }];
    const el = await fixture<LyraClaimEvidence>(html`<lr-claim-evidence
      style="inline-size: 300px"
      .claims=${[claim('long', { explanation: 'x'.repeat(200), confidence: 0.5, citationIds: ['cite'] })]}
      .citations=${citations}
    ></lr-claim-evidence>`);
    const part = (name: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
    const explanation = part('explanation');
    expect(explanation.scrollWidth, 'explanation wraps').to.be.at.most(explanation.clientWidth + 1);
    expect(part('status').getBoundingClientRect().width).to.be.lessThan(part('claim-trigger').getBoundingClientRect().width / 2);
    expect(getComputedStyle(part('confidence')).whiteSpace).to.equal('normal');
    for (const node of [part('claim-text'), explanation, el.shadowRoot!.querySelector('q')!]) {
      expect(getComputedStyle(node).unicodeBidi, node.localName).to.equal('isolate');
    }
  });

  it('keeps the claim focus ring inside the clipped row when the ring offset is zero', async () => {
    const el = await fixture<LyraClaimEvidence>(html`<lr-claim-evidence
      style="--lr-focus-ring-offset: 0px"
      .claims=${[claim('a'), claim('b')]}
    ></lr-claim-evidence>`);
    const [first] = triggers(el);
    await focusByKeyboard(first!);
    const style = getComputedStyle(first!);
    expect(style.outlineStyle).to.equal('solid');
    expect(parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth)).to.be.at.most(0);
  });
});

it('shows 20 citations of a claim, and all of the selected one, with a note', async () => {
  const citations: Citation[] = Array.from({ length: 30 }, (_, index) => ({ id: `c${index}`, sourceId: `s${index}`, label: `C${index}` }));
  const ids = citations.map(({ id }) => id);
  const el = await fixture<LyraClaimEvidence>(html`<lr-claim-evidence .citations=${citations}
    .claims=${[claim('a', { citationIds: ids }), claim('b', { citationIds: ids.slice(0, 20) })]}></lr-claim-evidence>`);
  const counts = () => [...el.shadowRoot!.querySelectorAll('[part="evidence"]')]
    .map((evidence) => [evidence.querySelectorAll('lr-citation-badge').length, evidence.querySelector('[part="limit"]')?.textContent ?? null]);
  expect(counts()).to.deep.equal([[20, 'Only the first 20 citations are shown.'], [20, null]]);
  el.selectedClaimId = 'a';
  await el.updateComplete;
  expect(counts()).to.deep.equal([[30, null], [20, null]]);
});

it('shows and hides the other citations of a claim that is not selected with a button', async () => {
  const citations: Citation[] = Array.from({ length: 30 }, (_, index) => ({ id: `c${index}`, sourceId: `s${index}`, label: `C${index}` }));
  const el = await fixture<LyraClaimEvidence>(html`<lr-claim-evidence .citations=${citations}
    .claims=${[claim('a', { text: 'Long claim', citationIds: citations.map(({ id }) => id) }), claim('b', { citationIds: ['c0'] })]}></lr-claim-evidence>`);
  const toggles = () => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="evidence-toggle"]')];
  const seen = () => [el.shadowRoot!.querySelector('[part="evidence"]')!.querySelectorAll('lr-citation-badge').length,
    ...toggles().map((toggle) => [toggle.textContent, toggle.getAttribute('aria-label'), toggle.getAttribute('aria-expanded')])];
  expect(seen()).to.deep.equal([20, ['Show more', 'Show more: Long claim', 'false']]);
  await focusByKeyboard(toggles()[0]!);
  toggles()[0]!.click();
  await el.updateComplete;
  expect(seen()).to.deep.equal([30, ['Show less', 'Show less: Long claim', 'true']]);
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('evidence-toggle');
  expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
  toggles()[0]!.click();
  await el.updateComplete;
  expect(seen()[0]).to.equal(20);
  el.selectedClaimId = 'a';
  await el.updateComplete;
  expect(seen()).to.deep.equal([30]);
});

it('shows at most 500 citations of the selected claim, with a note', async () => {
  const citations: Citation[] = Array.from({ length: 505 }, (_, index) => ({ id: `c${index}`, sourceId: `s${index}`, label: `C${index}` }));
  const el = await fixture<LyraClaimEvidence>(html`<lr-claim-evidence selected-claim-id="a" .citations=${citations}
    .claims=${[claim('a', { citationIds: citations.map(({ id }) => id) })]}></lr-claim-evidence>`);
  expect(el.shadowRoot!.querySelectorAll('lr-citation-badge').length).to.equal(500);
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal('Only the first 500 citations are shown.');
});
