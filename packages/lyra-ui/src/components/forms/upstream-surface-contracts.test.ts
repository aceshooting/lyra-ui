import { expect, fixture, html } from '@open-wc/testing';
import type { LyraColorPicker } from './color-picker/color-picker.class.js';
import type { LyraTimeInput } from './input/time-input.class.js';
import '../lr-color-picker.js';
import '../lr-time-input.js';

describe('validationTarget', () => {
  it('lr-color-picker reports a control of its own and cannot be reassigned', async () => {
    const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline></lr-color-picker>`);
    const target = el.validationTarget;
    expect(target !== null && el.shadowRoot!.contains(target)).to.equal(true);
    expect(Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Object.getPrototypeOf(el)), 'validationTarget')?.set
      ?? Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'validationTarget')?.set).to.equal(undefined);
  });

  it('lr-time-input reports a segment of its own', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input label="Start" value="10:00"></lr-time-input>`);
    const target = el.validationTarget;
    expect(target !== null && el.shadowRoot!.contains(target)).to.equal(true);
  });
});

describe('lr-time-input closing while disabled', () => {
  it('cannot veto lr-hide once the picker is disabled', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset>
      <lr-time-input label="Start" hour-format="24" value="10:00" style="--lr-duration-base: 0ms"></lr-time-input>
    </fieldset>`);
    const el = fieldset.querySelector<LyraTimeInput>('lr-time-input')!;
    await el.show();
    expect(el.open).to.equal(true);
    const seen: boolean[] = [];
    el.addEventListener('lr-hide', (event) => {
      seen.push(event.cancelable);
      event.preventDefault();
    });
    // A disabled fieldset reaches the control before its next update closes the picker.
    fieldset.disabled = true;
    await el.hide();
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(seen).to.deep.equal([false]);
  });

  it('still lets an enabled picker veto lr-hide', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input label="Start" hour-format="24" value="10:00"></lr-time-input>`);
    await el.show();
    el.addEventListener('lr-hide', (event) => event.preventDefault());
    await el.hide();
    expect(el.open).to.equal(true);
  });
});
