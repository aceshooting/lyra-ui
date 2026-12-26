import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-locale-picker.js';
import type { LyraLocalePicker } from '../../lr-locale-picker.js';
import { setFlagUrlResolver } from '../../media/flag/flag.class.js';
import { contrastRatio, toRgba } from '../../../../test/color-contrast.js';

const TEST_FLAG_SRC = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"%3E%3C/svg%3E';
setFlagUrlResolver(async () => TEST_FLAG_SRC);

const composite = (foreground: string, background: string): string => {
  const a = toRgba(foreground);
  const b = toRgba(background);
  return `rgb(${a.slice(0, 3).map((value, i) => (value * a[3]) / 255 + b[i]! * (1 - a[3] / 255)).join(' ')})`;
};

describe('lr-locale-picker quiet-brand option-tag contrast', () => {
  let previousSheets: CSSStyleSheet[];

  before(async () => {
    previousSheets = document.adoptedStyleSheets;
    const sheets = await Promise.all(
      ['theme.css', 'accents.css'].map(async (path) => {
        const response = await fetch(new URL(`../../../${path}`, import.meta.url));
        if (!response.ok) throw new Error(`Missing stylesheet ${path}`);
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(await response.text());
        return sheet;
      }),
    );
    document.adoptedStyleSheets = [...previousSheets, ...sheets];
  });

  after(() => {
    document.adoptedStyleSheets = previousSheets;
  });

  for (const mode of ['light', 'dark'] as const) {
    it(`elevates option-tag contrast to WCAG AA on active brand-quiet option grounds (${mode})`, async () => {
      const wrap = await fixture<HTMLElement>(html`<div data-lr-mode=${mode} style="background: var(--lr-color-surface); padding: 8px">
        <lr-locale-picker
          aria-label="Language"
          .locales=${['en-US', 'fr-FR']}
          option-display="name-tag"
        ></lr-locale-picker>
      </div>`);
      const el = wrap.querySelector<LyraLocalePicker>('lr-locale-picker')!;
      el.open = true;
      await el.updateComplete;

      const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
      const option = el.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!;
      option.setAttribute('data-active', '');

      const surfaceBg = composite(getComputedStyle(listbox).backgroundColor, getComputedStyle(wrap).backgroundColor);
      const activeGround = composite(getComputedStyle(option).backgroundColor, surfaceBg);
      const tag = option.querySelector<HTMLElement>('[part="option-tag"]')!;
      expect(contrastRatio(getComputedStyle(tag).color, activeGround), `${mode} option-tag`).to.be.at.least(4.5);
    });
  }
});
