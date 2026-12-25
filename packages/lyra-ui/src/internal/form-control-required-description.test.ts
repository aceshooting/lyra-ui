import { expect, fixture, html } from '@open-wc/testing';
import '../components/lr-input.js';
import '../components/lr-time-input.js';
import '../components/lr-checkbox-group.js';
import '../components/lr-checkbox.js';
import '../components/lr-color-picker.js';
import '../components/lr-select.js';
import '../components/lr-option.js';
import '../components/lr-file-input.js';
import '../components/lr-signature-pad.js';
import '../components/lr-date-time-input.js';
import '../components/lr-time-zone-picker.js';
import '../components/lr-rating.js';
import '../components/lr-radio.js';
import '../components/lr-radio-group.js';
import type { LyraInput } from '../components/lr-input.js';
import type { LyraSelect } from '../components/forms/select/select.class.js';
import type { LyraRating } from '../components/overlays/rating/rating.class.js';
import type { LyraRadio } from '../components/forms/radio/radio.class.js';
import type { LyraRadioGroup } from '../components/forms/radio/radio-group.class.js';

function description(control: Element): string {
  const root = control.getRootNode() as Document | ShadowRoot;
  const nodes = (control as HTMLElement & { ariaDescribedByElements?: readonly Element[] | null }).ariaDescribedByElements
    ?? (control.getAttribute('aria-describedby')?.match(/\S+/g) ?? []).map((id) => root.getElementById(id));
  const parts = nodes.map((node) => node?.textContent?.trim() ?? '').filter(Boolean);
  const direct = control.getAttribute('aria-description')?.trim();
  if (direct) parts.push(direct);
  return parts.join(' ');
}

const controls = [
  ['lr-input', 'input', true, html`<lr-input label="Email" required></lr-input>`],
  ['lr-time-input', '[part~="input"]', true, html`<lr-time-input label="Start" required></lr-time-input>`],
  ['lr-checkbox-group', 'fieldset', false, html`<lr-checkbox-group label="Topics" required><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>`],
  ['lr-color-picker', '[part="trigger"]', false, html`<lr-color-picker label="Accent" required></lr-color-picker>`],
  ['lr-select', '[part="trigger"]', false, html`<lr-select label="Choice" required auto-commit-single-option><lr-option value="one">One</lr-option></lr-select>`],
  ['lr-file-input', '[part="file-input"]', false, html`<lr-file-input label="Upload" required></lr-file-input>`],
  ['lr-signature-pad', '[part="surface"]', false, html`<lr-signature-pad label="Sign" required></lr-signature-pad>`],
  ['lr-date-time-input', '[role="group"]', false, html`<lr-date-time-input label="When" required></lr-date-time-input>`],
  ['lr-time-zone-picker', '[part="compact-trigger"]', false, html`<lr-time-zone-picker trigger-display="compact" label="Zone" required .timeZones=${['UTC', 'Europe/Paris']}></lr-time-zone-picker>`],
] as const;

for (const [tag, target, exposed, template] of controls) {
  it(`${tag} describes a failed required field once`, async () => {
    const el = await fixture<LyraInput>(template);
    const control = el.shadowRoot!.querySelector(target)!;
    const message = el.validationMessage;
    expect(message, `${tag} exposes a non-empty validationMessage`).to.not.equal('');
    const count = (): number => description(control).split(message).length - 1;
    expect(count(), 'no error').to.equal(1);

    el.errorText = ` ${message} `;
    await el.updateComplete;
    expect(count(), 'error-text matching validationMessage').to.equal(1);

    // Without `aria-required`, the description is the only sign of requiredness beside another error.
    el.errorText = 'Rejected by the server';
    await el.updateComplete;
    expect(count(), 'unrelated error').to.equal(exposed ? 0 : 1);
    expect(control.matches('[aria-required="true"]') || control.querySelector('[aria-required="true"]') !== null).to.equal(exposed);

    el.errorText = '';
    await el.updateComplete;
    expect(count(), 'error cleared').to.equal(1);
  });
}

