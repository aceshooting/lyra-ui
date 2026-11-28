import { expect, fixture, html } from '@open-wc/testing';
import type { LyraAlert } from '../../lr-alert.js';
import '../../lr-alert.js';
import { contrastRatio, resolvedColorToken, toRgba } from '../../../../test/color-contrast.js';

const iconSquare = () => html`<span slot="icon" style="display:block;inline-size:16px;block-size:16px;background:currentColor"></span>`;

describe('lr-alert neutral variant palette', () => {
  const appearances = ['filled-outlined', 'filled', 'outlined', 'accent', 'plain'] as const;

  for (const mode of ['lr-light', 'lr-dark'] as const) {
    it(`keeps neutral text, icon and accent fill off the brand colour with readable text (${mode})`, async () => {
      const wrapper = await fixture(html`
        <div class=${mode}>
          <lr-alert open variant="neutral">${iconSquare()}Neutral note</lr-alert>
          <lr-alert open variant="success" appearance="outlined">${iconSquare()}Success note</lr-alert>
        </div>
      `);
      const [neutral, success] = Array.from(wrapper.querySelectorAll('lr-alert')) as LyraAlert[];
      const brand = toRgba(resolvedColorToken(wrapper, '--lr-color-brand-fill-loud')).join();
      const surface = resolvedColorToken(wrapper, '--lr-color-surface');
      for (const appearance of appearances) {
        neutral!.appearance = appearance;
        await neutral!.updateComplete;
        const base = getComputedStyle(neutral!.shadowRoot!.querySelector('[part="base"]')!);
        const icon = getComputedStyle(neutral!.shadowRoot!.querySelector('[part="icon"]')!);
        const label = `${mode} ${appearance}`;
        expect(toRgba(base.color).join(), `${label} text`).to.not.equal(brand);
        expect(toRgba(icon.color).join(), `${label} icon`).to.not.equal(brand);
        expect(toRgba(base.backgroundColor).join(), `${label} fill`).to.not.equal(brand);
        const background = toRgba(base.backgroundColor)[3] === 0 ? surface : base.backgroundColor;
        expect(contrastRatio(base.color, background), `${label} contrast`).to.be.at.least(4.5);
      }
      // Every other variant still paints from its own loud fill.
      const successLoud = resolvedColorToken(wrapper, '--lr-color-success-fill-loud');
      expect(getComputedStyle(success!.shadowRoot!.querySelector('[part="base"]')!).color).to.equal(successLoud);
      expect(getComputedStyle(success!.shadowRoot!.querySelector('[part="icon"]')!).color).to.equal(successLoud);
    });
  }
});

for (const dir of ['ltr', 'rtl'] as const) {
  it(`centres a one-line alert message on the close control and top-aligns a wrapped one (${dir})`, async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${dir} style="inline-size: 320px">
        <lr-alert open closable>${iconSquare()}<span class="msg">Saved</span></lr-alert>
        <lr-alert open closable>${iconSquare()}<span class="msg">${'A long alert message that wraps onto several lines of text. '.repeat(3)}</span></lr-alert>
        <lr-alert open>${iconSquare()}<span class="msg">Saved</span></lr-alert>
      </div>
    `);
    const [single, multi, bare] = Array.from(wrapper.querySelectorAll('lr-alert')) as LyraAlert[];
    const centre = (rect: DOMRect): number => rect.top + rect.height / 2;
    const rects = (el: LyraAlert) => ({
      text: el.querySelector('.msg')!.getBoundingClientRect(),
      icon: el.querySelector('[slot="icon"]')!.getBoundingClientRect(),
      close: el.shadowRoot!.querySelector('[part~="close-button"]')?.getBoundingClientRect(),
      base: el.shadowRoot!.querySelector('[part="base"]')!.getBoundingClientRect(),
    });
    const one = rects(single!);
    expect(Math.abs(centre(one.text) - centre(one.close!)), 'text on the close centre').to.be.at.most(1);
    expect(Math.abs(centre(one.icon) - centre(one.close!)), 'icon on the close centre').to.be.at.most(1);
    const many = rects(multi!);
    expect(many.text.height, 'the long message wraps').to.be.greaterThan(many.close!.height * 1.5);
    expect(Math.abs(centre(many.icon) - centre(many.close!)), 'icon stays on the first line band').to.be.at.most(1);
    expect(many.text.top, 'wrapped text starts at the row top').to.be.at.most(many.close!.top + many.close!.height / 2);
    // Without a close control the row keeps its pre-existing top-aligned layout.
    const plain = rects(bare!);
    expect(plain.base.height, 'unclosable row is no taller than a closable one').to.be.at.most(one.base.height);
  });
}
