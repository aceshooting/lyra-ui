import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-entity-chip.js';
import type { LyraEntityChip } from '../../lr-entity-chip.js';

const space = (repeat: boolean): KeyboardEvent =>
  new KeyboardEvent('keydown', { key: ' ', repeat, bubbles: true, composed: true, cancelable: true });

describe('lr-entity-chip hardening', () => {
  it('consumes held Space auto-repeats without opening again', async () => {
    const el = await fixture<LyraEntityChip>(html`<lr-entity-chip entity-id="e1" text="Alpha"></lr-entity-chip>`);
    const base = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!;
    let opens = 0;
    el.addEventListener('lr-entity-open', () => (opens += 1));
    const first = space(false);
    base.dispatchEvent(first);
    const repeated = space(true);
    base.dispatchEvent(repeated);
    expect([first.defaultPrevented, repeated.defaultPrevented]).to.deep.equal([true, true]);
    expect(opens).to.equal(1);
  });

  it('renders no coerced text for non-string text, type and type-label values', async () => {
    const el = await fixture<LyraEntityChip>(html`<lr-entity-chip entity-id="e1"></lr-entity-chip>`);
    (el as unknown as { text: unknown }).text = 5;
    (el as unknown as { typeLabel: unknown }).typeLabel = { label: 'object' };
    (el as unknown as { type: unknown }).type = ['x'];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Untitled entity');
    expect(el.shadowRoot!.querySelector('[part="label"]')!.textContent).to.equal('');
  });
});
