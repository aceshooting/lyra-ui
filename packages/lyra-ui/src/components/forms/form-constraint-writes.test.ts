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
import '../lr-known-date.js';
import '../lr-markdown-editor.js';
import '../lr-native-time-input.js';
import '../lr-number-input.js';
import '../lr-otp-input.js';
import '../lr-phone-input.js';
import '../lr-rating.js';
import '../lr-recurrence-input.js';
import '../lr-rich-text-editor.js';
import '../lr-search-query-input.js';
import '../lr-slider.js';
import '../lr-textarea.js';
import '../lr-time-input.js';
import '../lr-token-input.js';
import '../lr-transfer-list.js';
import '../lr-tree-select.js';
import { adapter } from '../../../test/phone-input-fixtures.js';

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

/** Creates the control in `form` and applies `values` in the task that connects it. */
function connect(form: HTMLFormElement, name: string, values: Record<string, unknown>): Control {
  const el = document.createElement(name) as Control;
  el.setAttribute('name', 'x');
  el.setAttribute('aria-label', 'X');
  form.append(el);
  Object.assign(el, values);
  return el;
}

// Control, a valid value, a limit that the value breaks, and the native type with the same limit.
// A native field has no rule for the length of a value from script, so length limits name no type.
const FIRST_RENDER_LIMITS: readonly [name: string, value: object, limit: object, native?: string][] = [
  ['input', { value: 'abc' }, { pattern: '[0-9]+' }, 'text'],
  ['input', { value: 'abc' }, { pattern: '' }, 'text'],
  ['input', { value: 'abc' }, { type: 'email' }, 'text'],
  ['input', { value: 'abc' }, { type: 'url' }, 'text'],
  ['input', { type: 'number', value: '3' }, { min: 5 }, 'number'],
  ['input', { type: 'number', value: '3' }, { step: 2 }, 'number'],
  ['input', { type: 'date', value: '2026-01-05' }, { max: '2026-01-01' }, 'date'],
  ['input', { value: '' }, { required: true }, 'text'],
  ['input', { value: 'abc' }, { minlength: 5 }],
  ['input', { value: 'abc' }, { maxlength: 2 }],
  ['number-input', { value: '3' }, { min: 5 }, 'number'],
  ['number-input', { value: '3' }, { max: 1 }, 'number'],
  ['number-input', { value: '3' }, { step: 2 }, 'number'],
  ['number-input', { localized: true, value: '3' }, { min: 5 }, 'number'],
  ['native-time-input', { value: '09:00' }, { min: '10:00' }, 'time'],
  ['recurrence-input', { value: '0 9 * * *' }, { pattern: '[0-9]+' }, 'text'],
  ['search-query-input', { value: '' }, { required: true }, 'text'],
  ['time-input', { value: '09:00' }, { min: '10:00' }, 'time'],
  ['time-input', { value: '09:01' }, { step: 3600 }, 'time'],
  ['date-input', { value: '2026-01-05' }, { min: '2026-02-01' }, 'date'],
  ['known-date', { value: '2026-01-05' }, { min: '2026-02-01' }, 'date'],
  ['date-time-input', { value: '2026-01-01T09:00' }, { min: '2026-02-01T09:00' }, 'datetime-local'],
  ['duration-input', { value: 300 }, { min: 99_999_999 }, 'number'],
  ['duration-input', { value: 300 }, { max: 1 }, 'number'],
  ['otp-input', { length: 4, value: '1234' }, { length: 6 }],
  ['textarea', { value: 'abc' }, { minlength: 5 }],
  ['textarea', { value: 'abc' }, { maxlength: 2 }],
  ['chat-composer', { value: 'abc' }, { minlength: 5 }],
  ['code-editor', { value: 'abc' }, { minlength: 5 }],
  ['markdown-editor', { value: 'abc' }, { maxlength: 2 }],
  ['rich-text-editor', { value: '<p>abc</p>' }, { minlength: 5 }],
  ['token-input', { value: ['a'] }, { minTags: 3 }],
  ['key-value-input', { entries: [{ key: 'a', value: '1' }] }, { keyPattern: '[0-9]+' }],
];

