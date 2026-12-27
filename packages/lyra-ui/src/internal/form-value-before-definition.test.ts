import { expect } from '@open-wc/testing';
import { inNewPage } from '../../test/new-page.js';

it('keeps the value and checkedness assigned before the definition beside a default from markup', async () => {
  const result = await inNewPage<unknown>(`
    const form = document.createElement('form');
    form.innerHTML = '<lr-input name="text" label="Text" value="default"></lr-input>'
      + '<lr-input name="plain" label="Plain" value="default"></lr-input>'
      + '<lr-checkbox name="box" checked>Box</lr-checkbox>';
    document.body.append(form);
    const [text, plain, box] = form.children;
    text.value = 'assigned';
    box.checked = false;
    await Promise.all([load('components/lr-input.ts'), load('components/lr-checkbox.ts')]);
    for (const field of form.children) await settle(field);
    const values = Object.fromEntries(new FormData(form));
    const shown = text.shadowRoot.querySelector('input').value;
    form.reset();
    return { values, shown, reset: Object.fromEntries(new FormData(form)) };
  `);
  expect(result).to.deep.equal({
    values: { text: 'assigned', plain: 'default' },
    shown: 'assigned',
    reset: { text: 'default', plain: 'default', box: 'on' },
  });
});

it('does so for fields that keep a default of their own', async () => {
  const result = await inNewPage<unknown>(`
    const form = document.createElement('form');
    form.innerHTML = '<lr-slider name="slider" label="Level" value="10"></lr-slider>'
      + '<lr-token-input name="tokens" label="Tags" value="a"></lr-token-input>'
      + '<lr-textarea name="area" label="Area" value="default"></lr-textarea>'
      + '<lr-number-input name="number" label="Number" value="1"></lr-number-input>'
      + '<lr-rating name="rating" label="Rating" value="1"></lr-rating>'
      + '<lr-currency-picker name="currency" label="Currency" value="EUR"></lr-currency-picker>';
    document.body.append(form);
    const [slider, tokens, area, number, rating, currency] = form.children;
    slider.value = 40;
    tokens.value = ['x'];
    area.value = 'assigned';
    number.value = '7';
    rating.value = 4;
    currency.value = 'USD';
    await Promise.all(['slider', 'token-input', 'textarea', 'number-input', 'rating', 'currency-picker'].map((name) => load('components/lr-' + name + '.ts')));
    for (const field of form.children) await settle(field);
    return { slider: slider.value, tokens: [...tokens.value], area: area.value, number: number.value, rating: rating.value, currency: currency.value };
  `);
  expect(result).to.deep.equal({ slider: 40, tokens: ['x'], area: 'assigned', number: '7', rating: 4, currency: 'USD' });
});

for (const [tag, attribute, early] of [
  ['input', 'value="markup"', { defaultValue: 'assigned' }],
  ['textarea', 'value="markup"', { defaultValue: 'assigned' }],
  ['number-input', 'value="1"', { defaultValue: '7' }],
  ['checkbox', 'value="markup"', { value: 'assigned' }],
  ['slider', 'value="10"', { defaultValue: 40 }],
  ['rating', 'default-value="1"', { defaultValue: 4 }],
  ['select', '', {}],
  ['radio-group', 'value="markup"', { defaultValue: 'assigned' }],
  ['currency-picker', 'value="EUR"', { defaultValue: 'USD', value: 'CHF' }],
  ['model-select', 'value="markup"', { defaultValue: 'assigned', value: 'other' }],
  ['voice-picker', 'value="markup"', { defaultValue: 'assigned', value: 'other' }],
  ['button', 'value="markup"', { value: 'assigned' }],
] as const) {
  it(`lr-${tag} keeps the name, default and error assigned before the definition beside its attributes`, async () => {
    const expected = { name: 'assigned', customError: 'assigned', ...early };
    const result = await inNewPage<unknown>(`
      const form = document.createElement('form');
      form.innerHTML = '<lr-${tag} name="markup" label="Field" custom-error="markup" ${attribute}></lr-${tag}>';
      document.body.append(form);
      const field = form.firstElementChild;
      Object.assign(field, ${JSON.stringify(expected)});
      await load('components/lr-${tag}.ts');
      await settle(field);
      return [Object.fromEntries(${JSON.stringify(Object.keys(expected))}.map((name) => [name, field[name]])), field.getAttribute('name')];
    `);
    expect(result).to.deep.equal([expected, 'assigned']);
  });
}

