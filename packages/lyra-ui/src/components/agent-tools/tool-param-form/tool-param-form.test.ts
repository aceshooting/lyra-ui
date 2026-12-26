import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-tool-param-form.js';
import type { LyraToolParamForm, FlatToolParamSchema } from '../../lr-tool-param-form.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import type { LyraSelect } from '../../forms/select/select.class.js';
import type { LyraNumberInput } from '../../forms/input/number-input.class.js';
import { basicSchema, field } from '../../../../test/tool-param-form-fixtures.js';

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

it('takes its reset value from the first render and its requiredness from the schema', async () => {
  const el = await fixture<LyraToolParamForm>(html`<lr-tool-param-form
    .schema=${{ type: 'object', properties: { city: { type: 'string' } } }}
    .value=${{ city: 'first' }}
  ></lr-tool-param-form>`);
  el.value = { city: 'edited' };
  el.formResetCallback();
  expect(el.value).to.deep.equal({ city: 'first' });

  el.value = {};
  el.setAttribute('required', '');
  await el.updateComplete;
  expect(el.checkValidity()).to.equal(true);
  el.schema = { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] };
  expect(el.checkValidity()).to.equal(false);
});