for (const [name, value, limit, native] of FIRST_RENDER_LIMITS) {
  it(`lr-${name}: ${Object.keys(limit)[0]} ${JSON.stringify(Object.values(limit)[0])} counts before the first render`, async () => {
    const form = await fixture<HTMLFormElement>('<form></form>');
    const seen: string[] = [];
    for (const type of ['input', 'change', 'lr-input', 'lr-change', 'invalid', 'lr-invalid']) {
      form.addEventListener(type, () => seen.push(type), true);
    }
    let submits = 0;
    form.addEventListener('submit', (event) => { event.preventDefault(); submits += 1; });
    const el = connect(form, `lr-${name}`, { ...value });
    expect(form.matches(':valid'), 'valid without the limit').to.equal(true);
    Object.assign(el, limit);
    const early = form.matches(':valid');
    expect(seen, 'a limit fires nothing').to.deep.equal([]);
    expect(el.hasAttribute('aria-invalid') || el.hasAttribute('data-invalid'), 'and shows nothing').to.equal(false);
    form.requestSubmit();
    expect([early, submits]).to.deep.equal([false, 0]);
    await el.updateComplete;
    expect(form.matches(':valid'), 'the first render gives the same answer').to.equal(false);
    if (native === undefined) return;
    const reference = document.createElement('input');
    const { type = native, ...rest } = { ...value, ...limit } as Record<string, unknown>;
    reference.type = String(type);
    for (const [key, setting] of Object.entries(rest)) if (key !== 'value') reference.setAttribute(key, String(setting));
    reference.value = String(rest['value']);
    expect(reference.checkValidity(), 'native reference').to.equal(false);
  });
}

it('a limit lifted before the first render lets the form through', async () => {
  for (const [name, value, limit] of FIRST_RENDER_LIMITS) {
    if (name === 'otp-input') continue;
    const form = await fixture<HTMLFormElement>('<form></form>');
    const el = connect(form, `lr-${name}`, { ...value });
    const [property] = Object.keys(limit) as [string];
    const previous = el[property];
    Object.assign(el, limit);
    expect(form.matches(':valid'), `${name} ${property}`).to.equal(false);
    el[property] = previous;
    expect(form.matches(':valid'), `${name} ${property} lifted`).to.equal(true);
  }
});

it('a removed readonly counts before the first render', async () => {
  for (const name of ['input', 'number-input', 'textarea', 'otp-input', 'time-input', 'date-input']) {
    const form = await fixture<HTMLFormElement>('<form></form>');
    form.innerHTML = `<lr-${name} name="x" label="X" required readonly></lr-${name}>`;
    const el = form.firstElementChild as Control;
    expect(form.matches(':valid'), `${name} readonly`).to.equal(true);
    el.readonly = false;
    expect(form.matches(':valid'), name).to.equal(false);
  }
});

it('lr-input judges a value written after its type in a form outside the document', () => {
  const form = document.createElement('form');
  const el = connect(form, 'lr-input', { type: 'email', value: 'abc' });
  expect(form.checkValidity(), 'no read of the field before').to.equal(false);
  el.value = 'a@example.com';
  expect(form.checkValidity()).to.equal(true);
});

it('lr-input judges a value with line breaks as its native input does, before the first render too', async () => {
  for (const [value, required] of [['\n', true], ['\r\n', true], ['\n', false], ['a\nb', true]] as const) {
    const form = await fixture<HTMLFormElement>('<form></form>');
    let submits = 0;
    form.addEventListener('submit', (event) => { event.preventDefault(); submits += 1; });
    const el = connect(form, 'lr-input', { value, required });
    form.requestSubmit();
    const early = [form.matches(':valid'), submits];
    await el.updateComplete;
    const valid = value === 'a\nb';
    expect([...early, form.matches(':valid')], JSON.stringify([value, required])).to.deep.equal([valid, valid ? 1 : 0, valid]);
  }
});

it('lr-input applies an empty pattern to a value written later', async () => {
  const { form, el } = await mount('<lr-input name="x" label="X" pattern=""></lr-input>');
  const reference = document.createElement('input');
  reference.setAttribute('pattern', '');
  for (const value of ['abc', '', 'x']) {
    el.value = reference.value = value;
    expect(form.checkValidity(), value).to.equal(reference.checkValidity());
  }
});

it('lr-input names the broken limit before the first render', async () => {
  const form = await fixture<HTMLFormElement>('<form></form>');
  const el = connect(form, 'lr-input', { type: 'email', value: 'abc' });
  const early = el['validationMessage'];
  await el.updateComplete;
  expect(early).to.be.a('string').that.equals(el['validationMessage']);
  expect(early).to.not.equal('');
});

const FRENCH = { value: '0621123456', adapter, defaultCountry: 'FR' };
for (const order of [
  ['value', 'adapter', 'defaultCountry'], ['value', 'defaultCountry', 'adapter'],
  ['adapter', 'defaultCountry', 'value'], ['defaultCountry', 'value', 'adapter'],
] as const) {
  for (const rendered of [false, true]) {
    it(`lr-phone-input sends the number in the task that sets ${order.join(', ')}${rendered ? ' after' : ' before'} the first render`, async () => {
      const form = await fixture<HTMLFormElement>('<form></form>');
      const el = connect(form, 'lr-phone-input', { required: true });
      if (rendered) await el.updateComplete;
      const events: string[] = [];
      for (const type of ['input', 'change', 'lr-input', 'lr-change']) form.addEventListener(type, () => events.push(type));
      for (const key of order) el[key] = FRENCH[key];
      const read = (): unknown[] => [new FormData(form).get('x'), form.matches(':valid'), el['country'], el['phoneStatus']];
      const expected = ['+33621123456', true, 'FR', 'valid'];
      expect(read()).to.deep.equal(expected);
      await el.updateComplete;
      expect(read()).to.deep.equal(expected);
      expect(events).to.deep.equal([]);
    });
  }
}