it('lr-select deduplicates single-option required cue against both selectValueMissing and fieldRequired', async () => {
  const el = await fixture<LyraSelect>(
    html`<lr-select label="Choice" required auto-commit-single-option><lr-option value="one">One</lr-option></lr-select>`,
  );
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]')!;
  expect(description(trigger)).to.equal('Please select an option.');

  el.errorText = 'This field is required.';
  await el.updateComplete;
  expect(description(trigger)).to.equal('This field is required.');

  el.errorText = el.validationMessage;
  await el.updateComplete;
  expect(description(trigger)).to.equal('Please select an option.');
});

it('lr-rating and standalone lr-radio expose required via description without invalid aria-required', async () => {
  const wrap = await fixture<HTMLDivElement>(html`<div>
    <span id="rating-err"></span>
    <lr-rating label="Score" required></lr-rating>
    <span id="radio-err"></span>
    <lr-radio required>Standalone option</lr-radio>
    <lr-radio-group label="Group" required>
      <lr-radio value="a">Grouped A</lr-radio>
    </lr-radio-group>
  </div>`);
  const rating = wrap.querySelector<LyraRating>('lr-rating')!;
  const ratingErr = wrap.querySelector<HTMLSpanElement>('#rating-err')!;
  const standaloneRadio = wrap.querySelector<LyraRadio>('div > lr-radio')!;
  const radioErr = wrap.querySelector<HTMLSpanElement>('#radio-err')!;
  const group = wrap.querySelector<LyraRadioGroup>('lr-radio-group')!;
  const groupedRadio = group.querySelector<LyraRadio>('lr-radio')!;
  await Promise.all([rating.updateComplete, standaloneRadio.updateComplete, group.updateComplete, groupedRadio.updateComplete]);

  // lr-rating: role="slider" omits aria-required, exposes fieldRequired via aria-description,
  // and deduplicates when aria-describedby already carries the same required message.
  expect(rating.hasAttribute('aria-required')).to.equal(false);
  expect(description(rating)).to.equal(rating.validationMessage);
  await expect(rating).to.be.accessible();

  ratingErr.textContent = rating.validationMessage;
  rating.setAttribute('aria-describedby', 'rating-err');
  await rating.updateComplete;
  expect(description(rating).split(rating.validationMessage).length - 1).to.equal(1);

  ratingErr.textContent = 'Rejected by the server';
  rating.removeAttribute('aria-describedby');
  rating.setAttribute('aria-describedby', 'rating-err');
  await rating.updateComplete;
  expect(description(rating)).to.include('Rejected by the server');
  expect(description(rating)).to.include(rating.validationMessage);

  // standalone lr-radio: role="radio" omits aria-required and exposes radioRequired via description.
  const standaloneBase = standaloneRadio.shadowRoot!.querySelector('[role="radio"]')!;
  expect(standaloneBase.hasAttribute('aria-required')).to.equal(false);
  expect(description(standaloneBase)).to.equal(standaloneRadio.validationMessage);
  await expect(standaloneRadio).to.be.accessible();

  radioErr.textContent = standaloneRadio.validationMessage;
  standaloneRadio.setAttribute('aria-describedby', 'radio-err');
  await standaloneRadio.updateComplete;
  expect(description(standaloneBase).split(standaloneRadio.validationMessage).length - 1).to.equal(1);

  // grouped lr-radio: radiogroup keeps aria-required="true", child role="radio" omits aria-required.
  const groupBase = group.shadowRoot!.querySelector('[role="radiogroup"]')!;
  const groupedBase = groupedRadio.shadowRoot!.querySelector('[role="radio"]')!;
  expect(groupBase.getAttribute('aria-required')).to.equal('true');
  expect(groupedBase.hasAttribute('aria-required')).to.equal(false);
});
