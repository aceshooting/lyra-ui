import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-tool-param-form.js';
import type { LyraToolParamForm, FlatToolParamSchema } from '../../lr-tool-param-form.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import type { LyraSelect } from '../../forms/select/select.class.js';
import type { LyraNumberInput } from '../../forms/input/number-input.class.js';
import { basicSchema, field, assertiveSinkTexts } from '../../../../test/tool-param-form-fixtures.js';

it('provides rendered hover feedback for native text and number controls', async () => {
  const el = await fixture<LyraToolParamForm>(html`
    <lr-tool-param-form data-lr-theme-scope
      style="--lr-transition-fast: 0s; --lr-color-brand: rgb(1, 2, 3)"
      .schema=${basicSchema}
    ></lr-tool-param-form>
  `);
  const input = el.shadowRoot!.querySelector('input.control') as HTMLInputElement;
  try {
    await hoverUntilMatched(input, 'native control never received the pointer hover state');
    await waitUntil(
      () => getComputedStyle(input).borderTopColor === 'rgb(1, 2, 3)',
      'hover border colour never rendered',
    );
    expect(getComputedStyle(input).borderTopColor).to.equal('rgb(1, 2, 3)');
  } finally {
    await resetMouse();
  }
});

it('renders one control per property, in schema key order, matched to its type', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const fields = el.shadowRoot!.querySelectorAll('[part="field"]');
  expect(fields.length).to.equal(4);
  expect(Array.from(fields).map((f) => (f as HTMLElement).dataset['key'])).to.deep.equal([
    'city',
    'units',
    'days',
    'notify',
  ]);

  expect(field(el, 'city').querySelector('input[type="text"]')).to.exist;
  expect(field(el, 'units').querySelector('lr-select')).to.exist;
  expect(field(el, 'units').querySelectorAll('lr-option').length).to.equal(2);
  const daysInput = field(el, 'days').querySelector('lr-number-input') as LyraNumberInput;
  expect((daysInput) != null).to.equal(true);
  expect(daysInput.step).to.equal(1);
  expect(field(el, 'notify').querySelector('lr-select')).to.exist;
});

it('exposes the string native input and the composed lr-number-input as [part="control"] for external theming', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const textInput = field(el, 'city').querySelector('input[type="text"]') as HTMLInputElement;
  const numberInput = field(el, 'days').querySelector('lr-number-input') as LyraNumberInput;
  expect(textInput.getAttribute('part')).to.equal('control');
  expect(numberInput.getAttribute('part')).to.equal('control');
});

it('uses schema.title as the label, falling back to the property key', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  expect(field(el, 'city').querySelector('[part="label"]')!.textContent).to.equal('City');
  expect((field(el, 'units').querySelector('lr-select') as HTMLElement & { label: string }).label).to.equal('units');
});

it('renders schema.description as helper text under the field', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  expect(field(el, 'city').querySelector('[part="description"]')!.textContent).to.equal(
    'Where to look up the forecast.',
  );
  expect((field(el, 'units').querySelector('[part="description"]')) === null).to.be.true;
});

it('marks a required field without applying HTML nonempty semantics to the inner control', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  expect(field(el, 'city').hasAttribute('data-required')).to.be.true;
  expect(field(el, 'units').hasAttribute('data-required')).to.be.false;
  const input = field(el, 'city').querySelector('input') as HTMLInputElement;
  expect(input.required).to.be.false;
  expect(input.getAttribute('aria-required')).to.equal('true');
});

it('renders aria-required="false" (not omitted) on a non-required lr-number-input and a non-required lr-select', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const daysInput = field(el, 'days').querySelector('lr-number-input') as LyraNumberInput;
  expect(daysInput.getAttribute('aria-required')).to.equal('false');
  const notifySelect = field(el, 'notify').querySelector('lr-select') as HTMLElement;
  expect(notifySelect.getAttribute('aria-required')).to.equal('false');
  const unitsSelect = field(el, 'units').querySelector('lr-select') as HTMLElement;
  expect(unitsSelect.getAttribute('aria-required')).to.equal('false');
});

it('marks a required nested lr-select through its composed control contract', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: { mode: { type: 'string', enum: ['fast', 'careful'] } },
    required: ['mode'],
  };
  const el = (await fixture(html`<lr-tool-param-form .schema=${schema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const select = field(el, 'mode').querySelector('lr-select') as HTMLElement & { required: boolean };
  expect(select.required).to.be.true;
  expect(select.getAttribute('aria-required')).to.equal('true');
});

it('renders aria-invalid="false" (not omitted) on a native input until touched with an error, then "true"', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const cityInput = field(el, 'city').querySelector('input') as HTMLInputElement;
  expect(cityInput.getAttribute('aria-invalid')).to.equal('false');

  field(el, 'city').dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(cityInput.getAttribute('aria-invalid')).to.equal('true');

  // days has no validation error, so the composed <lr-number-input>'s own errorText (which drives
  // its internal aria-invalid, mirroring the raw text input's own attribute above) stays empty.
  const daysInput = field(el, 'days').querySelector('lr-number-input') as LyraNumberInput;
  expect(daysInput.errorText).to.equal('');
});

it('renders the group owner aria-invalid explicitly only after interaction and never while barred', async () => {
  const form = (await fixture(html`
    <form>
      <fieldset>
        <lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>
      </fieldset>
    </form>
  `)) as HTMLFormElement;
  const fieldset = form.querySelector('fieldset') as HTMLFieldSetElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  expect(base.getAttribute('aria-invalid')).to.equal('false');
  expect(el.reportValidity()).to.equal(false);
  await el.updateComplete;
  expect(base.getAttribute('aria-invalid')).to.equal('true');

  el.value = { city: 'Paris' };
  await el.updateComplete;
  expect(base.getAttribute('aria-invalid')).to.equal('false');

  el.setCustomValidity('Rejected by the tool');
  await el.updateComplete;
  expect(base.getAttribute('aria-invalid')).to.equal('true');

  fieldset.disabled = true;
  await el.updateComplete;
  expect(base.getAttribute('aria-invalid')).to.equal('false');

  fieldset.disabled = false;
  await el.updateComplete;
  expect(base.getAttribute('aria-invalid')).to.equal('true');

  el.disabled = true;
  await el.updateComplete;
  expect(base.getAttribute('aria-invalid')).to.equal('false');

  el.disabled = false;
  el.setCustomValidity('');
  el.value = {};
  await el.updateComplete;
  expect(base.getAttribute('aria-invalid')).to.equal('true');

  form.reset();
  await el.updateComplete;
  expect(base.getAttribute('aria-invalid')).to.equal('false');
});

it('updates the group owner aria-invalid when reportValidity reveals an existing custom error', async () => {
  const el = await fixture<LyraToolParamForm>(html`<lr-tool-param-form></lr-tool-param-form>`);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  el.setCustomValidity('Rejected by the tool.');
  await el.updateComplete;
  expect(base.getAttribute('aria-invalid'), 'the custom error starts pristine').to.equal('false');

  expect(el.reportValidity()).to.equal(false);
  await el.updateComplete;
  expect(base.getAttribute('aria-invalid'), 'reportValidity establishes interaction').to.equal('true');
});

it('falls back to schema default for a field missing from value, without mutating the value property', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const daysInput = field(el, 'days').querySelector('lr-number-input') as LyraNumberInput;
  expect(daysInput.value).to.equal('3');
  expect(el.value['days']).to.be.undefined;
  expect(el.effectiveValue['days']).to.equal(3);
});

it('renders an explicit value over the schema default', async () => {
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${basicSchema} .value=${{ days: 10 }}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  const daysInput = field(el, 'days').querySelector('lr-number-input') as LyraNumberInput;
  expect(daysInput.value).to.equal('10');
});

it('emits lr-input with the full resolved value object on a text field edit', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const input = field(el, 'city').querySelector('input') as HTMLInputElement;

  setTimeout(() => {
    input.value = 'Paris';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const ev = await oneEvent(el, 'lr-input');
  expect(ev.detail.value.city).to.equal('Paris');
  // The full object, including defaults for fields never touched.
  expect(ev.detail.value.units).to.equal('celsius');
  expect(ev.detail.value.days).to.equal(3);
  expect(el.value).to.deep.equal({ city: 'Paris' });
});

it('emits lr-input on a number field edit, clearing to undefined on an empty input', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const input = field(el, 'days').querySelector('lr-number-input') as LyraNumberInput;

  setTimeout(() => {
    input.value = '7';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  let ev = await oneEvent(el, 'lr-input');
  expect(ev.detail.value.days).to.equal(7);

  setTimeout(() => {
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  ev = await oneEvent(el, 'lr-input');
  expect(ev.detail.value.days).to.be.undefined;
});

it('emits lr-input on an explicit boolean selection', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const select = field(el, 'notify').querySelector('lr-select') as HTMLElement & { value: string };

  setTimeout(() => {
    select.value = 'true';
    select.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
  });
  const ev = await oneEvent(el, 'lr-input');
  expect(ev.detail.value.notify).to.be.true;
});

it('resets a boolean field to unset via its empty select option, removing it from value entirely', async () => {
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${basicSchema} .value=${{ notify: true }}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  expect(el.value['notify']).to.be.true;
  const select = field(el, 'notify').querySelector('lr-select') as HTMLElement & { value: string };

  setTimeout(() => {
    select.value = '';
    select.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
  });
  const ev = await oneEvent(el, 'lr-input');

  expect(Object.prototype.hasOwnProperty.call(ev.detail.value, 'notify')).to.be.false;
  expect(Object.prototype.hasOwnProperty.call(el.value, 'notify')).to.be.false;
});

it('ignores a boolean-select unset (empty-option) event while effectively disabled', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: { confirm: { type: 'boolean' } },
  };
  const el = (await fixture(
    html`<lr-tool-param-form disabled .schema=${schema} .value=${{ confirm: true }}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  const select = field(el, 'confirm').querySelector('lr-select') as HTMLElement & { value: string };
  let inputFired = false;
  el.addEventListener('lr-input', () => (inputFired = true));

  select.value = '';
  select.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
  await el.updateComplete;

  expect(inputFired, 'the unset branch must no-op while effectively disabled').to.be.false;
  expect(el.value).to.deep.equal({ confirm: true });
});

