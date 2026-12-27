import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import { projectCaretAfterFormat } from './input/input-mask.js';
import type { LyraInput } from './input/input.class.js';
import type { LyraRecurrenceInput } from './input/recurrence-input.class.js';
import type { LyraDateTimeInput } from './date-time-input/date-time-input.class.js';
import type { LyraTimeInput } from './input/time-input.class.js';
import type { LyraTextarea } from './textarea/textarea.class.js';
import '../lr-date-time-input.js';
import '../lr-input.js';
import '../lr-known-date.js';
import '../lr-model-select.js';
import '../lr-otp-input.js';
import '../lr-recurrence-input.js';
import '../lr-textarea.js';
import '../lr-voice-picker.js';

const nativeInput = (el: Element): HTMLInputElement => el.shadowRoot!.querySelector('input')!;

it('lr-otp-input commits a code whose composition ends without another input event', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-otp-input name="code" label="Code" length="4"></lr-otp-input></form>`);
  const el = form.firstElementChild as HTMLElement & { value: string };
  const input = nativeInput(el);
  const seen: string[] = [];
  for (const type of ['input', 'lr-input', 'lr-complete']) el.addEventListener(type, () => seen.push(type));
  input.value = '1234';
  input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, isComposing: true, data: '1234' }));
  expect(el.value).to.equal('');
  input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, composed: true, data: '1234' }));
  expect(el.value).to.equal('1234');
  expect(new FormData(form).get('code')).to.equal('1234');
  // Engines that do send one more event report the same edit, not a second one.
  input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: '1234' }));
  expect(seen).to.deep.equal(['input', 'lr-input', 'lr-complete']);
});

for (const init of [{ isComposing: true }, { keyCode: 229 }]) {
  it(`lr-known-date leaves keys of a composition alone (${Object.keys(init)[0]})`, async () => {
    const el = await fixture(html`<lr-known-date label="Born"></lr-known-date>`);
    const day = el.shadowRoot!.querySelectorAll<HTMLInputElement>('input')[1]!;
    await focusByKeyboard(day);
    for (const key of ['Backspace', 'ArrowLeft', 'ArrowRight']) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
      day.dispatchEvent(event);
      expect(event.defaultPrevented, key).to.equal(false);
      expect(el.shadowRoot!.activeElement === day, key).to.equal(true);
    }
  });
}

async function countEnterSubmits(form: HTMLFormElement, field: HTMLElement): Promise<number> {
  let submits = 0;
  form.addEventListener('submit', (event) => { event.preventDefault(); submits += 1; });
  await focusByKeyboard(field);
  await sendKeys({ press: 'Escape' });
  await sendKeys({ press: 'Enter' });
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  return submits;
}

for (const field of ['date', 'time'] as const) {
  it(`lr-date-time-input submits its form on Enter in the ${field} editor`, async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <lr-date-time-input name="when" label="When" value="2026-01-15T09:30"></lr-date-time-input><button>Go</button></form>`);
    const el = form.firstElementChild as LyraDateTimeInput;
    await el.updateComplete;
    const editor = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>(`[part="${field}"]`)!;
    await editor.updateComplete;
    const target = editor.shadowRoot!.querySelector<HTMLElement>(field === 'date' ? 'input' : '[data-segment]')!;
    expect(await countEnterSubmits(form, target)).to.equal(1);
  });
}

it('lr-date-time-input keeps Enter for its buttons and while readonly', async () => {
  const form = await fixture<HTMLFormElement>(html`<form>
    <lr-date-time-input label="When" readonly value="2026-01-15T09:30"></lr-date-time-input><button>Go</button></form>`);
  const el = form.firstElementChild as LyraDateTimeInput;
  await el.updateComplete;
  expect(await countEnterSubmits(form, nativeInput(el.shadowRoot!.querySelector('[part="date"]')!))).to.equal(0);
});

for (const name of ['model-select', 'voice-picker']) {
  it(`lr-${name} submits its form on Enter in the closed free-text field`, async () => {
    const form = await fixture<HTMLFormElement>(`<form><lr-${name} name="m" label="M" allow-custom value="own"></lr-${name}><button>Go</button></form>`);
    const el = form.firstElementChild as HTMLElement & { updateComplete: Promise<unknown> };
    await el.updateComplete;
    expect(await countEnterSubmits(form, nativeInput(el))).to.equal(1);
  });
}

