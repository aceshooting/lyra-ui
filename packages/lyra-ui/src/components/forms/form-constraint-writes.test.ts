import { expect, fixture } from '@open-wc/testing';
import '../lr-chat-composer.js';
import '../lr-code-editor.js';
import '../lr-date-input.js';
import '../lr-date-time-input.js';
import '../lr-duration-input.js';
import '../lr-editable.js';
import '../lr-file-input.js';
import '../lr-input.js';
import '../lr-key-value-input.js';
import '../lr-markdown-editor.js';
import '../lr-number-input.js';
import '../lr-otp-input.js';
import '../lr-rating.js';
import '../lr-search-query-input.js';
import '../lr-slider.js';
import '../lr-textarea.js';
import '../lr-time-input.js';
import '../lr-token-input.js';
import '../lr-transfer-list.js';
import '../lr-tree-select.js';

type Control = HTMLElement & {
  value: unknown; readonly: boolean; updateComplete: Promise<unknown>; checkValidity(): boolean;
} & Record<string, unknown>;

async function mount(markup: string): Promise<{ form: HTMLFormElement; el: Control; submits: () => number }> {
  const form = await fixture<HTMLFormElement>(`<form>${markup}</form>`);
  const el = form.firstElementChild as Control;
  await el.updateComplete;
  let count = 0;
  form.addEventListener('submit', (event) => { event.preventDefault(); count += 1; });
  return { form, el, submits: () => count };
}

for (const name of ['input', 'number-input', 'textarea', 'tree-select', 'rating', 'otp-input', 'key-value-input',
  'search-query-input', 'editable', 'transfer-list', 'chat-composer']) {
  it(`lr-${name}: a form submission in the same task respects a changed readonly`, async () => {
    const { form, el, submits } = await mount(`<lr-${name} name="x" ${name === 'chat-composer' ? 'aria-label' : 'label'}="X" required></lr-${name}>`);
    expect(form.checkValidity()).to.equal(false);
    el.readonly = true;
    expect(form.checkValidity()).to.equal(true);
    form.requestSubmit();
    expect(submits()).to.equal(1);
    await el.updateComplete;
    el.readonly = false;
    expect(form.checkValidity()).to.equal(false);
    form.requestSubmit();
    expect(submits()).to.equal(1);
  });
}

for (const [name, value, property, constraint] of [
  ['input', 'abc', 'pattern', '[0-9]+'],
  ['input', 'abc', 'minlength', 5],
  ['textarea', 'abc', 'minlength', 5],
  ['number-input', '3', 'min', 5],
  ['time-input', '09:00', 'min', '10:00'],
  ['duration-input', '300', 'min', 99_999_999],
  ['date-time-input', '2026-01-01T09:00', 'min', '2026-02-01T09:00'],
  ['otp-input', '1234', 'length', 6],
] as const) {
  it(`lr-${name}: a form submission in the same task respects a changed ${property}`, async () => {
    const markup = name === 'otp-input' ? ' length="4"' : '';
    const { form, el, submits } = await mount(`<lr-${name} name="x" label="X" value="${value}"${markup}></lr-${name}>`);
    expect(form.checkValidity()).to.equal(true);
    el[property] = constraint;
    expect(form.checkValidity()).to.equal(false);
    form.requestSubmit();
    expect(submits()).to.equal(0);
    expect(el.checkValidity()).to.equal(false);
  });
}

for (const name of ['code-editor', 'markdown-editor']) {
  it(`lr-${name} refuses an edit that arrives in the task that set readonly`, async () => {
    // Outside a form, where nothing has to apply the property before the next update.
    const el = await fixture<Control>(`<lr-${name} label="X"></lr-${name}>`);
    el.value = 'kept';
    await el.updateComplete;
    const native = el.shadowRoot!.querySelector('textarea')!;
    const seen: string[] = [];
    for (const type of ['input', 'lr-input', 'change', 'lr-change']) el.addEventListener(type, () => seen.push(type));
    el.readonly = true;
    native.value = 'changed';
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    native.dispatchEvent(new Event('change', { bubbles: true }));
    expect(el.value).to.equal('kept');
    expect(native.value).to.equal('kept');
    expect(seen).to.deep.equal([]);
  });
}

