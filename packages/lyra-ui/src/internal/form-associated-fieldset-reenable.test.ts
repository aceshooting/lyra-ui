import { expect, fixture, html } from '@open-wc/testing';
import { unsafeStatic, html as staticHtml } from 'lit/static-html.js';
import '../components/lr-input.js';
import '../components/lr-textarea.js';
import '../components/lr-number-input.js';
import '../components/lr-select.js';
import '../components/lr-combobox.js';
import '../components/lr-date-input.js';
import '../components/lr-time-input.js';
import '../components/lr-native-time-input.js';
import '../components/lr-phone-input.js';
import '../components/lr-otp-input.js';
import '../components/lr-token-input.js';
import '../components/lr-checkbox.js';
import '../components/lr-switch.js';
import '../components/lr-radio-group.js';
import '../components/lr-radio.js';
import '../components/lr-checkbox-group.js';
import '../components/lr-file-input.js';
import '../components/lr-color-picker.js';
import '../components/lr-date-time-input.js';
import '../components/lr-duration-input.js';
import '../translations/fr/shared.js';
import '../translations/fr/forms.js';
import '../translations/fr/media.js';

interface Validated extends HTMLElement {
  readonly validity: ValidityState;
  readonly validationMessage: string;
  readonly updateComplete: Promise<boolean>;
}

/** Required, empty controls that report `valueMissing` while enabled. */
const TAGS = [
  'lr-input',
  'lr-textarea',
  'lr-number-input',
  'lr-select',
  'lr-combobox',
  'lr-date-input',
  'lr-time-input',
  'lr-native-time-input',
  'lr-phone-input',
  'lr-otp-input',
  'lr-token-input',
  'lr-checkbox',
  'lr-switch',
  'lr-radio-group',
  'lr-checkbox-group',
  'lr-file-input',
  'lr-color-picker',
  'lr-date-time-input',
  'lr-duration-input',
] as const;

function control(tag: string): unknown {
  const t = unsafeStatic(tag);
  if (tag === 'lr-radio-group') {
    return staticHtml`<${t} required label="Choice"><lr-radio value="a">A</lr-radio></${t}>`;
  }
  if (tag === 'lr-checkbox-group') {
    return staticHtml`<${t} required label="Choice"><lr-checkbox value="a">A</lr-checkbox></${t}>`;
  }
  if (tag === 'lr-checkbox' || tag === 'lr-switch') return staticHtml`<${t} required>Field</${t}>`;
  return staticHtml`<${t} required label="Field"></${t}>`;
}

async function settle(el: Validated): Promise<void> {
  await el.updateComplete;
  await el.updateComplete;
}

// An empty required control inside a fieldset that starts disabled must, once the fieldset is
// enabled, report exactly what the same control reports when it was never disabled: a native
// `<input required>` raises `valueMissing` immediately, before any edit.
for (const locale of ['en', 'fr'] as const) {
  describe(`required control re-enabled by its fieldset (${locale})`, () => {
    for (const tag of TAGS) {
      it(`${tag} reports valueMissing as soon as the fieldset enables it`, async () => {
        const form = await fixture<HTMLFormElement>(html`
          <form lang=${locale}>
            <fieldset id="toggled" disabled>${control(tag)}</fieldset>
            <fieldset id="baseline">${control(tag)}</fieldset>
          </form>
        `);
        const fieldset = form.querySelector<HTMLFieldSetElement>('#toggled')!;
        const el = fieldset.querySelector<Validated>(tag)!;
        const baseline = form.querySelector<Validated>(`#baseline ${tag}`)!;
        await settle(el);
        await settle(baseline);
        expect(baseline.validity.valueMissing, 'baseline is missing a value').to.equal(true);
        expect(el.validity.valueMissing, 'barred while the fieldset is disabled').to.equal(false);

        fieldset.disabled = false;
        await settle(el);

        expect(el.validity.valueMissing, 'valueMissing after enabling').to.equal(true);
        expect(el.validity.valid).to.equal(false);
        expect(el.validationMessage).to.equal(baseline.validationMessage);
        if (locale === 'fr' && tag === 'lr-input') {
          expect(el.validationMessage).to.equal('Ce champ est obligatoire.');
        }
        baseline.remove();
        expect(form.checkValidity(), 'form validity').to.equal(false);

        fieldset.disabled = true;
        await settle(el);
        expect(el.validity.valueMissing, 'barred again').to.equal(false);
        expect(form.checkValidity()).to.equal(true);
      });
    }
  });
}