for (const [name, answer] of [
  ['lr-input', 'write'], ['lr-input', 'reset'], ['lr-textarea', 'write'], ['lr-textarea', 'reset'],
] as const) {
  it(`${name}: a value set by an lr-input-settled listener (${answer}) is not announced as a user change`, async () => {
    const form = await fixture<HTMLFormElement>(`<form><${name} label="X" debounce="5000"></${name}></form>`);
    const el = form.firstElementChild as LyraInput | LyraTextarea;
    await el.updateComplete;
    const native = el.shadowRoot!.querySelector<HTMLInputElement>('input, textarea')!;
    const seen: string[] = [];
    for (const type of ['lr-change-request', 'change', 'lr-change']) el.addEventListener(type, () => seen.push(type));
    el.addEventListener('lr-input-settled', () => {
      if (answer === 'write') el.value = 'B';
      else form.reset();
    });
    native.value = 'A';
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    native.dispatchEvent(new Event('change', { bubbles: true }));
    expect(seen).to.deep.equal([]);
    expect(el.value).to.equal(answer === 'write' ? 'B' : '');
  });
}

it('lr-recurrence-input: value and valid of lr-change describe the same expression', async () => {
  const el = await fixture<LyraRecurrenceInput>(html`<lr-recurrence-input label="Runs"></lr-recurrence-input>`);
  const details: unknown[] = [];
  el.addEventListener('change', () => { el.value = '0 9 * * *'; });
  el.addEventListener('lr-change', (event) => { details.push(event.detail); });
  const input = nativeInput(el);
  input.value = '99 9 * * *';
  input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(details).to.deep.equal([{ value: '99 9 * * *', valid: false }]);
  expect(el.value).to.equal('0 9 * * *');
});

it('places the caret after a long formatted paste without parsing every prefix', () => {
  const text = 'a'.repeat(1024);
  let characters = 0;
  const caret = projectCaretAfterFormat(text, text.length, text.toUpperCase(), (sample) => {
    characters += sample.length;
    return sample.toLowerCase();
  });
  expect(caret).to.equal(1024);
  expect(characters).to.be.lessThan(4 * 1024);
  // Text after the last typed character stays behind the caret.
  const digits = (sample: string): string => sample.replace(/\D/g, '');
  expect(projectCaretAfterFormat('12', 2, '12 USD', digits)).to.equal(2);
});

it('lr-textarea measures an edit once with resize="auto"', async () => {
  const el = await fixture<LyraTextarea>(html`<lr-textarea label="Notes" resize="auto"></lr-textarea>`);
  await el.updateComplete;
  const native = el.shadowRoot!.querySelector('textarea')!;
  let measured = 0;
  const { get } = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight')!;
  Object.defineProperty(native, 'scrollHeight', { configurable: true, get() { measured += 1; return get!.call(native) as number; } });
  const edit = async (): Promise<number> => {
    measured = 0;
    native.value += 'one\n';
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    const once = measured;
    await el.updateComplete;
    expect(once).to.be.greaterThan(0);
    return measured - once;
  };
  expect(await edit()).to.equal(0);
  measured = 0;
  el.value = 'a\nb\nc\nd\ne\nf';
  await el.updateComplete;
  expect(measured).to.be.greaterThan(0);
});

it('lr-date-time-input offers the minutes of its own step grid', async () => {
  const el = await fixture<LyraDateTimeInput>(html`<lr-date-time-input label="When" min="2026-05-01T09:30" step="3600"
    value="2026-05-02T10:30"></lr-date-time-input>`);
  const time = el.shadowRoot!.querySelector<LyraTimeInput>('[part="time"]')!;
  await time.updateComplete;
  expect(el.checkValidity()).to.equal(true);
  expect(time.checkValidity()).to.equal(true);
  await time.show();
  await waitUntil(() => time.shadowRoot!.querySelector('[data-column="minute"], [part~="column"]') !== null);
  const labels = [...time.shadowRoot!.querySelectorAll('[role="option"]')].map((option) => option.textContent!.trim());
  expect(labels).to.include('30');
  expect(labels).not.to.include('00');
  el.step = 60;
  await el.updateComplete;
  await time.updateComplete;
  expect(time.checkValidity()).to.equal(true);
});