it('lr-otp-input reports no change in the task that set readonly', async () => {
  const el = await fixture<Control>('<lr-otp-input label="Code" value="1234" length="4"></lr-otp-input>');
  let changes = 0;
  el.addEventListener('lr-change', () => { changes += 1; });
  el.readonly = true;
  el.shadowRoot!.querySelector('input')!.dispatchEvent(new Event('change', { bubbles: true }));
  expect(changes).to.equal(0);
});

/** The ways a connected control gets a form in the task that changed its constraint. */
const ASSOCIATIONS: Record<string, (el: Control, form: HTMLFormElement) => void> = {
  'the form property': (el, form) => { el['form'] = form.id; },
  'the form attribute': (el, form) => { el.setAttribute('form', form.id); },
  'a form that gets the id later': (el, form) => { form.id = ''; el.setAttribute('form', 'later'); form.id = 'later'; },
  'a form that is inserted later': (el, form) => {
    const parent = form.parentNode!;
    form.remove();
    el.setAttribute('form', form.id);
    parent.append(form);
  },
  'a removed form attribute': (el, form) => { el.setAttribute('form', 'missing'); form.append(el); el.removeAttribute('form'); },
  'a move into the form': (el, form) => { form.append(el); },
  'a move of its parent': (el, form) => { form.append(el.parentElement!); },
  'an adoption into another document and back': (el, form) => {
    document.implementation.createHTMLDocument('').body.append(el);
    form.append(el);
  },
  'another form': (el, form) => {
    const first = document.createElement('form');
    first.id = 'first-owner';
    form.before(first);
    el.setAttribute('form', first.id);
    el.setAttribute('form', form.id);
    first.remove();
  },
};

for (const [way, associate] of Object.entries(ASSOCIATIONS)) {
  for (const [name, attributes, property, constraint] of [
    ['input', 'value="abc"', 'pattern', '[0-9]+'],
    ['textarea', 'value="abc"', 'minlength', 5],
    ['number-input', 'value="3"', 'min', 5],
    ['input', 'required readonly', 'readonly', false],
  ] as const) {
    it(`lr-${name}: ${way} applies a ${property} written just before`, async () => {
      const root = await fixture<HTMLElement>(`<div><form id="owner"></form><p><lr-${name} name="x" label="X" ${attributes}></lr-${name}></p></div>`);
      const form = root.querySelector('form')!;
      const el = root.querySelector<Control>(`lr-${name}`)!;
      await el.updateComplete;
      let submits = 0;
      form.addEventListener('submit', (event) => { event.preventDefault(); submits += 1; });
      Reflect.set(el, property, constraint);
      associate(el, form);
      form.requestSubmit();
      expect([[...form.elements].map((control) => control.localName), form.checkValidity(), submits]).to.deep.equal([[`lr-${name}`], false, 0]);
      await el.updateComplete;
      expect(form.checkValidity()).to.equal(false);
    });
  }
}

for (const [name, set, property, constraint] of [
  ['token-input', { value: ['a', 'b'] }, 'maxTags', 1],
  ['token-input', { value: ['a', 'b'] }, 'minTags', 3],
  ['key-value-input', { entries: [{ key: 'a', value: '1' }, { key: 'b', value: '2' }] }, 'maxEntries', 1],
  ['key-value-input', { entries: [{ key: 'a', value: '1' }] }, 'keyPattern', '[0-9]+'],
  ['key-value-input', { allowDuplicates: true, entries: [{ key: 'a', value: '1' }, { key: 'a', value: '2' }] }, 'allowDuplicates', false],
  ['file-input', { required: true, nonRetaining: true, valuePresent: true }, 'valuePresent', false],
  ['file-input', { required: true, nonRetaining: true, valuePresent: true }, 'nonRetaining', false],
  ['date-input', { value: '2026-01-05' }, 'disabledDates', ['2026-01-05']],
  ['date-input', { mode: 'range', allowOpenBounds: true, value: '2026-01-05/' }, 'allowOpenBounds', false],
  ['date-input', { mode: 'range', presets: [{ label: 'Open', openBounds: true, resolve: () => ['2026-01-05', ''] }], value: '2026-01-05/' }, 'presets', []],
] as const) {
  it(`lr-${name}: a form submission in the same task respects a changed ${property}`, async () => {
    const { form, el, submits } = await mount(`<lr-${name} name="x" label="X"></lr-${name}>`);
    Object.assign(el, set);
    await el.updateComplete;
    expect(form.checkValidity()).to.equal(true);
    const previous = el[property];
    el[property] = constraint;
    form.requestSubmit();
    expect([form.checkValidity(), submits()]).to.deep.equal([false, 0]);
    el[property] = previous;
    form.requestSubmit();
    expect([form.checkValidity(), submits()]).to.deep.equal([true, 1]);
  });
}