it('bridges a string field\'s native focus/blur out through the shadow boundary as host focus/blur events', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const input = field(el, 'city').querySelector('input') as HTMLInputElement;

  const focusPromise = oneEvent(el, 'focus');
  input.dispatchEvent(new Event('focus'));
  await focusPromise;

  const blurPromise = oneEvent(el, 'blur');
  input.dispatchEvent(new Event('blur'));
  await blurPromise;
});

it('bridges a number field\'s native focus/blur out through the shadow boundary as host focus/blur events', async () => {
  // Unlike the string field above, the composed <lr-number-input> already re-dispatches its own
  // bubbling, composed focus/blur (see its class doc) -- so the synthetic native event starts one
  // shadow level deeper, on its own internal native <input>, and <lr-tool-param-form> adds no
  // relay of its own (which would otherwise double-fire it).
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const numberInput = field(el, 'days').querySelector('lr-number-input') as LyraNumberInput;
  const input = numberInput.shadowRoot!.querySelector('input') as HTMLInputElement;

  const focusPromise = oneEvent(el, 'focus');
  input.dispatchEvent(new Event('focus'));
  await focusPromise;

  const blurPromise = oneEvent(el, 'blur');
  input.dispatchEvent(new Event('blur'));
  await blurPromise;
});

it('emits lr-validity-change on mount with the initial validity', async () => {
  const el = document.createElement('lr-tool-param-form') as LyraToolParamForm;
  el.schema = basicSchema;
  const promise = oneEvent(el, 'lr-validity-change');
  document.body.appendChild(el);
  const ev = await promise;
  expect(ev.detail.valid).to.be.false;
  expect(ev.detail.errors).to.have.property('city');
  el.remove();
});

it('emits lr-validity-change again once the required field is filled, and not on unrelated edits', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  await el.updateComplete;

  setTimeout(() => {
    el.value = { city: 'Paris' };
  });
  const ev = await oneEvent(el, 'lr-validity-change');
  expect(ev.detail.valid).to.be.true;
  expect(ev.detail.errors).to.deep.equal({});

  let fired = false;
  el.addEventListener('lr-validity-change', () => (fired = true));
  el.value = { city: 'Paris', days: 5 };
  await el.updateComplete;
  expect(fired, 'validity did not actually change, so the event must not re-fire').to.be.false;
});

it('publishes custom, own-disabled, and fieldset-disabled validity as frozen deduplicated snapshots', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`
    <fieldset>
      <lr-tool-param-form
        .schema=${basicSchema}
        .value=${{ city: 'Paris' }}
      ></lr-tool-param-form>
    </fieldset>
  `);
  const el = fieldset.querySelector('lr-tool-param-form') as LyraToolParamForm;
  await el.updateComplete;
  const snapshots: CustomEvent<{ valid: boolean; errors: Record<string, string> }>[] = [];
  el.addEventListener('lr-validity-change', (event) => snapshots.push(event));

  el.setCustomValidity('Rejected by policy.');
  expect(snapshots).to.have.lengthOf(1);
  expect(snapshots[0]!.detail).to.deep.equal({
    valid: false,
    errors: { base: 'Rejected by policy.' },
  });
  expect(Object.isFrozen(snapshots[0]!.detail)).to.equal(true);
  expect(Object.isFrozen(snapshots[0]!.detail.errors)).to.equal(true);
  expect(el.errors).to.deep.equal({ base: 'Rejected by policy.' });
  expect(Object.isFrozen(el.errors)).to.equal(true);

  el.setCustomValidity('Rejected by policy.');
  expect(snapshots, 'an identical effective snapshot is deduplicated').to.have.lengthOf(1);

  el.disabled = true;
  expect(snapshots[1]!.detail).to.deep.equal({ valid: true, errors: {} });
  expect(el.willValidate).to.equal(false);
  el.disabled = false;
  expect(snapshots[2]!.detail.valid).to.equal(false);

  fieldset.disabled = true;
  await el.updateComplete;
  expect(snapshots[3]!.detail).to.deep.equal({ valid: true, errors: {} });
  expect(el.willValidate).to.equal(false);
  fieldset.disabled = false;
  await el.updateComplete;
  expect(snapshots[4]!.detail.valid).to.equal(false);
});

it('emits a cancelable lr-invalid alias and forwards its veto to the native invalid event', async () => {
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  let alias: CustomEvent | undefined;
  el.addEventListener('lr-invalid', (event) => {
    alias = event;
    event.preventDefault();
  });
  const native = new Event('invalid', { cancelable: true });

  expect(el.dispatchEvent(native)).to.equal(false);
  expect(alias?.cancelable).to.equal(true);
  expect(alias?.defaultPrevented).to.equal(true);
  expect(native.defaultPrevented).to.equal(true);
});

it('clears visited fields and revealed errors when a different schema is assigned', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  el.reportValidity();
  await el.updateComplete;
  expect(field(el, 'city').querySelector('[part="error"]') !== null).to.equal(true);
  el.schema = { type: 'object', properties: { city: { type: 'string', title: 'Town' } }, required: ['city'] };
  await el.updateComplete;
  expect(field(el, 'city').querySelector('[part="error"]') === null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  el.reportValidity();
  await el.updateComplete;
  el.schema = { type: 'object', properties: { city: { type: 'string', title: 'Town' } }, required: ['city'] };
  await el.updateComplete;
  expect(field(el, 'city').querySelector('[part="error"]') !== null, 'an identical rebuilt schema keeps the revealed error').to.equal(true);
});

it('does not render an inline error until the field has been visited (focusout)', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  expect((field(el, 'city').querySelector('[part="error"]')) === null).to.be.true;

  field(el, 'city').dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(field(el, 'city').querySelector('[part="error"]')!.textContent).to.equal('This field is required.');
});

