import { expect, fixture, html } from '@open-wc/testing';
import '../components/lr-input.js';
import '../components/lr-radio.js';
import '../components/lr-radio-group.js';
import type { LyraInput } from '../components/forms/input/input.class.js';
import type { LyraRadio } from '../components/forms/radio/radio.class.js';
import { FormAssociated } from './form-associated.js';
import { LyraElement } from './lyra-element.js';
import { tag } from './prefix.js';

class StatePassProbe extends FormAssociated(LyraElement) {
  static override properties = { quiet: { type: Boolean } };
  declare quiet: boolean;
  passes = 0;
  protected override publishCustomStates(): void {
    this.passes += 1;
    super.publishCustomStates();
  }
  /** Like a control that finds nothing to set. */
  protected override updateValidity(): void {
    if (!this.quiet) super.updateValidity();
  }
  passesOf(change: () => void): number {
    const before = this.passes;
    change();
    return this.passes - before;
  }
}
customElements.define(tag('state-pass-probe'), StatePassProbe);

const make = (): StatePassProbe => document.createElement(tag('state-pass-probe')) as StatePassProbe;
const states = (element: Element, ...names: string[]): boolean[] =>
  names.map((name) => element.matches(`:state(${name})`));

describe('validity states are published once per change', () => {
  it('runs one pass for connecting, requiring, disabling and clearing an error', async () => {
    const box = await fixture<HTMLElement>(html`<div></div>`);
    const probe = make();
    expect(probe.passesOf(() => box.append(probe))).to.equal(1);
    expect(probe.passesOf(() => { probe.required = true; })).to.equal(1);
    expect(states(probe, 'required', 'invalid', 'valid')).to.deep.equal([true, true, false]);
    expect(probe.passesOf(() => { probe.disabled = true; })).to.equal(1);
    expect(states(probe, 'disabled', 'invalid', 'valid')).to.deep.equal([true, false, false]);
    probe.disabled = false;
    probe.setCustomValidity('No');
    probe.resetValidity();
    expect([probe.validity.customError, probe.validity.valueMissing]).to.deep.equal([false, true]);
  });

  it('still publishes the states when the control finds nothing to set', async () => {
    const box = await fixture<HTMLElement>(html`<div></div>`);
    const probe = make();
    probe.quiet = true;
    expect(probe.passesOf(() => box.append(probe))).to.equal(1);
    probe.required = true;
    expect(states(probe, 'required', 'optional')).to.deep.equal([true, false]);
  });

  it('answers for an input in the task that creates it', async () => {
    const form = await fixture<HTMLFormElement>(html`<form></form>`);
    form.innerHTML = '<lr-input name="mail" label="Mail" required></lr-input>';
    const input = form.querySelector<LyraInput>('lr-input')!;
    expect([input.validity.valueMissing, form.checkValidity()]).to.deep.equal([true, false]);
    expect(states(input, 'required', 'invalid', 'valid', 'blank')).to.deep.equal([true, true, false, true]);
    input.value = 'a@example.test';
    expect([input.validity.valid, form.checkValidity()]).to.deep.equal([true, true]);
    expect(states(input, 'invalid', 'valid', 'blank')).to.deep.equal([false, true, false]);
    expect(new FormData(form).get('mail')).to.equal('a@example.test');
    input.disabled = true;
    expect([input.willValidate, new FormData(form).has('mail')]).to.deep.equal([false, false]);
    expect(states(input, 'disabled', 'valid')).to.deep.equal([true, false]);
  });

  it('answers for a radio alone and in a group in the task that creates it', async () => {
    const form = await fixture<HTMLFormElement>(html`<form></form>`);
    form.innerHTML = `<lr-radio name="solo" value="s" required>S</lr-radio>
      <lr-radio-group name="plan" required><lr-radio value="a">A</lr-radio></lr-radio-group>`;
    const [solo, owned] = form.querySelectorAll<LyraRadio>('lr-radio');
    const group = form.querySelector('lr-radio-group')!;
    expect([solo!.validity.valueMissing, owned!.validity.valid, group.validity.valueMissing])
      .to.deep.equal([true, true, true]);
    expect(states(solo!, 'required', 'invalid', 'checked')).to.deep.equal([true, true, false]);
    expect(states(owned!, 'required', 'invalid', 'checked')).to.deep.equal([true, false, false]);
    solo!.checked = true;
    owned!.checked = true;
    expect(form.checkValidity()).to.equal(true);
    expect([...states(solo!, 'valid', 'checked'), ...states(owned!, 'valid', 'checked')])
      .to.deep.equal([true, true, true, true]);
    expect([...new FormData(form)]).to.deep.equal([['solo', 's'], ['plan', 'a']]);
    group.disabled = true;
    expect(states(owned!, 'disabled', 'valid')).to.deep.equal([true, false]);
  });
});
