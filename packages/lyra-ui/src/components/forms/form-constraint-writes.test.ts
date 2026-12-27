import { expect, fixture } from '@open-wc/testing';
import '../lr-chat-composer.js';
import '../lr-code-editor.js';
import '../lr-date-time-input.js';
import '../lr-duration-input.js';
import '../lr-editable.js';
import '../lr-input.js';
import '../lr-key-value-input.js';
import '../lr-markdown-editor.js';
import '../lr-number-input.js';
import '../lr-otp-input.js';
import '../lr-rating.js';
import '../lr-search-query-input.js';
import '../lr-textarea.js';
import '../lr-time-input.js';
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
  ['duration-input', 'PT5M', 'min', 99_999_999],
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