const options = (tag: string, marked = ''): string => `<lr-${tag} value="a"${marked}>A</lr-${tag}><lr-${tag} value="b">B</lr-${tag}>`;
/** Every form-associated element: its markup, the properties set early, and what they are set to later. */
const CONTROLS: readonly (readonly [tag: string, attributes: string, early: object, later: object, children?: string])[] = [
  ...['input', 'textarea', 'editable', 'code-editor', 'markdown-editor', 'chat-composer', 'search-query-input', 'rich-text-editor'].map((tag) =>
    [tag, 'value="default"', { value: 'early' }, { value: 'default' }] as const),
  ['input', 'value="default" custom-error="markup" required', { defaultValue: 'new default', value: 'early', customError: 'early', required: false, disabled: false }, { value: 'later', customError: '' }],
  ['number-input', 'value="1"', { value: '7' }, { value: '1' }],
  ['duration-input', 'value="300"', { value: 600 }, { value: 300 }],
  ['native-time-input', 'value="09:00"', { value: '10:30' }, { value: '09:00' }],
  ['time-input', 'value="09:00"', { value: '10:30' }, { value: '09:00' }],
  ['recurrence-input', 'value="0 0 * * *"', { value: '0 * * * *' }, { value: '0 0 * * *' }],
  ['date-input', 'value="2026-01-02"', { value: '2026-03-04' }, { value: '2026-01-02' }],
  ['date-time-input', 'value="2026-01-02T09:00"', { value: '2026-03-04T10:00' }, { value: '2026-01-02T09:00' }],
  ['known-date', 'value="2026-01-02"', { value: '2026-03-04' }, { value: '2026-01-02' }],
  ['phone-input', 'value="+14155550123"', { value: '+14155550199' }, { value: '+14155550123' }],
  ['otp-input', 'value="123456"', { value: '654321' }, { value: '123456' }],
  ['color-picker', 'value="#ff0000"', { value: '#00ff00' }, { value: '#ff0000' }],
  ['emoji-picker', '', { value: '\u{1F600}' }, { value: '' }],
  ['country-picker', 'value="FR"', { value: 'DE' }, { value: 'FR' }],
  ['currency-picker', 'value="EUR"', { value: 'USD' }, { value: 'EUR' }],
  ['locale-picker', 'value="en"', { value: 'fr' }, { value: 'en' }],
  ['time-zone-picker', 'value="UTC"', { value: 'Europe/Paris' }, { value: 'UTC' }],
  ['unit-picker', 'value="kg"', { value: 'g' }, { value: 'kg' }],
  ['voice-picker', 'value="default"', { value: 'early' }, { value: 'default' }],
  ['model-select', 'value="default"', { value: 'early' }, { value: '' }],
  ['checkbox', 'checked', { checked: false }, { checked: true }],
  ['switch', 'checked', { checked: false }, { checked: true }],
  ['radio', 'value="a" checked', { checked: false }, { checked: true }],
  ['radio-button', 'value="a" checked', { checked: false }, { checked: true }],
  ['slider', 'value="10"', { value: 40 }, { value: 10 }],
  ['slider', 'range min-value="10" max-value="20"', { minValue: 30, maxValue: 60 }, { minValue: 10, maxValue: 20 }],
  ['rating', 'default-value="1"', { value: 4 }, { value: 1 }],
  ['token-input', 'value="a"', { value: ['x'] }, { value: ['a'] }],
  ['key-value-input', '', { entries: [{ key: 'k', value: 'v' }] }, { entries: [] }],
  ['transfer-list', '', { items: [{ value: 'x', label: 'X' }], value: ['x'] }, { value: [] }],
  ['tree-select', 'multiple', { items: [{ value: 'x', label: 'X' }], values: ['x'] }, { values: [] }],
  ['select', '', { value: 'b' }, { value: 'a' }, options('option', ' selected')],
  ['select', 'multiple', { value: ['b'] }, { value: ['a'] }, options('option', ' selected')],
  ['combobox', '', { value: 'b' }, { value: 'a' }, options('option', ' selected')],
  ['radio-group', 'value="a"', { value: 'b' }, { value: 'a' }, options('radio')],
  ['radio-group', '', { value: 'b' }, { value: 'a' }, options('radio')],
  ['checkbox-group', '', { value: ['b'] }, { value: ['a'] }, options('checkbox', ' checked')],
  ['time-range', 'start="10" end="20" custom-error="markup"', { start: 30, end: 60, customError: 'early' }, { start: 10, end: 20, customError: '' }],
  ['rubric-form', '', { keys: [{ type: 'comment', key: 'k', label: 'K' }], value: { k: 'early' } }, { value: {} }],
  ['signature-pad', '', { strokes: [[[0.1, 0.5], [0.9, 0.5]]] }, { strokes: [] }],
  ['graph-query-builder', '', { value: { startId: 'early' } }, { value: { startId: 'later' } }],
  ['tool-param-form', '', { schema: { type: 'object', properties: { k: { type: 'string' } } }, value: { k: 'early' } }, { value: {} }],
];

