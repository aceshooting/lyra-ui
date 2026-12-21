import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { TemplateResult } from 'lit';
import { expectLocaleFallback } from '../../../test/expected-locale-fallbacks.js';
import { adapter } from '../../../test/phone-input-fixtures.js';
import { resetMouse, sendMouse } from '../../../test/wtr-mouse.js';
import '../lr-input.js';
import '../lr-textarea.js';
import '../lr-number-input.js';
import '../lr-duration-input.js';
import '../lr-time-input.js';
import '../lr-phone-input.js';
import '../lr-date-input.js';
import '../lr-date-time-input.js';
import '../lr-known-date.js';
import '../lr-combobox.js';
import '../lr-option.js';
import '../lr-color-picker.js';
import '../lr-otp-input.js';
import '../lr-code-editor.js';
import '../lr-markdown-editor.js';
import '../lr-token-input.js';
import '../lr-prompt-input.js';

interface Control extends HTMLElement { value: unknown; updateComplete: Promise<boolean> }

/** Every text a field, and the fields it composes, currently show. */
function shown(host: Element): string {
  return [...host.shadowRoot!.querySelectorAll<HTMLElement>('*')].map((node) =>
    node instanceof HTMLInputElement ? node.value
      : node.hasAttribute('data-segment') ? node.textContent!.trim()
        : node.shadowRoot && node.localName.endsWith('-input') ? shown(node) : '').join(' ').trim();
}

/** Types the keys one by one and returns the value, optionally writing every reported value back. */
async function typed(template: TemplateResult, keys: readonly string[], writeBack: boolean): Promise<unknown> {
  const el = await fixture<Control>(template);
  await el.updateComplete;
  // A framework writes the value it was just handed from the render its listener scheduled.
  if (writeBack) {
    el.addEventListener('input', () => {
      const echo = el.value;
      void Promise.resolve().then(() => { el.value = echo; });
    });
  }
  el.focus();
  await waitUntil(() => el.matches(':focus-within'));
  for (const key of keys) {
    await sendKeys(key.length === 1 ? { type: key } : { press: key });
    await el.updateComplete;
  }
  el.blur();
  await el.updateComplete;
  const value = el.value;
  el.remove();
  return value;
}