it('lr-phone-input never keeps a number read while its countries are still being set', async () => {
  const form = await fixture<HTMLFormElement>('<form></form>');
  const detecting = {
    parse: (input: string, country?: string) => country === 'BE'
      ? { status: 'valid' as const, e164: `+32${input}`, country: 'BE', formatted: `BE ${input}` }
      : { status: 'valid' as const, e164: `+1${input}`, country: 'US', formatted: `US ${input}` },
  };
  const el = connect(form, 'lr-phone-input', { value: '5550100' });
  await el.updateComplete;
  el['adapter'] = detecting;
  expect(el['inputValue'], 'the text waits for the update').to.equal('5550100');
  el['countries'] = [{ code: 'US', callingCode: '1' }, { code: 'BE', callingCode: '32' }];
  el['country'] = 'BE';
  expect(new FormData(form).get('x')).to.equal('+325550100');
  await el.updateComplete;
  expect([new FormData(form).get('x'), el['country'], el['inputValue']]).to.deep.equal(['+325550100', 'BE', 'BE 5550100']);
});

it('lr-phone-input keeps following its default value after its settings change', async () => {
  const { form, el } = await mount('<lr-phone-input name="x" label="X" value="0621123456"></lr-phone-input>');
  el['adapter'] = adapter;
  el.setAttribute('value', '0621999999');
  expect(new FormData(form).get('x')).to.equal('+352621999999');
});

for (const fails of [false, true]) {
  for (const when of ['setting', 'value', 'update'] as const) {
    it(`lr-phone-input keeps the text its adapter writes while it parses${fails ? ' and then throws' : ''}, from a ${when}`, async () => {
      const form = await fixture<HTMLFormElement>('<form></form>');
      const el = connect(form, 'lr-phone-input', { value: '621123456' });
      if (when !== 'setting') el['adapter'] = { parse: () => ({ status: 'incomplete' }) };
      await el.updateComplete;
      let armed = when !== 'update';
      const clearing = {
        parse(input: string) {
          if (!input) return { status: 'empty' };
          if (armed) {
            armed = false;
            el.value = '';
            if (fails) throw new Error('adapter');
          }
          return { status: 'valid', e164: `+352${input}` };
        },
      };
      if (when === 'value') armed = false;
      el['adapter'] = clearing;
      if (when === 'value') { armed = true; el.value = '621000111'; }
      if (when === 'update') armed = true;
      const read = (): unknown[] => [el.value, el['inputValue'], new FormData(form).get('x'), form.checkValidity()];
      if (when !== 'update') expect(read()).to.deep.equal(['', '', '', true]);
      await el.updateComplete;
      expect(read()).to.deep.equal(['', '', '', true]);
    });
  }
}

it('lr-phone-input accepts an adapter that sets the country while it parses', async () => {
  const form = await fixture<HTMLFormElement>('<form></form>');
  const el = connect(form, 'lr-phone-input', { value: '621123456', countries: adapter.countries });
  el['adapter'] = {
    parse: (input: string, country?: string) => { el['country'] = 'FR'; return adapter.parse(input, country); },
  };
  await el.updateComplete;
  expect([el['country'], new FormData(form).get('x')]).to.deep.equal(['FR', '+33621123456']);
});

it('lr-phone-input validates the fallback country selected by an adapter that throws', async () => {
  const form = await fixture<HTMLFormElement>('<form></form>');
  const el = connect(form, 'lr-phone-input', { countries: adapter.countries, country: 'LU' });
  el['adapter'] = {
    parse(input: string, country?: string) {
      if (country === 'FR') {
        el['country'] = 'LU';
        throw new Error('Unsupported country');
      }
      return adapter.parse(input, country);
    },
  };
  el.value = '621123456';
  await el.updateComplete;
  el['country'] = 'FR';
  const read = (): unknown[] => [el['country'], el['phoneStatus'], new FormData(form).get('x'), form.matches(':valid')];
  expect(read()).to.deep.equal(['LU', 'valid', '+352621123456', true]);
  await el.updateComplete;
  expect(read()).to.deep.equal(['LU', 'valid', '+352621123456', true]);
});
