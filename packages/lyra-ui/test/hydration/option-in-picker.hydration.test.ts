import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';

type Field = HTMLElement & { open: boolean; updateComplete: Promise<unknown> };

for (const [name, template] of [
  ['lr-select', html`<lr-select label="L"><lr-option value="a" selected>A</lr-option><lr-option value="b"><span slot="start">1</span>B</lr-option></lr-select>`],
  ['lr-combobox', html`<lr-combobox label="L"><lr-option value="a" selected>A</lr-option><lr-option value="b"><span slot="start">1</span>B</lr-option></lr-combobox>`],
] as const) {
  // The fixture itself compares the hydrated tree of every option with a client render.
  it(`${name} adopts the server markup of its options and follows their text`, async () => {
    const field = await ssrFixture<Field>(template);
    const [plain, adorned] = [...field.querySelectorAll('lr-option')];
    const hidden = (option: Element) => option.shadowRoot!.querySelector<HTMLElement>('[part~="start"]')!.hidden;
    expect([hidden(plain!), hidden(adorned!)]).to.deep.equal([true, false]);
    field.open = true;
    await field.updateComplete;
    const [text] = [...plain!.childNodes].filter((node) => node.nodeType === 3 && node.nodeValue === 'A');
    text!.nodeValue = 'Changed';
    await waitUntil(() => field.shadowRoot!.querySelector('[part~="option"]')?.textContent?.trim() === 'Changed', 'the row');
  });
}