describe('typing into a control whose host writes every value back', () => {
  const cases: readonly (readonly [string, () => TemplateResult, readonly string[]])[] = [
    ['lr-input', () => html`<lr-input label="A"></lr-input>`, [...'a b c']],
    ['lr-input type=number', () => html`<lr-input type="number" step="any" label="A"></lr-input>`, [...'1.05']],
    ['lr-textarea', () => html`<lr-textarea label="A"></lr-textarea>`, [...'a b']],
    ['lr-number-input', () => html`<lr-number-input step="any" label="A"></lr-number-input>`, [...'1.05']],
    ['lr-number-input localized', () => html`<lr-number-input localized locale="de" step="any" label="A"></lr-number-input>`, [...'1,05']],
    ['lr-number-input decimal-separator=any', () => html`<lr-number-input decimal-separator="any" step="any" label="A"></lr-number-input>`, [...'1.05']],
    ['lr-duration-input', () => html`<lr-duration-input label="A"></lr-duration-input>`, [...'1:30']],
    ['lr-time-input', () => html`<lr-time-input hour-format="24" value="00:00" label="A"></lr-time-input>`, [...'1230']],
    ['lr-phone-input', () => html`<lr-phone-input default-country="LU" .adapter=${adapter} label="A"></lr-phone-input>`, [...'621123456']],
    ['lr-date-input', () => html`<lr-date-input locale="en-US" label="A"></lr-date-input>`, [...'12/31/2025', 'Tab']],
    ['lr-date-time-input', () => html`<lr-date-time-input locale="en-GB" label="A"></lr-date-time-input>`, [...'31/12/2025', 'Tab', 'Tab', ...'1230']],
    ['lr-known-date', () => html`<lr-known-date locale="en-GB" label="A"></lr-known-date>`, [...'27032007']],
    ['lr-combobox', () => html`<lr-combobox label="A"><lr-option value="a">Apple</lr-option><lr-option value="b">Banana</lr-option></lr-combobox>`, [...'ban', 'ArrowDown', 'Enter']],
    ['lr-otp-input', () => html`<lr-otp-input length="6" label="A"></lr-otp-input>`, [...'123456']],
    ['lr-code-editor', () => html`<lr-code-editor label="A"></lr-code-editor>`, [...'a b']],
    ['lr-markdown-editor', () => html`<lr-markdown-editor label="A"></lr-markdown-editor>`, [...'a b']],
    ['lr-token-input', () => html`<lr-token-input label="A"></lr-token-input>`, [...'ab', 'Enter', ...'cd', 'Enter']],
    ['lr-prompt-input', () => html`<lr-prompt-input label="A"></lr-prompt-input>`, [...'a b']],
  ];
  beforeEach(() => { expectLocaleFallback('de', ['fieldRequired', 'valueInvalid', 'numberInputDecrease', 'numberInputIncrease']); });
  for (const [name, template, keys] of cases) {
    it(`gives ${name} the same value`, async () => {
      const plain = JSON.stringify(await typed(template(), keys, false));
      expect(plain).not.to.be.oneOf(['""', 'null', '[]']);
      expect(JSON.stringify(await typed(template(), keys, true))).to.equal(plain);
    });
  }

  const unfinished: readonly (readonly [string, () => TemplateResult, string])[] = [
    ['lr-number-input', () => html`<lr-number-input localized label="A"></lr-number-input>`, 'abc'],
    ['lr-duration-input', () => html`<lr-duration-input label="A"></lr-duration-input>`, '1:'],
    ['lr-time-input', () => html`<lr-time-input hour-format="24" label="A"></lr-time-input>`, '1'],
    ['lr-phone-input', () => html`<lr-phone-input default-country="LU" .adapter=${adapter} label="A"></lr-phone-input>`, '62'],
    ['lr-date-input', () => html`<lr-date-input locale="en-US" label="A"></lr-date-input>`, '12/3'],
    ['lr-date-time-input', () => html`<lr-date-time-input locale="en-US" label="A"></lr-date-time-input>`, '12/3'],
    ['lr-known-date', () => html`<lr-known-date locale="en-GB" label="A"></lr-known-date>`, '3'],
  ];
  for (const [name, template, keys] of unfinished) {
    it(`keeps unfinished ${name} text until a reset, or a write after focus left`, async () => {
      const form = await fixture<HTMLFormElement>(html`<form>${template()}</form>`);
      const el = form.firstElementChild as Control;
      await el.updateComplete;
      await waitUntil(() => el.shadowRoot!.querySelector('*') !== null);
      const blank = shown(el);
      const type = async (): Promise<string> => {
        el.focus();
        await waitUntil(() => el.matches(':focus-within'));
        await sendKeys({ type: keys });
        await el.updateComplete;
        expect(shown(el)).not.to.equal(blank);
        return shown(el);
      };
      const text = await type();
      el.value = el.value;
      await el.updateComplete;
      expect(shown(el), 'a write-back leaves the text').to.equal(text);
      form.reset();
      await waitUntil(() => shown(el) === blank, `a reset still shows ${shown(el)}`);
      await type();
      el.blur();
      el.value = el.value;
      await waitUntil(() => shown(el) === blank, `a write after blur still shows ${shown(el)}`);
    });
  }

  it('lets a color drag and a held key run to their commit', async () => {
    const events = async (writeBack: boolean): Promise<string[]> => {
      const el = await fixture<Control>(html`<lr-color-picker inline label="A" value="#ff0000"></lr-color-picker>`);
      const seen: string[] = [];
      for (const type of ['input', 'change']) {
        el.addEventListener(type, () => {
          seen.push(`${type} ${String(el.value)}`);
          if (writeBack) el.value = el.value;
        });
      }
      const slider = el.shadowRoot!.querySelector<HTMLElement>('[part~="hue-slider"]')!;
      const box = slider.getBoundingClientRect();
      const move = (ratio: number): Promise<void> =>
        sendMouse({ type: 'move', position: [box.left + box.width * ratio, box.top + box.height / 2] });
      try {
        await move(0.2);
        await sendMouse({ type: 'down' });
        await move(0.5);
        await move(0.8);
        await sendMouse({ type: 'up' });
      } finally {
        await resetMouse();
      }
      slider.querySelector<HTMLElement>('[role="slider"]')!.focus();
      await sendKeys({ press: 'ArrowRight' });
      el.remove();
      return seen;
    };
    const plain = await events(false);
    expect(plain.filter((entry) => entry.startsWith('change'))).to.have.length(2);
    expect(await events(true)).to.deep.equal(plain);
  });

  it('hands a prompt listener the typed text and keeps what it writes instead', async () => {
    const el = await fixture<Control>(html`<lr-prompt-input label="A"></lr-prompt-input>`);
    const read: unknown[] = [];
    el.addEventListener('input', () => {
      read.push(el.value);
      if (el.value === 'ab') el.value = 'AB';
    });
    el.focus();
    await waitUntil(() => el.matches(':focus-within'));
    await sendKeys({ type: 'ab' });
    await el.updateComplete;
    expect(read).to.deep.equal(['a', 'ab']);
    expect(el.value).to.equal('AB');
  });
});
