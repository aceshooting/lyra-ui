import { expect, fixture, html } from '@open-wc/testing';
import type { LyraButton } from './button.class.js';
import '../../lr-button.js';

describe('button custom validity assigned while validation is barred', () => {
  for (const mode of ['disabled', 'fieldset', 'loading', 'link'] as const) {
    it(`retains and clears consumer errors across ${mode} transitions and form reset`, async () => {
      const form = await fixture<HTMLFormElement>(html`<form><fieldset>
        <lr-button type="submit">Continue</lr-button></fieldset></form>`);
      const button = form.querySelector('lr-button') as LyraButton;
      const fieldset = form.querySelector('fieldset')!;
      const setBarred = async (barred: boolean): Promise<void> => {
        if (mode === 'disabled') button.disabled = barred;
        else if (mode === 'fieldset') fieldset.disabled = barred;
        else if (mode === 'loading') button.loading = barred;
        else button.href = barred ? '#destination' : undefined;
        await button.updateComplete;
      };
      await setBarred(true);
      button.setCustomValidity('Approval required');
      await button.updateComplete;
      expect(button.getAttribute('custom-error')).to.equal('Approval required');
      expect(button.validity.valid).to.equal(true);
      expect(button.validationMessage).to.equal('');
      expect(form.checkValidity()).to.equal(true);
      form.reset();
      await button.updateComplete;
      await setBarred(false);
      expect(button.validity.customError).to.equal(true);
      expect(button.validationMessage).to.equal('Approval required');
      expect(form.checkValidity()).to.equal(false);
      await setBarred(true);
      button.setCustomValidity('');
      await button.updateComplete;
      expect(button.hasAttribute('custom-error')).to.equal(false);
      await setBarred(false);
      expect(button.validity.customError).to.equal(false);
      expect(button.validationMessage).to.equal('');
      expect(form.checkValidity()).to.equal(true);
    });
  }
});

describe('button validation in the task its fieldset becomes disabled', () => {
  /** A required, empty button whose `:disabled` match leads its own disabled callback. */
  async function leading(): Promise<{ button: LyraButton; setCascade(value: boolean): void }> {
    const button = await fixture<LyraButton>(html`<lr-button required>Continue</lr-button>`);
    const matches = button.matches.bind(button);
    let cascade = false;
    Object.defineProperty(button, 'matches', {
      configurable: true,
      value: (selector: string) => (selector === ':disabled' && cascade) || matches(selector),
    });
    return { button, setCascade: (value) => { cascade = value; } };
  }

  it('publishes no validity state beside the disabled state', async () => {
    const { button, setCascade } = await leading();
    expect(button.matches(':state(invalid)')).to.equal(true);
    setCascade(true);
    button.requestUpdate();
    await button.updateComplete;
    expect(button.matches(':state(disabled)')).to.equal(true);
    expect(button.matches(':state(invalid)')).to.equal(false);
    expect(button.matches(':state(valid)')).to.equal(false);
  });

  it('does not count reportValidity() as an attempt in a real same-task fieldset round trip', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><fieldset><lr-button required>Continue</lr-button></fieldset></form>`);
    const button = form.querySelector('lr-button') as LyraButton;
    const fieldset = form.querySelector('fieldset')!;
    fieldset.disabled = true;
    expect(button.reportValidity()).to.equal(true);
    fieldset.disabled = false;
    await button.updateComplete;
    expect(button.matches(':state(user-invalid)')).to.equal(false);
    expect(button.checkValidity()).to.equal(false);
  });

  it('installs customError on the prototype and mounts many buttons with initial optional/valid custom states', async () => {
    const container = await fixture<HTMLDivElement>(html`<div></div>`);
    const buttons: LyraButton[] = [];
    for (let index = 0; index < 20; index += 1) {
      const btn = document.createElement('lr-button') as LyraButton;
      btn.textContent = `Action ${index}`;
      buttons.push(btn);
    }
    container.append(...buttons);
    await Promise.all(buttons.map((btn) => btn.updateComplete));
    for (const btn of buttons) {
      expect(Object.hasOwn(btn, 'customError')).to.equal(false);
      expect(btn.matches(':state(optional)')).to.equal(true);
      expect(btn.matches(':state(valid)')).to.equal(true);
      expect(btn.matches(':state(disabled)')).to.equal(false);
    }
  });
});