it('joins description and touched-error ids into aria-describedby on a native control', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const cityField = field(el, 'city');
  const input = cityField.querySelector('input') as HTMLInputElement;
  expect(input.getAttribute('aria-describedby')).to.equal(`${input.id}-desc`);

  cityField.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
  await el.updateComplete;

  expect(input.getAttribute('aria-describedby')).to.equal(`${input.id}-desc ${input.id}-err`);
});

it('retints only an invalid native control border through its component CSS property and restores the resting border', async () => {
  const el = (await fixture(html`<lr-tool-param-form data-lr-theme-scope style="--lr-transition-fast: 0s;" .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  el.style.setProperty('--lr-tool-param-form-invalid-border-color', 'rgb(10, 20, 30)');
  el.setAttribute('data-lr-theme-scope', '');
  el.style.setProperty('--lr-color-border', 'rgb(40, 50, 60)');
  const city = field(el, 'city').querySelector('input') as HTMLInputElement;

  expect(getComputedStyle(city).borderColor).to.equal('rgb(40, 50, 60)');

  field(el, 'city').dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(getComputedStyle(city).borderColor).to.equal('rgb(10, 20, 30)');

  city.value = 'Paris';
  city.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(getComputedStyle(city).borderColor).to.equal('rgb(40, 50, 60)');
});

it('announces newly visible validation errors once through the shared assertive light-DOM sink', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: { city: { type: 'string', title: 'City' } },
    required: ['city'],
  };
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${schema}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  expect(assertiveSinkTexts(), 'an untouched invalid field stays silent on mount').to.deep.equal([]);

  const cityField = field(el, 'city');
  cityField.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
  await el.updateComplete;
  const error = cityField.querySelector('[part="error"]')!;
  expect(error.getAttribute('role')).to.equal(null);
  expect(assertiveSinkTexts()).to.deep.equal(['This field is required.']);

  const input = cityField.querySelector('input') as HTMLInputElement;
  input.value = 'Paris';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  // An empty string is deliberately a present string value for this JSON-schema subset. Remove the
  // key entirely to create a second required-value transition after the valid spell.
  el.value = {};
  await el.updateComplete;
  expect(assertiveSinkTexts()).to.deep.equal(['This field is required.', 'This field is required.']);

  el.remove();
  expect(document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`).length).to.equal(0);
});

it('reportValidity() reveals inline errors immediately and returns overall validity', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  expect((field(el, 'city').querySelector('[part="error"]')) === null).to.be.true;

  expect(el.reportValidity()).to.be.false;
  await el.updateComplete;
  expect(field(el, 'city').querySelector('[part="error"]')).to.exist;

  el.value = { city: 'Paris' };
  await el.updateComplete;
  expect(el.reportValidity()).to.be.true;
});

