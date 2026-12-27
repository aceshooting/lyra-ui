import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-input.js';
import type { LyraInput } from './input.class.js';

// Its own file: the formatting code loads once per page, and these edits arrive before it has.
for (const state of ['pending', 'failed'] as const) {
  it(`parses masked text while the formatting code is ${state}`, async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-input name="id" label="ID"></lr-input></form>`);
    const el = form.firstElementChild as LyraInput;
    Reflect.set(el, 'loadStagedKeypad', () => state === 'pending' ? new Promise(() => {}) : Promise.resolve(undefined));
    el.mask = '999-999';
    if (state === 'failed') await el.updateComplete;
    const details: string[] = [];
    el.addEventListener('lr-input', (event) => { details.push(event.detail.value); });
    const input = el.shadowRoot!.querySelector('input')!;
    input.value = '123-456';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    expect(el.value).to.equal('123456');
    expect(new FormData(form).get('id')).to.equal('123456');
    expect(details).to.deep.equal(['123456']);
  });
}

it('applies parseValue before the formatting code has loaded', async () => {
  const el = await fixture<LyraInput>(html`<lr-input label="ID"></lr-input>`);
  Reflect.set(el, 'loadStagedKeypad', () => new Promise(() => {}));
  el.parseValue = (text) => text.toLowerCase();
  const input = el.shadowRoot!.querySelector('input')!;
  input.value = 'ABC';
  input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  expect(el.value).to.equal('abc');
});

for (const [mask, text, value] of [['ID-aaa', 'IDx', 'IDx'], ['1999', '112', '112'], ['1999', '1123', '123'], ['ID-aaa', 'ID-abc', 'abc'], ['+1 (999) 999-9999', '14155550123', '4155550123']] as const) {
  it(`takes ${text} typed into ${mask} before the formatting code for ${value}`, async () => {
    const el = await fixture<LyraInput>(html`<lr-input label="ID"></lr-input>`);
    Reflect.set(el, 'loadStagedKeypad', () => new Promise(() => {}));
    el.mask = mask;
    const input = el.shadowRoot!.querySelector('input')!;
    for (let length = 1; length <= text.length; length += 1) {
      input.value = text.slice(0, length);
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    }
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(el.value).to.equal(value);
  });
}

it('parses an edit once when the formatting code is missing', async () => {
  const el = await fixture<LyraInput>(html`<lr-input label="ID"></lr-input>`);
  Reflect.set(el, 'loadStagedKeypad', () => new Promise(() => {}));
  el.parseValue = (text) => text.slice(1);
  const input = el.shadowRoot!.querySelector('input')!;
  input.value = '#42';
  input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(el.value).to.equal('42');
  input.value = '#43';
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(el.value).to.equal('43');
});

const missing = { pending: () => new Promise(() => {}), failed: () => Promise.resolve(undefined) };
const tagged = { formatValue: (value: string) => value && `#${value}`, parseValue: (text: string) => text.slice(1) };

for (const [ending, end] of Object.entries({
  'leaving the field': (input: HTMLInputElement) => { input.dispatchEvent(new FocusEvent('blur')); },
  'a form reset': (input: HTMLInputElement, form: HTMLFormElement) => { void input; form.reset(); },
  'a move of the field': (input: HTMLInputElement, form: HTMLFormElement) => { void input; form.append(form.firstElementChild!); },
})) {
  it(`parses new text after ${ending}, also when it equals the last value`, async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-input label="ID" value="42"></lr-input></form>`);
    const el = form.firstElementChild as LyraInput;
    Reflect.set(el, 'loadStagedKeypad', missing.pending);
    el.parseValue = tagged.parseValue;
    const input = el.shadowRoot!.querySelector('input')!;
    // The second edit changes the shown text to the value itself.
    for (const text of ['#99', '#42']) {
      input.value = text;
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    }
    expect([el.value, input.value]).to.deep.equal(['42', '42']);
    end(input, form);
    input.value = '42';
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(el.value).to.equal('2');
  });
}

for (const [state, load] of Object.entries(missing)) {
  /** A field whose formatting functions arrive before their code, with the keys typed for real. */
  async function typed(properties: Partial<LyraInput>, ...keys: Parameters<typeof sendKeys>[0][]) {
    const el = await fixture<LyraInput>(html`<lr-input label="Tag"></lr-input>`);
    Reflect.set(el, 'loadStagedKeypad', load);
    Object.assign(el, properties);
    if (state === 'failed') await el.updateComplete;
    const changes: string[] = [];
    el.addEventListener('lr-change', (event) => { changes.push(event.detail.value); });
    el.focus();
    for (const key of keys) await sendKeys(key);
    const input = el.shadowRoot!.querySelector('input')!;
    const caret = input.selectionStart;
    const shown = input.value;
    el.blur();
    return { value: el.value, shown, caret, changes };
  }

  it(`applies formatValue to each typed character while its code is ${state}`, async () => {
    expect(await typed(tagged, { type: '#42' })).to.deep.equal({ value: '42', shown: '#42', caret: 3, changes: ['42'] });
  });

  it(`keeps the caret in text that formatValue rewrites while its code is ${state}`, async () => {
    const formatValue = (value: string): string => value.toUpperCase();
    expect(await typed({ formatValue }, { type: 'ac' }, { press: 'ArrowLeft' }, { type: 'b' }))
      .to.deep.equal({ value: 'AbC', shown: 'ABC', caret: 2, changes: ['AbC'] });
  });

  it(`applies formatValue and parseValue around a mask while the code is ${state}`, async () => {
    expect(await typed({ ...tagged, mask: '999-999' }, { type: '#1234' })).to.include({ value: '1234', shown: '#1234' });
  });
}
