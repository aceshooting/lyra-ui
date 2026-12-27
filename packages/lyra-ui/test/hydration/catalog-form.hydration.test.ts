import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';

it('hydrated catalog fields honor fieldset disablement, restore and reset', async () => {
  const form = await ssrFixture<HTMLFormElement>(html`
    <form><fieldset disabled>
      <lr-model-select label="Model" required name="model" value="one"></lr-model-select>
      <lr-voice-picker label="Voice" required name="voice" value="two" .catalog=${['two']}></lr-voice-picker>
    </fieldset></form>
  `);
  const fieldset = form.querySelector('fieldset')!;
  const entries = () => [...new FormData(form)];
  expect(entries()).to.deep.equal([]);
  const controls = [
    form.querySelector('lr-model-select')!.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!,
    form.querySelector('lr-voice-picker')!.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!,
    form.querySelector('lr-voice-picker')!.shadowRoot!.querySelector<HTMLButtonElement>('[part="preview-button"]')!,
  ];
  expect(controls.map(control => control.disabled)).to.deep.equal([true, true, true]);
  fieldset.disabled = false;
  expect(entries()).to.deep.equal([['model', 'one'], ['voice', 'two']]);
  for (const tag of ['lr-model-select', 'lr-voice-picker'] as const) {
    const el = form.querySelector(tag)!;
    expect(el.matches(':state(disabled)')).to.equal(false);
    el.formStateRestoreCallback('', 'restore');
    await el.updateComplete;
    expect(el.validity.valueMissing).to.equal(true);
    expect(el.matches(':state(user-invalid)')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[aria-invalid="true"]') === null).to.equal(true);
  }
  form.reset();
  await form.querySelector('lr-voice-picker')!.updateComplete;
  expect(controls.map(control => control.disabled)).to.deep.equal([false, false, false]);
  expect(entries()).to.deep.equal([['model', 'one'], ['voice', 'two']]);
  expect(form.checkValidity()).to.equal(true);
});

it('a hydrated rating can hide its start label without losing its accessible name', async () => {
  const rating = await ssrFixture<HTMLElementTagNameMap['lr-rating']>(
    html`<lr-rating with-label label="Overall" label-placement="start" value="3"></lr-rating>`,
  );
  expect(rating.labelPlacement).to.equal('start');
  rating.labelDisplay = 'hidden';
  await rating.updateComplete;
  expect(rating.shadowRoot!.querySelector('[part="label"]')!.getBoundingClientRect().width).to.equal(0);
  expect(rating.getAttribute('aria-label')).to.equal('Overall');
});