it('focuses the first invalid nested or native field during direct and form validation', async () => {
  const focusSchema: FlatToolParamSchema = {
    type: 'object',
    properties: {
      mode: { type: 'string', enum: ['fast', 'careful'] },
      city: { type: 'string' },
      confirm: { type: 'boolean' },
    },
    required: ['mode', 'city', 'confirm'],
  };
  const form = (await fixture(html`
    <form>
      <button type="button" id="sentinel">Before</button>
      <lr-tool-param-form name="args" .schema=${focusSchema}></lr-tool-param-form>
      <button type="submit">Submit</button>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
  const sentinel = form.querySelector('#sentinel') as HTMLButtonElement;
  const nestedSelect = field(el, 'mode').querySelector('lr-select') as HTMLElement & {
    updateComplete: Promise<unknown>;
  };
  await nestedSelect.updateComplete;

  sentinel.focus();
  expect(el.reportValidity()).to.be.false;
  expect(document.activeElement?.localName).to.equal('lr-tool-param-form');
  expect(el.shadowRoot!.activeElement?.localName).to.equal('lr-select');
  expect(nestedSelect.shadowRoot!.activeElement?.getAttribute('part')).to.equal('trigger');

  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });
  sentinel.focus();
  form.requestSubmit();
  expect(submits).to.equal(0);
  expect(document.activeElement?.localName).to.equal('lr-tool-param-form');
  expect(el.shadowRoot!.activeElement?.localName).to.equal('lr-select');
  expect(nestedSelect.shadowRoot!.activeElement?.getAttribute('part')).to.equal('trigger');

  el.value = { mode: 'fast' };
  await el.updateComplete;
  const cityInput = field(el, 'city').querySelector('input') as HTMLInputElement;
  sentinel.focus();
  expect(el.reportValidity()).to.be.false;
  expect(document.activeElement?.localName).to.equal('lr-tool-param-form');
  expect(el.shadowRoot!.activeElement?.id).to.equal(cityInput.id);

  el.value = { mode: 'fast', city: 'Paris' };
  await el.updateComplete;
  const nestedBooleanSelect = field(el, 'confirm').querySelector('lr-select') as HTMLElement & {
    updateComplete: Promise<unknown>;
  };
  await nestedBooleanSelect.updateComplete;
  sentinel.focus();
  expect(el.reportValidity()).to.be.false;
  expect(document.activeElement?.localName).to.equal('lr-tool-param-form');
  expect(el.shadowRoot!.activeElement?.localName).to.equal('lr-select');
  expect(nestedBooleanSelect.shadowRoot!.activeElement?.getAttribute('part')).to.equal('trigger');
});

it('treats a required boolean as property presence, so false and true are both valid values', async () => {
  const requiredBoolSchema: FlatToolParamSchema = {
    type: 'object',
    properties: { confirm: { type: 'boolean' } },
    required: ['confirm'],
  };
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${requiredBoolSchema}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  const booleanSelect = field(el, 'confirm').querySelector('lr-select') as HTMLElement & { required: boolean };
  expect(
    booleanSelect.required,
    'the nested control announces and paints required while the outer schema validator stays authoritative',
  ).to.be.true;
  expect(booleanSelect.getAttribute('aria-required')).to.equal('true');
  expect(el.checkValidity()).to.be.false;

  el.value = { confirm: false };
  expect(el.checkValidity()).to.be.true;

  el.value = { confirm: true };
  expect(el.checkValidity()).to.be.true;

  el.schema = {
    ...requiredBoolSchema,
    properties: { confirm: { type: 'boolean', default: false } },
  };
  el.value = {};
  expect(el.effectiveValue['confirm']).to.be.false;
  expect(el.checkValidity()).to.be.true;
});

it('accepts empty strings, zero, and false when their required properties are present', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: {
      text: { type: 'string' },
      count: { type: 'number' },
      enabled: { type: 'boolean' },
    },
    required: ['text', 'count', 'enabled'],
  };
  const el = (await fixture(
    html`<lr-tool-param-form
      .schema=${schema}
      .value=${{ text: '', count: 0, enabled: false }}
    ></lr-tool-param-form>`,
  )) as LyraToolParamForm;

  expect(el.errors).to.deep.equal({});
  expect(el.checkValidity()).to.be.true;

  el.value = { text: undefined, count: 0, enabled: false };
  expect(el.errors['text']).to.equal('This field is required.');
  expect(el.checkValidity()).to.be.false;
});

it('validates every supported property type and string enum even when fields are optional', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: {
      text: { type: 'string' },
      amount: { type: 'number' },
      count: { type: 'integer' },
      enabled: { type: 'boolean' },
      mode: { type: 'string', enum: ['fast', 'safe'] },
    },
  };
  const el = (await fixture(
    html`<lr-tool-param-form
      .schema=${schema}
      .value=${{ text: 1, amount: '2', count: 2.5, enabled: 'false', mode: 'unknown' }}
    ></lr-tool-param-form>`,
  )) as LyraToolParamForm;

  expect(el.errors).to.have.keys(['text', 'amount', 'count', 'enabled', 'mode']);
  expect(el.errors['text']).to.equal('Must be a string.');
  expect(el.errors['amount']).to.equal('Must be a finite number.');
  expect(el.errors['count']).to.equal('Must be a whole number.');
  expect(el.errors['enabled']).to.equal('Must be a boolean.');
  expect(el.errors['mode']).to.equal('Must be one of: fast or safe.');
  expect(el.validity.typeMismatch).to.be.true;
  expect(el.validity.stepMismatch).to.be.true;
  expect(el.validity.customError).to.be.true;
  expect(el.checkValidity()).to.be.false;

  el.value = { text: '', amount: 0, count: 2, enabled: false, mode: 'fast' };
  expect(el.errors).to.deep.equal({});
  expect(el.checkValidity()).to.be.true;

  expect(Object.isFrozen(el.value)).to.equal(true);
  expect(() => {
    (el.value as Record<string, unknown>)['enabled'] = 'no';
  }).to.throw(TypeError);
  el.value = { ...el.value, enabled: 'no' };
  expect(el.checkValidity()).to.be.false;
  expect(el.errors['enabled']).to.equal('Must be a boolean.');
});

it('localizes validation messages via .strings, leaving English default output unchanged elsewhere', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: {
      text: { type: 'string' },
      amount: { type: 'number' },
      count: { type: 'integer' },
      enabled: { type: 'boolean' },
    },
  };
  const el = (await fixture(
    html`<lr-tool-param-form
      .schema=${schema}
      .value=${{ text: 1, amount: '2', count: 2.5, enabled: 'false' }}
      .strings=${{
        fieldMustBeString: 'Doit être une chaîne.',
        fieldMustBeNumber: 'Doit être un nombre fini.',
        fieldMustBeInteger: 'Doit être un nombre entier.',
        fieldMustBeBoolean: 'Doit être un booléen.',
      }}
    ></lr-tool-param-form>`,
  )) as LyraToolParamForm;

  expect(el.errors['text']).to.equal('Doit être une chaîne.');
  expect(el.errors['amount']).to.equal('Doit être un nombre fini.');
  expect(el.errors['count']).to.equal('Doit être un nombre entier.');
  expect(el.errors['enabled']).to.equal('Doit être un booléen.');
});

it('localizes the unsupported-field-type and schema-shape messages via .strings, with interpolation', async () => {
  const weirdSchema = {
    type: 'object',
    properties: { nested: { type: 'object' } },
  } as unknown as FlatToolParamSchema;
  const el = (await fixture(
    html`<lr-tool-param-form
      .schema=${weirdSchema}
      .strings=${{ unsupportedFieldType: 'Type de champ non pris en charge : "{type}".' }}
    ></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  expect(el.errors['nested']).to.equal('Type de champ non pris en charge : "object".');
  await el.updateComplete;
  expect(field(el, 'nested').querySelector('.unsupported')!.textContent).to.equal(
    'Type de champ non pris en charge : "object".',
  );

  const flatSchema = { type: 'object', properties: [] } as unknown as FlatToolParamSchema;
  const flatEl = (await fixture(
    html`<lr-tool-param-form
      .schema=${flatSchema}
      .strings=${{ schemaPropertiesMustBeFlat: 'Les propriétés du schéma doivent être un objet plat.' }}
    ></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  expect(flatEl.formError).to.equal('Les propriétés du schéma doivent être un objet plat.');
});

it('falls back to the empty schema ({ type: "object", properties: {} }) when schema is set to null', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  expect(el.shadowRoot!.querySelectorAll('[part="field"]').length).to.equal(4);

  el.schema = null as unknown as FlatToolParamSchema;
  await el.updateComplete;
  expect(el.schema).to.deep.equal({ type: 'object', properties: {} });
  expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;
});

it('falls back to {} when value is set to null', async () => {
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${basicSchema} .value=${{ city: 'Paris' }}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  expect(el.value).to.deep.equal({ city: 'Paris' });

  el.value = null as unknown as Record<string, unknown>;
  await el.updateComplete;
  expect(el.value).to.deep.equal({});
  expect(el.errors['city']).to.equal('This field is required.');
});

it('flags a non-numeric value on an integer field as a type mismatch, not merely a step mismatch', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: { count: { type: 'integer' } },
  };
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${schema} .value=${{ count: 'not-a-number' }}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  expect(el.errors['count']).to.equal('Must be a whole number.');
  expect(el.validity.typeMismatch).to.be.true;
  expect(el.checkValidity()).to.be.false;
});

it('surfaces a form-level required error for a key listed in required but absent from properties (a dangling reference)', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: { city: { type: 'string' } },
    required: ['city', 'ghost'],
  };
  const el = (await fixture(html`<lr-tool-param-form .schema=${schema}></lr-tool-param-form>`)) as LyraToolParamForm;
  // No rendered field exists for "ghost" -- it isn't a schema property -- yet it still blocks validity.
  expect((field(el, 'ghost')) === null).to.equal(true);
  expect(el.errors['ghost']).to.equal('This field is required.');
  expect(el.checkValidity()).to.be.false;

  el.value = { city: 'Paris', ghost: 'anything' };
  expect(el.errors['ghost']).to.be.undefined;
  expect(el.checkValidity()).to.be.true;
});

it('renders and focuses a localized error for an unmet required key that has no matching property', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: {},
    required: ['ghost'],
  };
  const el = (await fixture(
    html`<lr-tool-param-form
      .schema=${schema}
      .strings=${{ toolParamMissingProperty: 'Missing schema property: {key}' }}
    ></lr-tool-param-form>`,
  )) as LyraToolParamForm;

  expect(el.reportValidity()).to.be.false;
  await el.updateComplete;
  await Promise.resolve();

  const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"][data-missing-property]');
  expect((error) != null).to.equal(true);
  expect(error!.textContent).to.equal('Missing schema property: ghost');
  expect(error!.tabIndex).to.equal(-1);
  expect((el.shadowRoot!.activeElement) === (error)).to.equal(true);
});

it('formStateRestoreCallback recovers to {} on invalid persisted JSON, and restores valid JSON normally', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;

  el.formStateRestoreCallback('{not valid json', 'restore');
  await el.updateComplete;
  expect(el.value).to.deep.equal({});

  el.formStateRestoreCallback(JSON.stringify({ city: 'Rome' }), 'restore');
  await el.updateComplete;
  expect(el.value).to.deep.equal({ city: 'Rome' });
});

it('fails closed when a value key shadows toJSON such that JSON.stringify would return undefined', async () => {
  const el = (await fixture(html`<lr-tool-param-form></lr-tool-param-form>`)) as LyraToolParamForm;
  el.value = { toJSON: () => undefined } as unknown as Record<string, unknown>;
  await el.updateComplete;
  expect(el.formError).to.equal('Value must be JSON-serializable.');
  expect(el.checkValidity()).to.be.false;
});

it('ignores a boolean-select change event while effectively disabled', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: { confirm: { type: 'boolean' } },
  };
  const el = (await fixture(
    html`<lr-tool-param-form disabled .schema=${schema}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  const select = field(el, 'confirm').querySelector('lr-select') as HTMLElement & { value: string };
  let inputFired = false;
  el.addEventListener('lr-input', () => (inputFired = true));

  select.value = 'true';
  select.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
  await el.updateComplete;

  expect(inputFired, 'setFieldValue must no-op while effectively disabled').to.be.false;
  expect(el.value).to.deep.equal({});
});

it("associates a touched select's error through the select's own form-control chrome", async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: { mode: { type: 'string', enum: ['fast', 'safe'], title: 'Mode' } },
  };
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${schema} .value=${{ mode: 'unknown' }}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  const select = field(el, 'mode').querySelector('lr-select') as HTMLElement;
  expect((select as HTMLElement & { label: string }).label).to.equal('Mode');

  field(el, 'mode').dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect((select as HTMLElement & { errorText: string }).errorText).to.equal('Must be one of: fast or safe.');
  expect(select.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-describedby')).to.equal('select-error');
});

it('emits lr-input on a select field change, driven by the selected option value', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const select = field(el, 'units').querySelector('lr-select') as HTMLElement & { value: string };

  setTimeout(() => {
    select.value = 'fahrenheit';
    select.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  });
  const ev = await oneEvent(el, 'lr-input');
  expect(ev.detail.value.units).to.equal('fahrenheit');
  expect(el.value).to.deep.equal({ units: 'fahrenheit' });
});

it('contains nested control aliases and emits the aggregate value-event quartet', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: {
      mode: { type: 'string', enum: ['fast', 'safe'] },
      confirm: { type: 'boolean' },
    },
  };
  const el = (await fixture(html`<lr-tool-param-form .schema=${schema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const leaked = { input: 0, change: 0, lrChange: 0, lrShow: 0, lrHide: 0, lrOptionChange: 0 };
  let formInputs = 0;
  const aggregateEvents: string[] = [];
  const aggregateDetails: unknown[] = [];
  for (const type of ['input', 'lr-input', 'change', 'lr-change']) {
    el.addEventListener(type, event => {
      if (event.composedPath()[0] === el) {
        aggregateEvents.push(type);
        if (type.startsWith('lr-')) aggregateDetails.push((event as CustomEvent).detail);
        else expect((event as CustomEvent).detail).to.equal(undefined);
      }
    });
  }
  el.addEventListener('input', event => { if (event.composedPath()[0] !== el) leaked.input++; });
  el.addEventListener('change', event => { if (event.composedPath()[0] !== el) leaked.change++; });
  el.addEventListener('lr-change', event => { if (event.composedPath()[0] !== el) leaked.lrChange++; });
  el.addEventListener('lr-show', () => leaked.lrShow++);
  el.addEventListener('lr-hide', () => leaked.lrHide++);
  el.addEventListener('lr-option-change', () => leaked.lrOptionChange++);
  let leakedRequests = 0;
  el.addEventListener('lr-change-request', () => leakedRequests++);
  el.addEventListener('lr-input', event => {
    expect(event.composedPath()[0] === el, 'aggregate input originates on the form').to.equal(true);
    formInputs++;
  });

  const select = field(el, 'mode').querySelector('lr-select') as HTMLElement & { value: string };
  select.value = 'safe';
  select.dispatchEvent(new CustomEvent('input', { detail: { value: 'safe' }, bubbles: true, composed: true }));
  select.dispatchEvent(new CustomEvent('change', { detail: { value: 'safe' }, bubbles: true, composed: true }));
  select.dispatchEvent(new CustomEvent('lr-change', { detail: { value: 'safe' }, bubbles: true, composed: true }));
  select.dispatchEvent(new CustomEvent('lr-show', { bubbles: true, composed: true }));
  select.dispatchEvent(new CustomEvent('lr-hide', { bubbles: true, composed: true }));
  select.querySelector('lr-option')!.dispatchEvent(
    new CustomEvent('lr-option-change', { bubbles: true, composed: true }),
  );

  const booleanSelect = field(el, 'confirm').querySelector<LyraSelect>('lr-select');
  if (!booleanSelect) throw new Error('Expected the boolean select to render.');
  await booleanSelect.show();
  await booleanSelect.hide();
  booleanSelect.querySelector('lr-option')!.dispatchEvent(
    new CustomEvent('lr-option-change', { bubbles: true, composed: true }),
  );
  for (const target of [select, booleanSelect]) {
    target.dispatchEvent(new CustomEvent('lr-change-request', { bubbles: true, composed: true, cancelable: true }));
  }
  booleanSelect.value = 'true';
  booleanSelect.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(leakedRequests, 'select change requests stay inside the form').to.equal(0);

  expect(leaked).to.deep.equal({
    input: 0,
    change: 0,
    lrChange: 0,
    lrShow: 0,
    lrHide: 0,
    lrOptionChange: 0,
  });
  expect(formInputs).to.equal(2);
  expect(aggregateEvents).to.deep.equal(['input', 'lr-input', 'change', 'lr-change', 'input', 'lr-input', 'change', 'lr-change']);
  expect(aggregateDetails).to.deep.equal([
    { value: { mode: 'safe' } }, { value: { mode: 'safe' } },
    { value: { mode: 'safe', confirm: true } }, { value: { mode: 'safe', confirm: true } },
  ]);
  expect(el.value).to.deep.equal({ mode: 'safe', confirm: true });
});

it('contains the enum and boolean selects\' whole show/hide lifecycle, not just its cancelable proposals', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: {
      mode: { type: 'string', enum: ['fast', 'safe'] },
      confirm: { type: 'boolean' },
    },
  };
  const el = await fixture<LyraToolParamForm>(
    html`<lr-tool-param-form .schema=${schema}></lr-tool-param-form>`
  );
  const lifecycle = ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide'];
  const leaked: string[] = [];
  const onHost = (event: Event): void => {
    leaked.push(`host:${event.type}`);
  };
  const onDocument = (event: Event): void => {
    leaked.push(`document:${event.type}`);
  };
  const seen: string[] = [];
  const onSelect = (event: Event): void => {
    seen.push(event.type);
  };
  const selects = ['mode', 'confirm'].map((key) => field(el, key).querySelector<LyraSelect>('lr-select')!);
  for (const name of lifecycle) {
    el.addEventListener(name, onHost);
    document.addEventListener(name, onDocument);
    for (const select of selects) select.addEventListener(name, onSelect);
  }
  try {
    for (const select of selects) {
      await select.show();
      await select.hide();
    }
  } finally {
    for (const name of lifecycle) {
      el.removeEventListener(name, onHost);
      document.removeEventListener(name, onDocument);
      for (const select of selects) select.removeEventListener(name, onSelect);
    }
  }

  expect(seen).to.deep.equal([...lifecycle, ...lifecycle]);
  expect(leaked).to.deep.equal([]);
});

it('rejects non-finite numbers and schema defaults that do not match their declared type', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: {
      amount: { type: 'number' },
      count: { type: 'integer', default: 1.5 },
    },
  };
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${schema} .value=${{ amount: Infinity }}></lr-tool-param-form>`,
  )) as LyraToolParamForm;

  expect(el.errors['amount']).to.equal('Must be a finite number.');
  expect(el.errors['count']).to.equal('Must be a whole number.');

  el.value = { amount: Number.NaN, count: 2 };
  expect(el.errors['amount']).to.equal('Must be a finite number.');
  expect(el.checkValidity()).to.be.false;
});

