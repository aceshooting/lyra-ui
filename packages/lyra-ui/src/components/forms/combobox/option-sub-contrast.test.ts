import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { contrastRatio, toRgba } from '../../../../test/color-contrast.js';
import '../../lr-combobox.js';
import '../../lr-select.js';
import '../../lr-option.js';

const over = (foreground: string, background: string): string => {
  const a = toRgba(foreground);
  const b = toRgba(background);
  return `rgb(${a.slice(0, 3).map((value, i) => (value * a[3]) / 255 + b[i]! * (1 - a[3] / 255)).join(' ')})`;
};

// Glass surfaces already strengthen quiet text; solid ones paint the plain palette pair.
describe('the second line of a highlighted option on a solid surface', () => {
  let previous: CSSStyleSheet[];
  before(async () => {
    previous = document.adoptedStyleSheets;
    const response = await fetch(new URL('../../../theme.css', import.meta.url));
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(await response.text());
    document.adoptedStyleSheets = [...previous, sheet];
  });
  after(() => { document.adoptedStyleSheets = previous; });

  for (const tag of ['lr-select', 'lr-combobox'] as const) {
    for (const mode of ['light', 'dark']) {
      it(`has readable contrast in ${tag} (${mode})`, async () => {
        const options = html`<lr-option value="a" sub="Second line">Alpha</lr-option>`;
        const wrap = await fixture<HTMLElement>(html`<div data-lr-mode=${mode} data-lr-surface="solid" style="background: var(--lr-color-surface)">
          ${tag === 'lr-select' ? html`<lr-select label="Pick">${options}</lr-select>` : html`<lr-combobox label="Pick">${options}</lr-combobox>`}
        </div>`);
        const el = wrap.querySelector<HTMLElementTagNameMap['lr-select'] | HTMLElementTagNameMap['lr-combobox']>(tag)!;
        await el.show();
        await nextFrame();
        const root = el.shadowRoot!;
        const option = root.querySelector<HTMLElement>('[part="option"]')!;
        option.style.transition = 'none';
        option.setAttribute('data-active', '');
        const surface = over(getComputedStyle(root.querySelector('[part="listbox"]')!).backgroundColor, getComputedStyle(wrap).backgroundColor);
        const fill = over(getComputedStyle(option).backgroundColor, surface);
        const text = getComputedStyle(option.querySelector('[part="option-sub"]')!).color;
        expect(contrastRatio(text, fill), `${text} on ${fill}`).to.be.at.least(4.5);
      });
    }
  }
});
