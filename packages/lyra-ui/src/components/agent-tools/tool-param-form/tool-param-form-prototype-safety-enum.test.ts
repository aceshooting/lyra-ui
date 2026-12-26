import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-tool-param-form.js';
import type { LyraToolParamForm, FlatToolParamSchema, ToolParamFormProperty, ToolParamFormValue } from '../../lr-tool-param-form.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraSelect } from '../../forms/select/select.class.js';
import type { LyraNumberInput } from '../../forms/input/number-input.class.js';
import { field, assertiveSinkTexts } from '../../../../test/tool-param-form-fixtures.js';

describe('lr-tool-param-form prototype safety, enum selection, reset, limits, and deferred focus guards', () => {
  it('never renders or announces Object.prototype members after serialization failure', async () => {
    const protoSchema: FlatToolParamSchema = {
      type: 'object',
      properties: {
        toString: { type: 'string' as const },
        constructor: { type: 'string' as const },
        form: { type: 'string' },
      },
      required: ['form'],
    };
    const el = await fixture<LyraToolParamForm>(html`
      <lr-tool-param-form .schema=${protoSchema}></lr-tool-param-form>
    `);
    const beforeCatch = assertiveSinkTexts().length;
    el.value = { bad: () => 'nope' } as unknown as ToolParamFormValue;
    expect(el.reportValidity()).to.equal(false);
    for (const key of ['toString', 'constructor', 'form']) {
      field(el, key).dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
    }
    await el.updateComplete;

    expect(el.formError).to.equal('Value must be JSON-serializable.');
    for (const key of ['toString', 'constructor']) {
      const input = field(el, key).querySelector<HTMLInputElement>('input')!;
      expect(input.value).to.equal('');
      expect(input.getAttribute('aria-invalid')).to.equal('false');
    }
    const renderedErrors = Array.from(el.shadowRoot!.querySelectorAll('[part="error"]'), (node) => node.textContent ?? '');
    const catchAnnouncements = assertiveSinkTexts().slice(beforeCatch);
    for (const text of [...renderedErrors, ...catchAnnouncements]) {
      expect(text).to.not.include('native code');
      expect(text).to.not.include('function ');
    }
    expect(catchAnnouncements).to.include('Value must be JSON-serializable.');
  });

  it('announces field and root errors independently for a schema property named "form"', async () => {
    const collisionSchema: FlatToolParamSchema = {
      type: 'object',
      properties: {
        form: {
          type: 'string',
          enum: Array.from({ length: 501 }, (_, index) => `opt-${index}`),
        },
      },
      required: ['form'],
    };
    const el = await fixture<LyraToolParamForm>(html`
      <lr-tool-param-form .schema=${collisionSchema}></lr-tool-param-form>
    `);
    const step1 = assertiveSinkTexts().length;
    expect(el.reportValidity()).to.equal(false);
    await el.updateComplete;
    expect(assertiveSinkTexts().slice(step1)).to.deep.equal([
      'This field is required. Tool parameter schemas support at most 100 fields and 500 choices per field.',
    ]);

    el.value = { form: 'opt-0' };
    await el.updateComplete;
    const step2 = assertiveSinkTexts().length;
    el.value = {};
    await el.updateComplete;
    expect(assertiveSinkTexts().slice(step2)).to.deep.equal(['This field is required.']);
  });

  it('leaves a required string enum with an empty-string option unselected until explicitly chosen', async () => {
    const schema: FlatToolParamSchema = {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          oneOf: [
            { const: '', title: 'None' },
            { const: 'fast', title: 'Fast' },
          ],
        },
      },
      required: ['mode'],
    };
    const el = await fixture<LyraToolParamForm>(html`
      <lr-tool-param-form .schema=${schema} .value=${{}}></lr-tool-param-form>
    `);
    const select = field(el, 'mode').querySelector<LyraSelect>('lr-select')!;
    await select.updateComplete;
    expect(select.selectedOptions.length).to.equal(0);
    expect(el.checkValidity()).to.equal(false);

    select.open = true;
    await select.updateComplete;
    await waitUntil(() => select.shadowRoot!.querySelectorAll('[part="option"]').length === 2);
    const noneRow = select.shadowRoot!.querySelector<HTMLElement>('[part="option"][data-value=""]')!;
    noneRow.click();
    await el.updateComplete;
    await select.updateComplete;

    expect(el.value).to.deep.equal({ mode: '' });
    expect(el.effectiveValue).to.deep.equal({ mode: '' });
    expect(el.checkValidity()).to.equal(true);
    expect(select.selectedOptions.length).to.equal(1);
    expect(select.selectedOptions[0]!.value).to.equal('');
  });

  it('resets nested select and number controls on form reset and schema replacement while restoring defaults', async () => {
    const initialSchema: FlatToolParamSchema = {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['a', 'b'] },
        units: { type: 'string', enum: ['c', 'f'], default: 'c' },
        count: { type: 'integer' },
        days: { type: 'integer', default: 3 },
      },
      required: ['mode', 'count'],
    };
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <form>
          <lr-tool-param-form locale="en" name="args" .schema=${initialSchema}></lr-tool-param-form>
        </form>
        <button type="button" class="outside">Outside</button>
      </div>
    `);
    const form = wrapper.querySelector('form')!;
    const el = form.querySelector<LyraToolParamForm>('lr-tool-param-form')!;
    await el.updateComplete;
    const outside = wrapper.querySelector<HTMLButtonElement>('.outside')!;
    const modeSelect = field(el, 'mode').querySelector<LyraSelect>('lr-select')!;
    const unitsSelect = field(el, 'units').querySelector<LyraSelect>('lr-select')!;
    const countInput = field(el, 'count').querySelector<LyraNumberInput>('lr-number-input')!;
    const daysInput = field(el, 'days').querySelector<LyraNumberInput>('lr-number-input')!;
    await Promise.all([
      modeSelect.updateComplete,
      unitsSelect.updateComplete,
      countInput.updateComplete,
      daysInput.updateComplete,
    ]);

    await focusByKeyboard(modeSelect);
    await focusByKeyboard(countInput);
    daysInput.input!.value = 'abc';
    daysInput.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: 'abc' }));
    await focusByKeyboard(daysInput);
    await focusByKeyboard(outside);
    await el.updateComplete;
    await Promise.all([modeSelect.updateComplete, countInput.updateComplete, daysInput.updateComplete]);

    expect(modeSelect.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-invalid')).to.equal('true');
    expect(countInput.hasAttribute('data-invalid')).to.equal(true);
    expect(countInput.input!.getAttribute('aria-invalid')).to.equal('true');
    expect(daysInput.input!.value).to.equal('abc');
    expect(daysInput.validity.badInput).to.equal(true);

    form.reset();
    await el.updateComplete;
    await Promise.all([
      modeSelect.updateComplete,
      unitsSelect.updateComplete,
      countInput.updateComplete,
      daysInput.updateComplete,
    ]);

    expect(modeSelect.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-invalid')).to.equal('false');
    expect(modeSelect.matches(':state(user-invalid)')).to.equal(false);
    expect(unitsSelect.value).to.equal('c');
    expect(countInput.hasAttribute('data-invalid')).to.equal(false);
    expect(countInput.input!.getAttribute('aria-invalid')).to.equal('false');
    expect(countInput.matches(':state(user-invalid)')).to.equal(false);
    expect(daysInput.value).to.equal('3');
    expect(daysInput.input!.value).to.equal('3');
    expect(daysInput.validity.badInput).to.equal(false);
    expect(daysInput.hasAttribute('data-invalid')).to.equal(false);
    expect(daysInput.matches(':state(user-invalid)')).to.equal(false);

    await focusByKeyboard(modeSelect);
    countInput.input!.value = 'xyz';
    countInput.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: 'xyz' }));
    await focusByKeyboard(countInput);
    await focusByKeyboard(outside);
    await el.updateComplete;
    await Promise.all([modeSelect.updateComplete, countInput.updateComplete]);
    expect(modeSelect.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-invalid')).to.equal('true');
    expect(countInput.input!.value).to.equal('xyz');
    expect(countInput.hasAttribute('data-invalid')).to.equal(true);

    el.schema = {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['a', 'b', 'c'], default: 'b' },
        units: { type: 'string', enum: ['c', 'f'], default: 'c' },
        count: { type: 'integer' },
        days: { type: 'integer', default: 7 },
      },
      required: ['mode', 'count'],
    };
    await el.updateComplete;
    const swappedMode = field(el, 'mode').querySelector<LyraSelect>('lr-select')!;
    const swappedUnits = field(el, 'units').querySelector<LyraSelect>('lr-select')!;
    const swappedCount = field(el, 'count').querySelector<LyraNumberInput>('lr-number-input')!;
    const swappedDays = field(el, 'days').querySelector<LyraNumberInput>('lr-number-input')!;
    await Promise.all([
      swappedMode.updateComplete,
      swappedUnits.updateComplete,
      swappedCount.updateComplete,
      swappedDays.updateComplete,
    ]);

    expect(swappedMode === modeSelect).to.equal(true);
    expect(swappedCount === countInput).to.equal(true);
    expect(swappedMode.value).to.equal('b');
    expect(swappedMode.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-invalid')).to.equal('false');
    expect(swappedMode.matches(':state(user-invalid)')).to.equal(false);
    expect(swappedUnits.value).to.equal('c');
    expect(swappedCount.value).to.equal('');
    expect(swappedCount.input!.value).to.equal('');
    expect(swappedCount.validity.badInput).to.equal(false);
    expect(swappedCount.hasAttribute('data-invalid')).to.equal(false);
    expect(swappedCount.input!.getAttribute('aria-invalid')).to.equal('false');
    expect(swappedCount.matches(':state(user-invalid)')).to.equal(false);
    expect(swappedDays.value).to.equal('7');
    expect(swappedDays.input!.value).to.equal('7');
  });

  it('caps oversized oneOf, items.enum, and items.anyOf choices at 500, reports schema limits, omits FormData, and rejects empty enum', async () => {
    const oversizedCases: readonly { readonly name: string; readonly property: ToolParamFormProperty }[] = [
      {
        name: 'oneOf',
        property: {
          type: 'string',
          oneOf: Array.from({ length: 501 }, (_, index) => ({ const: `opt-${index}`, title: `Option ${index}` })),
        },
      },
      {
        name: 'items.enum',
        property: {
          type: 'array',
          items: { type: 'string', enum: Array.from({ length: 501 }, (_, index) => `item-${index}`) },
        },
      },
      {
        name: 'items.anyOf',
        property: {
          type: 'array',
          items: {
            anyOf: Array.from({ length: 501 }, (_, index) => ({ const: `tag-${index}`, title: `Tag ${index}` })),
          },
        },
      },
    ];
    for (const entry of oversizedCases) {
      const form = await fixture<HTMLFormElement>(html`
        <form><lr-tool-param-form name="args"></lr-tool-param-form></form>
      `);
      const el = form.querySelector<LyraToolParamForm>('lr-tool-param-form')!;
      el.schema = { type: 'object', properties: { choice: entry.property } };
      await el.updateComplete;

      expect(field(el, 'choice').querySelectorAll('lr-option').length, entry.name).to.equal(500);
      expect(el.formError, entry.name).to.equal(
        'Tool parameter schemas support at most 100 fields and 500 choices per field.',
      );
      expect(el.checkValidity(), entry.name).to.equal(false);
      expect(new FormData(form).has('args'), entry.name).to.equal(false);
    }

    const emptyEnumEl = await fixture<LyraToolParamForm>(html`
      <lr-tool-param-form .schema=${{
        type: 'object',
        properties: { choice: { type: 'string', enum: [] } },
      }}></lr-tool-param-form>
    `);
    expect(emptyEnumEl.checkValidity()).to.equal(false);
    expect(emptyEnumEl.errors['choice']).to.equal('This field has an invalid constraint.');
  });

  it('skips deferred reportValidity focus on missing-property errors when disabled or removed before render completes', async () => {
    const missingSchema: FlatToolParamSchema = {
      type: 'object',
      properties: { city: { type: 'string' } },
      required: ['missing'],
    };
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button type="button" class="anchor">Keep focus</button>
        <lr-tool-param-form .schema=${missingSchema}></lr-tool-param-form>
      </div>
    `);
    const button = wrapper.querySelector<HTMLButtonElement>('.anchor')!;
    const disabledForm = wrapper.querySelector<LyraToolParamForm>('lr-tool-param-form')!;

    await focusByKeyboard(button);
    expect(disabledForm.reportValidity()).to.equal(false);
    disabledForm.disabled = true;
    await disabledForm.updateComplete;
    await Promise.resolve();
    expect(disabledForm.shadowRoot!.activeElement === null).to.equal(true);
    expect(document.activeElement === button).to.equal(true);

    const removedWrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button type="button" class="anchor">Keep focus</button>
        <lr-tool-param-form .schema=${missingSchema}></lr-tool-param-form>
      </div>
    `);
    const removedButton = removedWrapper.querySelector<HTMLButtonElement>('.anchor')!;
    const removedForm = removedWrapper.querySelector<LyraToolParamForm>('lr-tool-param-form')!;

    await focusByKeyboard(removedButton);
    expect(removedForm.reportValidity()).to.equal(false);
    removedForm.remove();
    removedWrapper.append(removedForm);
    await removedForm.updateComplete;
    await Promise.resolve();
    expect(removedForm.shadowRoot!.activeElement === null).to.equal(true);
    expect(document.activeElement === removedButton).to.equal(true);
  });
});

describe('lr-tool-param-form controlled writes made while an edit is being reported', () => {
  const controlledSchema: FlatToolParamSchema = {
    type: 'object',
    properties: {
      city: { type: 'string' },
      units: { type: 'string', enum: ['c', 'f'] },
      tags: { type: 'array', items: { type: 'string', enum: ['x', 'y'] } },
      notify: { type: 'boolean' },
    },
  };
  const settled: ToolParamFormValue = { city: 'Beirut', units: 'c', tags: ['x'], notify: true };
  const textOf = (el: LyraToolParamForm): HTMLInputElement =>
    field(el, 'city').querySelector<HTMLInputElement>('input.control')!;
  const selectOf = (el: LyraToolParamForm, key: string): LyraSelect =>
    field(el, key).querySelector<LyraSelect>('lr-select')!;
  const typeText = (el: LyraToolParamForm, text: string): void => {
    const input = textOf(el);
    input.value = text;
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: text }));
  };
  const pick = (el: LyraToolParamForm, key: string, value: string | string[], event: string): void => {
    const select = selectOf(el, key);
    (select as unknown as { value: string | string[] }).value = value;
    select.dispatchEvent(new CustomEvent(event, { bubbles: true, composed: true }));
  };
  const shown = (el: LyraToolParamForm): unknown[] =>
    [textOf(el).value, selectOf(el, 'units').value, selectOf(el, 'tags').value, selectOf(el, 'notify').value];
  const settle = async (el: LyraToolParamForm): Promise<void> => {
    await el.updateComplete;
    await Promise.all(['units', 'tags', 'notify'].map((key) => selectOf(el, key).updateComplete));
  };

  it('shows the value a host restores synchronously from lr-input', async () => {
    const el = await fixture<LyraToolParamForm>(html`
      <lr-tool-param-form .schema=${controlledSchema} .value=${settled}></lr-tool-param-form>
    `);
    await settle(el);
    expect(shown(el)).to.deep.equal(['Beirut', 'c', ['x'], 'true']);
    let edits = 0;
    el.addEventListener('lr-input', () => {
      edits += 1;
      el.value = { ...settled };
    });

    typeText(el, 'Beirutt');
    await settle(el);
    expect(shown(el), 'text').to.deep.equal(['Beirut', 'c', ['x'], 'true']);
    pick(el, 'units', 'f', 'change');
    await settle(el);
    expect(shown(el), 'single select').to.deep.equal(['Beirut', 'c', ['x'], 'true']);
    pick(el, 'tags', ['x', 'y'], 'change');
    await settle(el);
    expect(shown(el), 'multiple select').to.deep.equal(['Beirut', 'c', ['x'], 'true']);
    pick(el, 'notify', 'false', 'lr-change');
    await settle(el);
    expect(shown(el), 'boolean select').to.deep.equal(['Beirut', 'c', ['x'], 'true']);
    expect(edits).to.equal(4);
    expect(el.value).to.deep.equal(settled);
  });

  it('shows the default text after an edit and a form reset in the same task', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form><lr-tool-param-form name="args" .schema=${controlledSchema} .value=${settled}></lr-tool-param-form></form>
    `);
    const el = form.querySelector<LyraToolParamForm>('lr-tool-param-form')!;
    await settle(el);
    typeText(el, 'Beirutt');
    pick(el, 'units', 'f', 'change');
    form.reset();
    await settle(el);
    expect(shown(el)).to.deep.equal(['Beirut', 'c', ['x'], 'true']);
  });

  const emptyChoiceSchema: FlatToolParamSchema = {
    type: 'object',
    properties: {
      notify: { type: 'boolean' },
      mode: { type: 'string', oneOf: [{ const: '', title: 'None' }, { const: 'fast', title: 'Fast' }] },
    },
  };
  const emptyChoiceCases = [
    { name: 'an unset boolean', key: 'notify', start: {}, choice: 'true', event: 'lr-change', expected: [''] },
    { name: 'an empty enum choice', key: 'mode', start: { mode: '' }, choice: 'fast', event: 'change', expected: [''] },
    { name: 'an enum without a selection', key: 'mode', start: {}, choice: '', event: 'change', expected: [] },
  ];
  for (const { name, key, start, choice, event, expected } of emptyChoiceCases) {
    for (const route of ['a rejected edit', 'a form reset', 'a form reset in the same task']) {
      it(`restores ${name} after ${route}`, async () => {
        const form = await fixture<HTMLFormElement>(html`
          <form><lr-tool-param-form name="args" .schema=${emptyChoiceSchema} .value=${start}></lr-tool-param-form></form>
        `);
        const el = form.querySelector<LyraToolParamForm>('lr-tool-param-form')!;
        const select = selectOf(el, key);
        const chosen = (): string[] => select.selectedOptions.map((option) => option.value);
        await el.updateComplete;
        await select.updateComplete;
        expect(chosen(), 'initial').to.deep.equal(expected);
        if (route === 'a rejected edit') {
          el.addEventListener('lr-input', () => { el.value = { ...start }; }, { once: true });
        }
        pick(el, key, choice, event);
        if (route === 'a form reset') {
          await el.updateComplete;
          expect(chosen(), 'picked').to.deep.equal([choice]);
        }
        // Without an update in between, no binding changes and only the form's own sync can repair it.
        if (route !== 'a rejected edit') form.reset();
        await el.updateComplete;
        await select.updateComplete;
        expect(chosen()).to.deep.equal(expected);
        expect(el.value).to.deep.equal(start);
      });
    }
  }

  it('keeps an accepted edit and does not rewrite selects that already match', async () => {
    const el = await fixture<LyraToolParamForm>(html`
      <lr-tool-param-form .schema=${controlledSchema} .value=${settled}></lr-tool-param-form>
    `);
    await settle(el);
    el.addEventListener('lr-input', (event) => { el.value = { ...event.detail.value }; });
    let writes = 0;
    for (const key of ['units', 'tags', 'notify']) {
      const select = selectOf(el, key);
      const accessor = Object.getOwnPropertyDescriptor(select.constructor.prototype as object, 'value')!;
      Object.defineProperty(select, 'value', {
        configurable: true,
        get() { return accessor.get!.call(this) as unknown; },
        set(next: unknown) { writes += 1; accessor.set!.call(this, next); },
      });
    }
    typeText(el, 'Beirut!');
    await settle(el);
    expect(shown(el)).to.deep.equal(['Beirut!', 'c', ['x'], 'true']);
    // Lit rewrites the array binding because its snapshot is a new array; the others stay untouched.
    expect(writes).to.be.at.most(1);
  });
});