it('supports primitive const so a must-confirm boolean is distinct from required presence', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: { confirm: { type: 'boolean', const: true, title: 'Confirm' } },
    required: ['confirm'],
  };
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${schema} .value=${{ confirm: false }}></lr-tool-param-form>`,
  )) as LyraToolParamForm;

  expect(el.errors['confirm']).to.equal('Must equal true.');
  expect(el.validity.customError).to.be.true;
  expect(el.checkValidity()).to.be.false;
  await el.updateComplete;
  const booleanSelect = field(el, 'confirm').querySelector('lr-select') as HTMLElement & { required: boolean };
  expect(booleanSelect.required).to.be.true;
  expect(booleanSelect.getAttribute('aria-required')).to.equal('true');

  el.value = { confirm: true };
  expect(el.errors).to.deep.equal({});
  expect(el.checkValidity()).to.be.true;
});

it('renders a non-enum string const field pre-filled and readonly, with the submitted value unchanged', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: { model: { type: 'string', const: 'gpt-4o', title: 'Model' } },
  };
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${schema}></lr-tool-param-form>`,
  )) as LyraToolParamForm;

  const modelInput = field(el, 'model').querySelector('input') as HTMLInputElement;
  expect(modelInput.value).to.equal('gpt-4o');
  expect(modelInput.readOnly, 'a const-only field must render readonly, not editable').to.be.true;
  expect(modelInput.disabled, 'readonly is not the same contract as disabled -- still focusable/reachable').to.be.false;
  expect(el.effectiveValue['model']).to.equal('gpt-4o');
  expect(el.errors['model']).to.be.undefined;

  modelInput.focus();
  expect(el.shadowRoot!.activeElement === modelInput, 'a readonly control must still be reachable').to.be.true;
});

