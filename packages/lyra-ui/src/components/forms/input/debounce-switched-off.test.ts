import { aTimeout, expect, fixture, waitUntil } from '@open-wc/testing';
import { html, unsafeStatic } from 'lit/static-html.js';
import '../../lr-input.js';
import '../../lr-native-time-input.js';
import '../../lr-number-input.js';
import '../../lr-textarea.js';

type Field = HTMLElement & { debounce?: number | undefined; updateComplete: Promise<boolean> };
const fields = { 'lr-input': 'text', 'lr-number-input': '5', 'lr-native-time-input': '10:30', 'lr-textarea': 'text' };
const DEBOUNCE = 40;

for (const [tag, text] of Object.entries(fields)) describe(`${tag} with a pending lr-input-settled`, () => {
  /** Everything up to the first wait of a test is one task, so no timer can run in between. */
  async function edited(): Promise<{ el: Field; native: HTMLInputElement; settled: string[] }> {
    const el = await fixture<Field>(html`<${unsafeStatic(tag)} aria-label="Field" debounce=${DEBOUNCE}></${unsafeStatic(tag)}>`);
    const settled: string[] = [];
    el.addEventListener('lr-input-settled', (event) => settled.push((event as CustomEvent<{ value: string }>).detail.value));
    const native = el.shadowRoot!.querySelector<HTMLInputElement>('input, textarea')!;
    native.focus();
    native.value = text;
    native.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    return { el, native, settled };
  }

  for (const off of [0, undefined, Number.NaN]) it(`drops it when debounce becomes ${off}`, async () => {
    const { el, settled } = await edited();
    el.debounce = off;
    // wait-reason: the event must stay out past the debounce window
    await aTimeout(DEBOUNCE * 2.5);
    expect(settled).to.deep.equal([]);
  });

  it('does not report it when the field is left right after the switch', async () => {
    const { el, native, settled } = await edited();
    el.debounce = 0;
    native.blur();
    expect(settled).to.deep.equal([]);
  });

  it('does not bring it back when debounce is switched on again', async () => {
    const { el, settled } = await edited();
    el.debounce = 0;
    await el.updateComplete;
    el.debounce = DEBOUNCE;
    // wait-reason: the event must stay out past the debounce window
    await aTimeout(DEBOUNCE * 2.5);
    expect(settled).to.deep.equal([]);
  });

  it('keeps it when debounce only changes to another delay', async () => {
    const { el, settled } = await edited();
    el.debounce = DEBOUNCE / 2;
    await waitUntil(() => settled.length > 0, 'the pending edit settles');
    expect(settled).to.deep.equal([text]);
  });
});
