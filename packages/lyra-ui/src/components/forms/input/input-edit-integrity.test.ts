import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-input.js';
import '../../lr-number-input.js';
import '../../lr-native-time-input.js';
import '../../lr-recurrence-input.js';
import type { LyraInput } from './input.class.js';
import type { LyraNumberInput } from './number-input.class.js';

const part = (el: Element, name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;

async function touch(el: LyraInput): Promise<void> {
  await focusByKeyboard(el.input!);
  el.blur();
  await el.updateComplete;
}

describe('lr-input invalid presentation', () => {
  it('re-syncs aria-invalid and data-invalid when a constraint tightens after interaction', async () => {
    const el = await fixture<LyraInput>(html`<lr-input label="Code" value="ab"></lr-input>`);
    await touch(el);
    expect(el.input!.getAttribute('aria-invalid')).to.equal('false');
    el.minlength = 3;
    await el.updateComplete;
    expect(el.validity.tooShort).to.equal(true);
    expect(el.input!.getAttribute('aria-invalid')).to.equal('true');
    expect(el.hasAttribute('data-invalid')).to.equal(true);
    el.minlength = undefined;
    await el.updateComplete;
    expect(el.input!.getAttribute('aria-invalid')).to.equal('false');
    expect(el.hasAttribute('data-invalid')).to.equal(false);
  });

  it('re-syncs the invalid presentation when the matched field edits out of band', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-input id="secret" label="Password" value="alpha"></lr-input>
      <lr-input id="confirm" label="Confirm" match="secret" value="alpha"></lr-input>
    </div>`);
    const source = wrapper.querySelector<LyraInput>('#secret')!;
    const confirm = wrapper.querySelector<LyraInput>('#confirm')!;
    await touch(confirm);
    expect(confirm.input!.getAttribute('aria-invalid')).to.equal('false');
    source.input!.value = 'beta';
    source.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await confirm.updateComplete;
    expect(confirm.validity.customError).to.equal(true);
    expect(confirm.input!.getAttribute('aria-invalid')).to.equal('true');
    expect(confirm.hasAttribute('data-invalid')).to.equal(true);
  });

  it('publishes :state(blank) for an initially empty field of every shared-input tag', async () => {
    for (const tag of ['lr-input', 'lr-number-input', 'lr-native-time-input', 'lr-recurrence-input']) {
      const el = await fixture<LyraInput>(`<${tag} label="Value"></${tag}>`);
      expect(el.matches(':state(blank)'), tag).to.equal(true);
      el.value = tag === 'lr-native-time-input' ? '09:00' : tag === 'lr-recurrence-input' ? '0 9 * * *' : '5';
      expect(el.matches(':state(blank)'), tag).to.equal(false);
    }
  });
});

describe('lr-input edit ownership', () => {
  it('keeps focus where an lr-input listener moved it during a clear', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-input clearable label="Query" value="abc"></lr-input>
      <button type="button">Elsewhere</button></div>`);
    const el = wrapper.querySelector<LyraInput>('lr-input')!;
    const other = wrapper.querySelector('button')!;
    el.addEventListener('lr-input', () => other.focus(), { once: true });
    part(el, 'clear-button').click();
    expect(el.value).to.equal('');
    expect(document.activeElement === other).to.equal(true);
  });

  it('does not refocus a field that an lr-input listener disabled during the clear', async () => {
    const el = await fixture<LyraInput>(html`<lr-input clearable label="Query" value="abc"></lr-input>`);
    el.addEventListener('lr-input', () => { el.disabled = true; }, { once: true });
    part(el, 'clear-button').click();
    expect(el.shadowRoot!.activeElement === el.input).to.equal(false);
  });

  it('ignores a password toggle activated in the task that disabled the field', async () => {
    const el = await fixture<LyraInput>(html`<lr-input type="password" password-toggle label="Secret"></lr-input>`);
    el.disabled = true;
    part(el, 'password-toggle').click();
    expect(el.passwordVisible).to.equal(false);
  });

  it('does not count an ancestor fieldset force-blur as the user leaving the field', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><fieldset><lr-input label="Name" required></lr-input></fieldset></form>`);
    const el = form.querySelector('lr-input')!;
    const fieldset = form.querySelector('fieldset')!;
    await focusByKeyboard(el.input!);
    // Chromium force-blurs the focused field here; Firefox and WebKit keep focus, which never
    // marks it either.
    fieldset.disabled = true;
    await el.updateComplete;
    fieldset.disabled = false;
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)')).to.equal(false);
    expect(el.hasAttribute('data-invalid')).to.equal(false);
    expect(el.input!.getAttribute('aria-invalid')).to.equal('false');
  });
});

describe('lr-input native value views and identifiers', () => {
  it('reads and writes valueAsDate/valueAsNumber against a type changed in the same task', async () => {
    const el = await fixture<LyraInput>(html`<lr-input label="When"></lr-input>`);
    el.type = 'date';
    el.value = '2026-03-09';
    expect(el.valueAsDate?.toISOString()).to.equal('2026-03-09T00:00:00.000Z');
    el.valueAsDate = new Date(Date.UTC(2026, 0, 2));
    expect(el.value).to.equal('2026-01-02');
    el.type = 'number';
    el.value = '42';
    expect(el.valueAsNumber).to.equal(42);
    el.valueAsNumber = 7;
    expect(el.value).to.equal('7');
    el.type = 'text';
    await el.updateComplete;
    expect(el.input!.type).to.equal('text');
    expect(el.valueAsDate).to.equal(null);
    expect(Number.isNaN(el.valueAsNumber)).to.equal(true);
  });

  it('never gives the native input an id that an internal description already uses', async () => {
    for (const id of ['input-hint', 'input-error', 'input-required']) {
      const el = await fixture<LyraInput>(html`<lr-input id=${id} label="Name" hint="Help" error-text="Oops" required></lr-input>`);
      expect(el.input!.id, id).to.equal('input');
      expect(el.shadowRoot!.querySelectorAll(`#${id}`).length, id).to.equal(1);
      expect(el.shadowRoot!.querySelector('label')!.htmlFor, id).to.equal('input');
    }
    const plain = await fixture<LyraInput>(html`<lr-input id="email" label="Email"></lr-input>`);
    expect(plain.input!.id).to.equal('email');
  });

  it('schedules the settle debounce on the realm of the document the field was adopted into', async () => {
    const el = await fixture<LyraInput>(html`<lr-input debounce="20" label="Query"></lr-input>`);
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameWindow = frame.contentWindow;
    const frameDocument = frame.contentDocument;
    if (!frameWindow || !frameDocument) throw new Error('Expected iframe document');
    const original: Window['setTimeout'] = frameWindow.setTimeout;
    let scheduled = 0;
    try {
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      frameWindow.setTimeout = ((...args: Parameters<Window['setTimeout']>) => {
        scheduled++;
        return original.apply(frameWindow, args);
      }) as Window['setTimeout'];
      const settled: string[] = [];
      el.addEventListener('lr-input-settled', event => settled.push(event.detail.value));
      el.input!.value = 'x';
      el.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      expect(scheduled).to.be.at.least(1);
      await waitUntil(() => settled.length === 1);
      expect(settled).to.deep.equal(['x']);
    } finally {
      frameWindow.setTimeout = original;
      document.adoptNode(el);
      el.remove();
      frame.remove();
    }
  });
});