it('renders a number const field pre-filled and readonly', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: { maxTokens: { type: 'integer', const: 512, title: 'Max tokens' } },
  };
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${schema}></lr-tool-param-form>`,
  )) as LyraToolParamForm;

  const maxTokensInput = field(el, 'maxTokens').querySelector('lr-number-input') as LyraNumberInput;
  expect(maxTokensInput.value).to.equal('512');
  expect(maxTokensInput.readonly, 'a const-only field must render readonly, not editable').to.be.true;
  expect(el.effectiveValue['maxTokens']).to.equal(512);
});

it('handles circular and BigInt values without throwing, omits unsafe FormData, and recovers', async () => {
  const form = (await fixture(html`
    <form><lr-tool-param-form name="args"></lr-tool-param-form></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
  const circular: Record<string, unknown> = {};
  circular['self'] = circular;

  expect(() => {
    el.value = circular;
  }).not.to.throw();
  expect(el.formError).to.equal('Value must be JSON-serializable.');
  expect(el.validity.customError).to.be.true;
  expect(el.checkValidity()).to.be.false;
  expect(new FormData(form).has('args')).to.be.false;

  expect(() => {
    el.value = { amount: 1n };
  }).not.to.throw();
  expect(el.checkValidity()).to.be.false;
  expect(new FormData(form).has('args')).to.be.false;

  expect(el.reportValidity()).to.be.false;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('.form-error')?.textContent).to.equal('Value must be JSON-serializable.');

  el.value = { amount: 1 };
  expect(el.formError).to.equal('');
  expect(el.checkValidity()).to.be.true;
  expect(JSON.parse(new FormData(form).get('args') as string)).to.deep.equal({ amount: 1 });
});

it('publishes serialization-only validity under base without fabricating a field-key error', async () => {
  const el = (await fixture(html`<lr-tool-param-form></lr-tool-param-form>`)) as LyraToolParamForm;
  await el.updateComplete;
  const circular: Record<string, unknown> = {};
  circular['self'] = circular;

  let changed = oneEvent(el, 'lr-validity-change');
  el.value = circular;
  let event = await changed;
  expect(event.detail.valid).to.be.false;
  expect(event.detail.errors).to.deep.equal({ base: 'Value must be JSON-serializable.' });
  expect(el.formError).to.equal('Value must be JSON-serializable.');

  changed = oneEvent(el, 'lr-validity-change');
  el.value = {};
  event = await changed;
  expect(event.detail.valid).to.be.true;
  expect(event.detail.errors).to.deep.equal({});
});