for (const name of ['input', 'textarea', 'token-input', 'otp-input', 'number-input']) {
  it(`lr-${name}: a reconnect applies constraints written while it was disconnected`, async () => {
    const { form, el, submits } = await mount(`<lr-${name} name="x" label="X" required readonly></lr-${name}>`);
    expect(form.checkValidity()).to.equal(true);
    el.remove();
    el.readonly = false;
    form.append(el);
    form.requestSubmit();
    expect([form.checkValidity(), submits()]).to.deep.equal([false, 0]);
    el.remove();
    el.readonly = true;
    await el.updateComplete;
    form.append(el);
    expect(form.checkValidity()).to.equal(true);
  });
}

it('lr-input: a reconnect applies a pattern written while it was disconnected', async () => {
  const { form, el } = await mount('<lr-input name="x" label="X" value="abc"></lr-input>');
  el.remove();
  el['pattern'] = '[0-9]+';
  form.append(el);
  expect(form.checkValidity()).to.equal(false);
});

for (const [property, value] of [['today', '2026-03-16'], ['disabledDates', []]] as const) {
  it(`lr-date-input keeps the selected day in the week when ${property} changes before the week start`, async () => {
    const { form, el } = await mount('<lr-date-input name="x" label="X" granularity="week" first-day-of-week="mon"></lr-date-input>');
    el.value = '2026-03-16';
    el[property] = value;
    el['firstDayOfWeek'] = 'thu';
    await el.updateComplete;
    const week = '2026-03-12/2026-03-18';
    expect([el.value, new FormData(form).get('x')]).to.deep.equal([week, week]);
  });
}

it('lr-slider keeps the fraction of a value assigned before its range and step in a form', async () => {
  const { form, el } = await mount('<lr-slider name="x" label="X"></lr-slider>');
  el.value = 0.25;
  el['max'] = 1;
  el.readonly = true;
  el['step'] = 0.01;
  await el.updateComplete;
  expect([el.value, new FormData(form).get('x')]).to.deep.equal([0.25, '0.25']);
});

it('lr-token-input keeps a text assigned before its delimiter and limit in a form', async () => {
  const { el } = await mount('<lr-token-input name="x" label="X"></lr-token-input>');
  el.value = 'a;b';
  el['maxTags'] = 1;
  el['delimiter'] = ';';
  await el.updateComplete;
  expect(el.value).to.deep.equal(['a', 'b']);
  expect(el.checkValidity()).to.equal(false);
});

for (const [name, value, property, constraint] of [
  ['input', 'abc', 'pattern', '[0-9]+'],
  ['textarea', 'abc', 'minlength', 5],
  ['number-input', '3', 'min', 5],
  ['token-input', 'a', 'minTags', 3],
] as const) {
  for (const order of ['before', 'after']) {
    it(`lr-${name}: a ${property} written ${order} the move into a form outside the document counts at once`, async () => {
      const el = await fixture<Control>(`<lr-${name} name="x" label="X" value="${value}"></lr-${name}>`);
      await el.updateComplete;
      const previous = el[property];
      const form = document.createElement('form');
      if (order === 'before') Reflect.set(el, property, constraint);
      form.append(el);
      if (order === 'after') Reflect.set(el, property, constraint);
      expect(form.checkValidity()).to.equal(false);
      Reflect.set(el, property, previous);
      expect(form.checkValidity()).to.equal(true);
      Reflect.set(el, property, constraint);
      document.body.append(form);
      expect(form.checkValidity()).to.equal(false);
      form.remove();
    });
  }
}