describe('lr-input keypad naming and limits', () => {
  const key = (el: Element, text: string) => Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="keypad-key"]'))
    .find(button => button.textContent?.trim() === text)!;

  it('names the keypad group from normalized label sources, falling back to the placeholder', async () => {
    const labelled = await fixture<LyraInput>(html`<lr-input keypad aria-label="   " label="Tax ID"></lr-input>`);
    expect(part(labelled, 'keypad').getAttribute('aria-label')).to.equal('Tax ID');
    const placeholder = await fixture<LyraInput>(html`<lr-input keypad label="  " placeholder="Code"></lr-input>`);
    expect(part(placeholder, 'keypad').getAttribute('aria-label')).to.equal('Code');
    const numeric = await fixture<LyraNumberInput>(html`<lr-number-input keypad aria-label="  " label="Amount"></lr-number-input>`);
    expect(part(numeric, 'keypad').getAttribute('aria-label')).to.equal('Amount');
  });

  it('treats a negative maxlength as no limit for keypad digits, like the native input', async () => {
    const el = await fixture<LyraInput>(html`<lr-input keypad label="ID" maxlength="-1"></lr-input>`);
    key(el, '5').click();
    key(el, '6').click();
    expect(el.value).to.equal('56');
  });
});

describe('lr-input disabled action paint', () => {
  it('paints a clear button disabled by readonly as unavailable without double-dimming a disabled host', async () => {
    const readonly = await fixture<LyraInput>(html`<lr-input readonly clearable value="x" label="Query"></lr-input>`);
    const clear = getComputedStyle(part(readonly, 'clear-button'));
    expect(clear.cursor).to.equal('not-allowed');
    expect(Number(clear.opacity)).to.be.lessThan(1);
    const editable = await fixture<LyraInput>(html`<lr-input clearable value="x" label="Query"></lr-input>`);
    expect(getComputedStyle(part(editable, 'clear-button')).cursor).to.equal('pointer');
    expect(getComputedStyle(part(editable, 'clear-button')).opacity).to.equal('1');
    const disabled = await fixture<LyraInput>(html`<lr-input disabled clearable value="x" label="Query"></lr-input>`);
    expect(getComputedStyle(part(disabled, 'clear-button')).opacity).to.equal('1');
  });
});
