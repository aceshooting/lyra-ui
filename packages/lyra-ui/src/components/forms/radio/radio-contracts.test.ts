import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-radio-group.js';
import '../../lr-radio.js';
import '../../lr-radio-button.js';
import type { LyraRadioGroup } from '../../lr-radio-group.js';
import type { LyraRadio } from '../../lr-radio.js';
import type { LyraRadioButton } from '../../lr-radio-button.js';

describe('lr-radio and lr-radio-group contracts', () => {
  it('contains same-task focus on lr-radio and lr-radio-button when an ancestor fieldset disables', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset>
        <lr-radio-group label="Plan" value="a">
          <lr-radio value="a">Alpha</lr-radio>
          <lr-radio-button value="b">Beta</lr-radio-button>
        </lr-radio-group>
      </fieldset>
    `);
    const radio = fieldset.querySelector<LyraRadio>('lr-radio')!;
    const radioButton = fieldset.querySelector<LyraRadioButton>('lr-radio-button')!;
    await radio.updateComplete;
    await radioButton.updateComplete;

    let radioFocusCount = 0;
    let buttonFocusCount = 0;
    radio.addEventListener('focus', () => { radioFocusCount++; });
    radioButton.addEventListener('focus', () => { buttonFocusCount++; });

    fieldset.disabled = true;
    radio.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.dispatchEvent(
      new FocusEvent('focus', { bubbles: true, composed: true }),
    );
    radioButton.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.dispatchEvent(
      new FocusEvent('focus', { bubbles: true, composed: true }),
    );
    expect(radioFocusCount).to.equal(0);
    expect(buttonFocusCount).to.equal(0);
  });

  it('omits empty aria-labelledby on lr-radio-group for whitespace label or bare with-label', async () => {
    const whitespace = await fixture<LyraRadioGroup>(html`
      <lr-radio-group label="   ">
        <lr-radio value="a">Alpha</lr-radio>
      </lr-radio-group>
    `);
    await whitespace.updateComplete;
    expect(whitespace.shadowRoot!.querySelector('[role="radiogroup"]')!.hasAttribute('aria-labelledby')).to.equal(false);

    const bare = await fixture<LyraRadioGroup>(html`
      <lr-radio-group with-label>
        <lr-radio value="a">Alpha</lr-radio>
      </lr-radio-group>
    `);
    await bare.updateComplete;
    expect(bare.shadowRoot!.querySelector('[role="radiogroup"]')!.hasAttribute('aria-labelledby')).to.equal(false);
  });
});
