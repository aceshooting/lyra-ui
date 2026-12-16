import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-select.js';
import '../../lr-option.js';

it('drops the closed popup offset inside a data-lr-motion="reduce" scope', async () => {
  const response = await fetch(new URL('../../../preferences.css', import.meta.url));
  const preferences = new CSSStyleSheet();
  preferences.replaceSync(await response.text());
  const previous = document.adoptedStyleSheets;
  document.adoptedStyleSheets = [...previous, preferences];
  try {
    const transformIn = async (scope: string): Promise<string> => {
      const wrapper = await fixture<HTMLElement>(html`<div data-lr-motion=${scope}><lr-select><lr-option value="a">A</lr-option></lr-select></div>`);
      const select = wrapper.querySelector('lr-select')!;
      await (select as unknown as { updateComplete: Promise<unknown> }).updateComplete;
      const listbox = select.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
      listbox.hidden = false;
      return getComputedStyle(listbox).transform;
    };
    expect(await transformIn('full'), 'the offset applies outside the scope').to.not.equal('none');
    expect(await transformIn('reduce')).to.equal('none');
  } finally {
    document.adoptedStyleSheets = previous;
  }
});
