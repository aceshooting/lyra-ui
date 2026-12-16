import { expect, fixture, html } from '@open-wc/testing';
import type { ReactiveControllerHost } from 'lit';
import '../components/lr-button.js';
import '../components/lr-select.js';
import '../components/lr-option.js';
import '../components/lr-radio-group.js';
import '../components/lr-radio.js';
import '../components/lr-token-input.js';
import '../components/lr-rating.js';

const disabledState = (el: Element): boolean => el.matches(':state(disabled)');

describe(':state(disabled) on FormControlController hosts', () => {
  for (const name of ['lr-select', 'lr-radio-group', 'lr-token-input', 'lr-rating']) {
    it(`${name} publishes it in the same task as a disabled write, and on the update after a fieldset change`, async () => {
      const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset></fieldset>`);
      const el = document.createElement(name) as HTMLElement & { disabled: boolean; updateComplete: Promise<unknown> };
      el.setAttribute('label', 'Field');
      fieldset.append(el);
      await el.updateComplete;
      el.disabled = true;
      expect(disabledState(el), 'own disabled').to.equal(true);
      el.disabled = false;
      expect(disabledState(el), 'own enabled').to.equal(false);
      // A fieldset reaches the control through formDisabledCallback, whose update republishes it.
      fieldset.disabled = true;
      await el.updateComplete;
      expect(disabledState(el), 'fieldset disabled').to.equal(true);
      fieldset.disabled = false;
      await el.updateComplete;
      expect(disabledState(el), 'fieldset enabled').to.equal(false);
    });
  }

  for (const name of ['lr-select', 'lr-radio-group', 'lr-token-input', 'lr-rating', 'lr-button']) {
    it(`${name} keeps it when re-enabled inside a disabled fieldset in the same task`, async () => {
      const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset></fieldset>`);
      const el = document.createElement(name) as HTMLElement & { disabled: boolean; updateComplete: Promise<unknown> };
      if (name !== 'lr-button') el.setAttribute('label', 'Field');
      fieldset.append(el);
      await el.updateComplete;
      el.disabled = true;
      fieldset.disabled = true;
      el.disabled = false;
      expect(el.matches(':disabled'), 'the fieldset still disables it').to.equal(true);
      expect(disabledState(el), 'same task').to.equal(true);
      await el.updateComplete;
      expect(disabledState(el), 'after the update').to.equal(true);
    });
  }

  it('lr-button keeps it through every render while loading', async () => {
    const el = await fixture<HTMLElement & ReactiveControllerHost & { loading: boolean; requestUpdate(): void; updateComplete: Promise<boolean> }>(
      html`<lr-button>Save</lr-button>`);
    const seen: boolean[] = [];
    // Runs after the controllers' own hostUpdate() and before the button's updated().
    el.addController({ hostUpdated: () => { seen.push(disabledState(el)); } });
    el.loading = true;
    await el.updateComplete;
    el.requestUpdate();
    await el.updateComplete;
    expect(seen).to.deep.equal([true, true]);
    el.loading = false;
    await el.updateComplete;
    expect(disabledState(el)).to.equal(false);
  });
});