/**
 * The last write wins: attributes, then properties set before the definition, then everything later,
 * a reset included. An element defined first and then given the same writes is the reference.
 */
for (const [tag, attributes, early, later, children = ''] of CONTROLS) {
  it(`lr-${tag} ${attributes} applies attributes, early properties and later writes in their order (${Object.keys(early)})`, async () => {
    const markup = `<lr-${tag} name="markup" label="Field" ${attributes}>${children}</lr-${tag}>`;
    const result = await inNewPage<{ early: Record<string, string>; reference: Record<string, string> }>(`
      const early = { name: 'field', ...${JSON.stringify(early)} };
      const later = ${JSON.stringify(later)};
      const create = () => {
        const form = document.createElement('form');
        form.innerHTML = ${JSON.stringify(markup)};
        return form;
      };
      const steps = {
        untouched: () => {}, connected: (el) => Object.assign(el, later), microtask: (el) => queueMicrotask(() => Object.assign(el, later)),
        reset: (el, form) => form.reset(), resetThenWrite: (el, form) => { form.reset(); Object.assign(el, later); },
        writeThenReset: (el, form) => { Object.assign(el, later); form.reset(); },
        reconnected: (el, form) => { const parent = form.parentElement; form.remove(); Object.assign(el, later); parent.append(form); },
        lateReset: async (el, form) => { await settle(el); form.reset(); },
      };
      const waiting = Object.entries(steps).map(([name, step]) => [name, step, create()]);
      const inPage = create();
      document.body.append(inPage);
      for (const form of [...waiting.map((entry) => entry[2]), inPage]) Object.assign(form.firstElementChild, structuredClone(early));
      const names = [...new Set(${JSON.stringify(markup)}.match(/<lr-[a-z-]+/g))].map((name) => name.slice(1));
      for (const name of names) await load('components/' + name + '.ts');
      const read = async (form) => {
        const el = form.firstElementChild;
        for (let round = 0; round < 2; round += 1) await Promise.all([...form.querySelectorAll('*')].map((node) => settle(node)));
        const keys = ['name', 'defaultValue', 'defaultChecked', 'customError', 'required', 'disabled', ...Object.keys(early)].filter((key) => key in el);
        return JSON.stringify([[...new FormData(form)].map(([key, value]) => [key, String(value)]),
          ...keys.map((key) => [key, el[key]]), [...el.children].map((child) => child.selected ?? child.checked)]);
      };
      const run = async (step, form) => {
        document.body.append(form);
        await step(form.firstElementChild, form);
        return read(form);
      };
      const result = { early: {}, reference: {} };
      await Promise.all(waiting.map(async ([name, step, form]) => {
        result.early[name] = await run(step, form);
        const reference = create();
        document.body.append(reference);
        Object.assign(reference.firstElementChild, structuredClone(early));
        await step(reference.firstElementChild, reference);
        result.reference[name] = await read(reference);
      }));
      result.early.inPage = await read(inPage);
      result.reference.inPage = result.reference.untouched;
      return result;
    `);
    expect(result.early).to.deep.equal(result.reference);
    expect(result.early['untouched']).to.contain('field').and.not.equal(result.early['connected']);
  }).timeout(20_000);
}