it('fails closed for malformed root schemas without retaining form data', async () => {
  const form = (await fixture(html`
    <form><lr-tool-param-form name="args"></lr-tool-param-form></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;

  el.schema = { type: 'array', properties: {} } as unknown as FlatToolParamSchema;
  expect(el.formError).to.equal('Schema must describe an object.');
  expect(el.validity.customError).to.be.true;
  expect(new FormData(form).has('args')).to.be.false;

  el.schema = { type: 'object' } as unknown as FlatToolParamSchema;
  expect(el.formError).to.equal('Schema properties must be a flat object.');
  expect(new FormData(form).has('args')).to.be.false;

  el.schema = { type: 'object', properties: null } as unknown as FlatToolParamSchema;
  expect(el.formError).to.equal('Schema properties must be a flat object.');
  expect(new FormData(form).has('args')).to.be.false;
});

it('treats a null property definition as a schema error without throwing or misreporting the value', async () => {
  const form = (await fixture(html`
    <form><lr-tool-param-form name="args"></lr-tool-param-form></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
  const malformed = {
    type: 'object',
    properties: { broken: null },
  } as unknown as FlatToolParamSchema;

  expect(() => {
    el.schema = malformed;
  }).not.to.throw();
  expect(el.formError).to.equal('Schema properties must be a flat object.');
  expect(el.formError).to.not.equal('Value must be JSON-serializable.');
  expect(el.checkValidity()).to.be.false;
  expect(new FormData(form).has('args')).to.be.false;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="field"]')).to.have.length(0);
  expect(el.shadowRoot!.querySelector('[part="base"]')).to.exist;
});

it('bounds field and enum projections and fails oversized schemas closed with a localized message', async () => {
  const properties = Object.fromEntries(
    Array.from({ length: 101 }, (_, index) => [
      `field-${index}`,
      {
        type: 'string',
        enum: index === 0 ? Array.from({ length: 501 }, (__, option) => `option-${option}`) : undefined,
      },
    ]),
  );
  const schema = { type: 'object', properties } as FlatToolParamSchema;
  const form = (await fixture(html`
    <form>
      <lr-tool-param-form
        name="args"
        .schema=${schema}
        .strings=${{
          toolParamSchemaLimit: 'At most {fields} fields and {options} choices are supported.',
        }}
      ></lr-tool-param-form>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;

  expect(el.formError).to.equal('At most 100 fields and 500 choices are supported.');
  expect(el.checkValidity()).to.be.false;
  expect(new FormData(form).has('args')).to.be.false;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="field"]')).to.have.length(100);
  expect(field(el, 'field-0').querySelectorAll('lr-option')).to.have.length(500);
  expect(field(el, 'field-100') === null).to.be.true;
});

it('contains enumerable getter failures without throwing from value assignment or rendering', async () => {
  const el = (await fixture(html`<lr-tool-param-form></lr-tool-param-form>`)) as LyraToolParamForm;
  const hostile = Object.defineProperty({}, 'boom', {
    enumerable: true,
    get(): never {
      throw new Error('boom');
    },
  });

  expect(() => {
    el.value = hostile;
  }).not.to.throw();
  expect(el.formError).to.equal('Value must be JSON-serializable.');
  expect(el.checkValidity()).to.be.false;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="base"]')).to.exist;
});

it('renders a visible fallback note for an unsupported nested object property instead of dropping it', async () => {
  const weirdSchema = {
    type: 'object',
    properties: { nested: { type: 'object' } },
  } as unknown as FlatToolParamSchema;
  const el = (await fixture(html`<lr-tool-param-form .schema=${weirdSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  expect(field(el, 'nested').querySelector('.unsupported')).to.exist;
  expect(el.errors['nested']).to.equal('Unsupported field type "object".');
  expect(el.validity.customError).to.be.true;
  expect(el.checkValidity()).to.be.false;
});

it('gives the unsupported-type fallback an id matching its <label for>, instead of a dangling reference', async () => {
  const weirdSchema = {
    type: 'object',
    properties: { nested: { type: 'object' } },
  } as unknown as FlatToolParamSchema;
  const el = (await fixture(html`<lr-tool-param-form .schema=${weirdSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const label = field(el, 'nested').querySelector('label') as HTMLLabelElement;
  const unsupported = field(el, 'nested').querySelector('.unsupported') as HTMLElement;
  expect(unsupported.id).to.not.equal('');
  expect(label.getAttribute('for')).to.equal(unsupported.id);
});

it('flags a fractional value on an integer field as invalid, independent of required', async () => {
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${basicSchema} .value=${{ city: 'Paris' }}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  const daysInput = field(el, 'days').querySelector('lr-number-input') as LyraNumberInput;

  setTimeout(() => {
    daysInput.value = '3.5';
    daysInput.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const ev = await oneEvent(el, 'lr-input');
  expect(ev.detail.value.days).to.equal(3.5);
  expect(el.errors['days']).to.equal('Must be a whole number.');
  expect(el.checkValidity()).to.be.false;
  expect(el.reportValidity()).to.be.false;
});

it("associates a touched boolean select's error through its composed form-control chrome", async () => {
  const requiredBoolSchema: FlatToolParamSchema = {
    type: 'object',
    properties: { confirm: { type: 'boolean', title: 'Confirm' } },
    required: ['confirm'],
  };
  const el = (await fixture(
    html`<lr-tool-param-form .schema=${requiredBoolSchema}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  const select = field(el, 'confirm').querySelector('lr-select') as HTMLElement & { errorText: string };
  expect(select.errorText).to.equal('');

  field(el, 'confirm').dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(select.errorText).to.equal('This field is required.');
  expect(select.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-describedby')).to.include('select-error');
});

it('participates in a form: submits the resolved value as JSON under name', async () => {
  const form = (await fixture(html`
    <form><lr-tool-param-form name="args" .schema=${basicSchema} .value=${{ city: 'Paris' }}></lr-tool-param-form></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
  await el.updateComplete;
  const raw = new FormData(form).get('args') as string;
  expect(JSON.parse(raw)).to.deep.equal({ city: 'Paris', units: 'celsius', days: 3 });
});

it('synchronizes schema, value, FormData, and validity before the next render', async () => {
  const form = (await fixture(html`
    <form><lr-tool-param-form name="args"></lr-tool-param-form></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;

  el.schema = basicSchema;
  expect(el.errors).to.have.property('city');
  expect(el.checkValidity()).to.be.false;
  expect(el.reportValidity()).to.be.false;
  expect(JSON.parse(new FormData(form).get('args') as string)).to.deep.equal({
    units: 'celsius',
    days: 3,
  });

  el.value = { city: 'Paris' };
  expect(el.errors).to.deep.equal({});
  expect(el.checkValidity()).to.be.true;
  expect(form.checkValidity()).to.be.true;
  expect(JSON.parse(new FormData(form).get('args') as string)).to.deep.equal({
    city: 'Paris',
    units: 'celsius',
    days: 3,
  });
});

it('applies programmatic disabled state to native form APIs in the same tick', async () => {
  const form = (await fixture(html`
    <form><lr-tool-param-form name="args" .schema=${basicSchema}></lr-tool-param-form></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
  expect(form.checkValidity()).to.be.false;
  expect(new FormData(form).has('args')).to.be.true;

  el.disabled = true;
  expect(el.hasAttribute('disabled')).to.be.true;
  expect(new FormData(form).has('args')).to.be.false;
  expect(form.checkValidity()).to.be.true;

  el.disabled = false;
  expect(el.hasAttribute('disabled')).to.be.false;
  expect(new FormData(form).has('args')).to.be.true;
  expect(form.checkValidity()).to.be.false;
});

it('submits under a programmatically assigned name in the same tick', async () => {
  const form = (await fixture(html`
    <form>
      <lr-tool-param-form
        .schema=${basicSchema}
        .value=${{ city: 'Paris' }}
      ></lr-tool-param-form>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;

  el.name = 'first';
  expect(el.getAttribute('name')).to.equal('first');
  expect(JSON.parse(new FormData(form).get('first') as string)).to.deep.equal({
    city: 'Paris',
    units: 'celsius',
    days: 3,
  });

  el.name = 'second';
  const renamed = new FormData(form);
  expect(renamed.has('first')).to.be.false;
  expect(JSON.parse(renamed.get('second') as string)).to.deep.equal({
    city: 'Paris',
    units: 'celsius',
    days: 3,
  });

  el.name = '';
  expect(el.hasAttribute('name')).to.be.false;
  expect(el.name).to.equal('');
  expect(new FormData(form).has('second')).to.be.false;

  el.setAttribute('name', 'from-attribute');
  expect(el.name).to.equal('from-attribute');
  expect(JSON.parse(new FormData(form).get('from-attribute') as string)).to.deep.equal({
    city: 'Paris',
    units: 'celsius',
    days: 3,
  });
  el.removeAttribute('name');
  expect(el.name).to.equal('');
  expect(new FormData(form).has('from-attribute')).to.be.false;
});

it('blocks form submission while a required field is empty', async () => {
  const form = (await fixture(html`
    <form><lr-tool-param-form name="args" .schema=${basicSchema}></lr-tool-param-form></form>
  `)) as HTMLFormElement;
  expect(form.reportValidity()).to.be.false;

  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
  el.value = { city: 'Paris' };
  await el.updateComplete;
  expect(form.reportValidity()).to.be.true;
});

it('formResetCallback restores a cloned initial value and native form state on form.reset()', async () => {
  const initialValue = { city: 'Paris' };
  const form = (await fixture(html`
    <form><lr-tool-param-form name="args" .schema=${basicSchema} .value=${initialValue}></lr-tool-param-form></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
  await el.updateComplete;

  initialValue.city = 'Mutated after mount';
  el.value = { city: 'Berlin' };
  el.reportValidity();
  form.reset();
  expect(el.value).to.deep.equal({ city: 'Paris' });
  expect(el.value).to.not.equal(initialValue);
  expect(JSON.parse(new FormData(form).get('args') as string)).to.deep.equal({
    city: 'Paris',
    units: 'celsius',
    days: 3,
  });
  expect(form.checkValidity()).to.be.true;
});

it('temporarily disables every field through a fieldset without overwriting author state', async () => {
  const form = (await fixture(html`
    <form>
      <fieldset>
        <lr-tool-param-form
          name="args"
          .schema=${basicSchema}
          .value=${{ city: 'Paris' }}
        ></lr-tool-param-form>
        <lr-tool-param-form
          name="always-disabled"
          disabled
          .schema=${basicSchema}
          .value=${{ city: 'London' }}
        ></lr-tool-param-form>
      </fieldset>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
  const explicitlyDisabled = form.querySelector('[name="always-disabled"]') as LyraToolParamForm;
  const fieldset = form.querySelector('fieldset') as HTMLFieldSetElement;
  await Promise.all([el.updateComplete, explicitlyDisabled.updateComplete]);
  expect(el.disabled).to.be.false;
  expect(el.effectiveDisabled).to.be.false;
  expect(new FormData(form).has('args')).to.be.true;

  fieldset.disabled = true;
  await Promise.all([el.updateComplete, explicitlyDisabled.updateComplete]);
  expect(el.disabled, 'fieldset state must not mutate the public property').to.be.false;
  expect(el.hasAttribute('disabled')).to.be.false;
  expect(el.effectiveDisabled).to.be.true;
  expect((field(el, 'city').querySelector('input') as HTMLInputElement).disabled).to.be.true;
  expect((field(el, 'units').querySelector('lr-select') as HTMLElement & { disabled: boolean }).disabled).to.be.true;
  expect((field(el, 'days').querySelector('lr-number-input') as HTMLElement & { disabled: boolean }).disabled).to.be.true;
  expect(
    (field(el, 'notify').querySelector('lr-select') as HTMLElement & { disabled: boolean }).disabled,
  ).to.be.true;
  expect(new FormData(form).get('args')).to.equal(null);

  fieldset.disabled = false;
  await Promise.all([el.updateComplete, explicitlyDisabled.updateComplete]);
  expect(el.disabled).to.be.false;
  expect(el.effectiveDisabled).to.be.false;
  expect((field(el, 'city').querySelector('input') as HTMLInputElement).disabled).to.be.false;
  expect((field(el, 'units').querySelector('lr-select') as HTMLElement & { disabled: boolean }).disabled).to.be.false;
  expect((field(el, 'days').querySelector('lr-number-input') as HTMLElement & { disabled: boolean }).disabled).to.be.false;
  expect(
    (field(el, 'notify').querySelector('lr-select') as HTMLElement & { disabled: boolean }).disabled,
  ).to.be.false;
  expect(new FormData(form).has('args')).to.be.true;

  expect(explicitlyDisabled.disabled, 'an explicit disabled state survives the fieldset cycle').to.be.true;
  expect(explicitlyDisabled.effectiveDisabled).to.be.true;
  expect(new FormData(form).get('always-disabled')).to.equal(null);
});

it('click() focuses the first enabled control, skips one force-disabled from outside, and no-ops while the whole form is disabled', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const cityInput = field(el, 'city').querySelector('input') as HTMLInputElement;
  const unitsSelect = field(el, 'units').querySelector('lr-select') as HTMLElement;

  cityInput.disabled = true;
  el.click();
  expect(el.shadowRoot!.activeElement === unitsSelect).to.be.true;

  unitsSelect.blur();
  cityInput.disabled = false;
  el.click();
  expect(el.shadowRoot!.activeElement === cityInput).to.be.true;

  // Not asserting that disabling force-blurs the focused control here: Firefox and WebKit don't
  // reliably blur a focus target on disablement the way Chromium does, so pin only what's stable
  // cross-engine -- click() must not move focus while the whole form is effectively disabled.
  el.disabled = true;
  await el.updateComplete;
  const activeElementWhileDisabled = el.shadowRoot!.activeElement;
  el.click();
  expect(
    el.shadowRoot!.activeElement === activeElementWhileDisabled,
    'click() must no-op while effectively disabled',
  ).to.be.true;
});

it('focus() and blur() forward to the first enabled control like click(), and focus() no-ops while effectively disabled', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const cityInput = field(el, 'city').querySelector('input') as HTMLInputElement;
  const unitsSelect = field(el, 'units').querySelector('lr-select') as HTMLElement;

  cityInput.disabled = true;
  el.focus();
  expect(el.shadowRoot!.activeElement === unitsSelect, 'focus() must skip a force-disabled control').to.be.true;

  el.blur();
  expect(el.shadowRoot!.activeElement === null, 'blur() must clear the shadow root active element').to.be.true;

  cityInput.disabled = false;
  el.focus();
  expect(el.shadowRoot!.activeElement === cityInput).to.be.true;

  el.disabled = true;
  await el.updateComplete;
  el.blur();
  const activeElementWhileDisabled = el.shadowRoot!.activeElement;
  el.focus();
  expect(
    el.shadowRoot!.activeElement === activeElementWhileDisabled,
    'focus() must no-op while effectively disabled',
  ).to.be.true;
});

it('is accessible in the empty-schema default state', async () => {
  const el = (await fixture(html`<lr-tool-param-form></lr-tool-param-form>`)) as LyraToolParamForm;
  await expect(el).to.be.accessible();
});

it('shows a generic empty message for a schema with no properties, not table-scoped column copy', async () => {
  const el = (await fixture(html`<lr-tool-param-form></lr-tool-param-form>`)) as LyraToolParamForm;
  const empty = el.shadowRoot!.querySelector('[part="empty"]') as HTMLElement;
  expect(empty.textContent).to.equal('No data');
});

it('renders a .strings override for the empty-schema message', async () => {
  const el = (await fixture(
    html`<lr-tool-param-form .strings=${{ noData: 'Rien à configurer' }}></lr-tool-param-form>`,
  )) as LyraToolParamForm;
  const empty = el.shadowRoot!.querySelector('[part="empty"]') as HTMLElement;
  expect(empty.textContent).to.equal('Rien à configurer');
});

it('is accessible in a populated state with a required, unfilled field revealed', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  el.reportValidity();
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('renders numeric controls as lr-number-input with a working increment/decrement stepper', async () => {
  // The raw <input type="number"> this used to compose suppressed the native spin buttons with no
  // replacement (the defect this component now fixes by composing <lr-number-input>, which
  // provides its own stepper pair in their place).
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const numberInput = field(el, 'days').querySelector('lr-number-input') as LyraNumberInput;
  expect(numberInput.type).to.equal('number');
  const increment = numberInput.shadowRoot!.querySelector<HTMLButtonElement>(
    '[part~="stepper-increment"]',
  )!;
  const decrement = numberInput.shadowRoot!.querySelector<HTMLButtonElement>(
    '[part~="stepper-decrement"]',
  )!;
  expect(increment).to.exist;
  expect(decrement).to.exist;

  const incrementPromise = oneEvent(el, 'lr-input');
  increment.click();
  expect((await incrementPromise).detail.value.days).to.equal(4);
  expect(numberInput.value).to.equal('4');

  const decrementPromise = oneEvent(el, 'lr-input');
  decrement.click();
  expect((await decrementPromise).detail.value.days).to.equal(3);
});

it('associates enum and boolean descriptions/errors without imposing must-check semantics', async () => {
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: {
      mode: { type: 'string', enum: ['fast', 'safe'], description: 'Execution mode' },
      confirm: { type: 'boolean', description: 'Required confirmation' },
    },
    required: ['mode', 'confirm'],
  };
  const el = (await fixture(html`<lr-tool-param-form .schema=${schema}></lr-tool-param-form>`)) as LyraToolParamForm;
  el.reportValidity();
  await el.updateComplete;
  const select = field(el, 'mode').querySelector('lr-select')!;
  const booleanSelect = field(el, 'confirm').querySelector('lr-select')!;
  expect(select.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-describedby')).to.equal('select-error select-hint');
  expect(booleanSelect.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-describedby')).to.equal('select-error select-hint');
  expect((booleanSelect as HTMLElement & { required: boolean }).required).to.be.true;
  expect(booleanSelect.getAttribute('aria-required')).to.equal('true');
});

it('wraps long titles and descriptions without widening a 320px allocation', async () => {
  const longWord = 'customer_support_escalation_identifier_'.repeat(8);
  const schema: FlatToolParamSchema = {
    type: 'object',
    properties: {
      plain: { type: 'string', title: longWord, description: longWord },
      mode: { type: 'string', enum: ['fast', 'safe'], title: longWord, description: longWord },
      confirm: { type: 'boolean', title: longWord, description: longWord },
    },
  };
  const container = await fixture<HTMLDivElement>(html`
    <div style="inline-size: 320px">
      <lr-tool-param-form .schema=${schema}></lr-tool-param-form>
    </div>
  `);
  const el = container.querySelector('lr-tool-param-form') as LyraToolParamForm;
  await el.updateComplete;

  expect(container.scrollWidth).to.be.at.most(container.clientWidth);
});

it('forwards schema-defined native editing hints to generated text inputs', async () => {
  const schema = {
    type: 'object',
    properties: {
      email: {
        type: 'string',
        autocomplete: 'email',
        spellcheck: false,
        autocapitalize: 'off',
        autoCorrect: 'off',
        inputMode: 'email',
        enterKeyHint: 'send',
      },
    },
  } as FlatToolParamSchema;
  const el = (await fixture(html`<lr-tool-param-form .schema=${schema}></lr-tool-param-form>`)) as LyraToolParamForm;
  const input = field(el, 'email').querySelector('input')!;
  // Gecko normalizes the `autocomplete` IDL getter to `''` on a detached-form text input even
  // while the standards-facing content attribute is present. This contract is attribute
  // forwarding, so assert the wire values the browser actually consumes across engines.
  expect(input.getAttribute('autocomplete')).to.equal('email');
  expect(input.spellcheck).to.be.false;
  expect(input.getAttribute('inputmode')).to.equal('email');
  expect(input.getAttribute('enterkeyhint')).to.equal('send');
});

it('suppresses raw composed select changes while emitting aggregate input and commit events', async () => {
  const el = (await fixture(html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`)) as LyraToolParamForm;
  let rawChanges = 0;
  let aggregateChanges = 0;
  let aggregate = 0;
  for (const type of ['change', 'lr-change']) {
    el.addEventListener(type, event => {
      if (event.composedPath()[0] === el) aggregateChanges++;
      else rawChanges++;
    });
  }
  el.addEventListener('lr-input', () => aggregate++);
  field(el, 'units').querySelector('lr-select')!.dispatchEvent(
    new Event('change', { bubbles: true, composed: true }),
  );
  const booleanSelect = field(el, 'notify').querySelector('lr-select') as HTMLElement & { value: string };
  booleanSelect.value = 'true';
  booleanSelect.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
  expect(rawChanges).to.equal(0);
  expect(aggregateChanges).to.equal(4);
  expect(aggregate).to.equal(2);
});

it('uses the schema bounds and effective decimal separator in numeric editors', async () => {
  await import('../../../translations/de.js');
  const schema = { type: 'object', properties: { amount: { type: 'number', minimum: 1.5, maximum: 3 } } };
  const host = await fixture<LyraToolParamForm>(html`<lr-tool-param-form locale="de"
    .schema=${schema} .value=${{ amount: 2.5 }}></lr-tool-param-form>`);
  const control = field(host, 'amount').querySelector('lr-number-input')!;
  await control.updateComplete;
  expect(control.input!.value).to.equal('2,5');
  control.value = '3.5';
  await control.updateComplete;
  expect(control.validity.rangeOverflow).to.equal(true);
});
