import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-input.js';
import type { LyraInput } from '../../lr-input.js';
import { restoreLyraLocaleAfterEach } from '../../../../test/active-locale.js';

restoreLyraLocaleAfterEach();
const native = (el: LyraInput): HTMLInputElement => el.shadowRoot!.querySelector('input')!;
const digits = (text: string): string => text.replace(/\D/g, '');

async function type(el: LyraInput, text: string): Promise<void> {
  el.focus();
  await sendKeys({ type: text });
  await el.updateComplete;
}

describe('lr-input formatting adapters while typing', () => {
  it('removes a rejected character from the field although the value did not change', async () => {
    const el = await fixture<LyraInput>(html`<lr-input label="Code" .parseValue=${digits} .formatValue=${(value: string) => value}></lr-input>`);
    await type(el, '12');
    expect([el.value, native(el).value]).to.deep.equal(['12', '12']);
    await type(el, 'x');
    expect([el.value, native(el).value]).to.deep.equal(['12', '12']);
    await type(el, '3');
    expect([el.value, native(el).value, native(el).selectionStart]).to.deep.equal(['123', '123', 3]);
  });

  it('stops a pending settled event when debouncing is switched off', async () => {
    const delay = 60_000;
    const armed: (() => void)[] = [];
    const native = window.setTimeout;
    // Each real key press is a round trip to the test runner, which can outlast a short debounce. So the
    // debounce is a long one, and its recorded callback runs here when both keys are in.
    window.setTimeout = ((handler: () => void, timeout?: number) => {
      if (timeout === delay) armed.push(handler);
      return native.call(window, handler, timeout);
    }) as typeof window.setTimeout;
    try {
      const el = await fixture<LyraInput>(html`<lr-input label="Find" debounce=${delay}></lr-input>`);
      const settled: string[] = [];
      el.addEventListener('lr-input-settled', (event) => settled.push((event as CustomEvent<{ value: string }>).detail.value));
      await type(el, 'a');
      expect(armed.length, 'the first key waits').to.equal(1);
      el.debounce = 0;
      await type(el, 'b');
      expect(armed.length, 'the second key does not wait').to.equal(1);
      armed[0]!();
      expect(settled).to.deep.equal([]);
      expect(el.value).to.equal('ab');
    } finally {
      window.setTimeout = native;
    }
  });

  for (const text of ['#42', '42']) it(`shows and reads a prefix, as the guide does it, when ${text} is typed`, async () => {
    const formatValue = (value: string): string => (value ? `#${value}` : '');
    const parseValue = (shown: string): string => shown.replace(/^#/, '');
    const el = await fixture<LyraInput>(html`<lr-input label="Tag" .formatValue=${formatValue} .parseValue=${parseValue}></lr-input>`);
    await type(el, text);
    expect([el.value, native(el).value, native(el).selectionStart]).to.deep.equal(['42', '#42', 3]);
  });

  it('still explains an unparsable number, even when every override is blank', async () => {
    const el = await fixture<LyraInput>(html`<lr-input label="Count" type="number"></lr-input>`);
    await type(el, '1e');
    expect(el.checkValidity()).to.equal(false);
    expect(el.validationMessage.trim()).to.not.equal('');
    el.strings = { valueInvalid: ' ' };
    await el.updateComplete;
    expect(el.validationMessage.trim()).to.not.equal('');
  });
});