it('keeps a value written after such a reset, and the element pristine', async () => {
  const result = await inNewPage<unknown>(`
    const form = document.createElement('form');
    form.innerHTML = '<lr-input label="A" value="default"></lr-input>'.repeat(3);
    const [newer, pristine, labelled] = form.children;
    for (const field of form.children) field.value = 'early';
    labelled.label = 'Early';
    await load('components/lr-input.ts');
    document.body.append(form);
    labelled.label = 'Later';
    form.reset();
    newer.value = 'fresh';
    for (const field of form.children) await settle(field);
    pristine.defaultValue = 'changed';
    return { newer: newer.value, pristine: pristine.value, labelled: labelled.label, shown: newer.shadowRoot.querySelector('input').value,
      states: ['user-valid', 'user-invalid'].filter((name) => pristine.matches(':state(' + name + ')')) };
  `);
  expect(result).to.deep.equal({ newer: 'fresh', pristine: 'changed', labelled: 'Later', shown: 'fresh', states: [] });
});

for (const [tag, early, later, children] of [
  ['input', '"early"', '"later"', ''], ['textarea', '"early"', '"later"', ''], ['slider', '40', '20', ''], ['rating', '4', '2', ''],
  ['token-input', '["early"]', '["later"]', ''],
  ['voice-picker', '"early"', '"later"', ''],
  ['rubric-form', '{ k: "early" }', '{ k: "later" }', ''],
  ['radio-group', '"a"', '"b"', '<lr-radio value="a">A</lr-radio><lr-radio value="b">B</lr-radio>'],
  ['select', '"a"', '"b"', '<lr-option value="a">A</lr-option><lr-option value="b">B</lr-option>'],
  ['combobox', '"a"', '"b"', '<lr-option value="a">A</lr-option><lr-option value="b">B</lr-option>'],
] as const) {
  it(`lr-${tag} keeps a value assigned before the definition beside a default assigned right after it`, async () => {
    const result = await inNewPage<string[]>(`
      const form = document.createElement('form');
      form.innerHTML = '<lr-${tag} name="field" label="Field">${children}</lr-${tag}>';
      const el = form.firstElementChild;
      el.value = ${early};
      await Promise.all([...new Set([...form.querySelectorAll('*')].map((node) => node.localName))].map((name) => load('components/' + name + '.ts')));
      document.body.append(form);
      if (${tag === 'rubric-form'}) el.keys = [{ key: 'k', label: 'K', type: 'comment' }];
      el.defaultValue = ${later};
      for (const node of form.querySelectorAll('*')) await settle(node);
      const live = JSON.stringify(el.value);
      form.reset();
      await settle(el);
      return [live, JSON.stringify(el.value)];
    `);
    expect(result.map((json) => JSON.parse(json))).to.deep.equal([early, later].map((source) => JSON.parse(source.replace('k:', '"k":'))));
  });
}
