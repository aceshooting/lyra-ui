import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-model-select.js';
import type { LyraModelSelect } from '../../lr-model-select.js';
import { contrastRatio, toRgba } from '../../../../test/color-contrast.js';

const composite = (foreground: string, background: string): string => {
  const a = toRgba(foreground);
  const b = toRgba(background);
  return `rgb(${a.slice(0, 3).map((value, i) => (value * a[3]) / 255 + b[i]! * (1 - a[3] / 255)).join(' ')})`;
};

const MODELS = [
  { id: 'alpha', label: 'Alpha' },
  { id: 'beta', label: 'Beta' },
];

describe('lr-model-select radius defaults and quiet-brand contrast', () => {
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

  it('resolves non-zero option border radius by default and honors public --lr-model-select-radius', async () => {
    const el = await fixture<LyraModelSelect>(html`<lr-model-select .catalog=${MODELS}></lr-model-select>`);
    el.open = true;
    await el.updateComplete;

    const option = el.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!;
    expect(parseFloat(getComputedStyle(option).borderTopLeftRadius)).to.be.greaterThan(0);

    el.style.setProperty('--lr-model-select-radius', '12px');
    expect(parseFloat(getComputedStyle(option).borderTopLeftRadius)).to.be.closeTo(12, 0.5);
  });

  for (const mode of ['light', 'dark'] as const) {
    it(`maintains WCAG AA contrast for option-badge on active brand-quiet option grounds (${mode})`, async () => {
      const wrap = await fixture<HTMLElement>(html`<div data-lr-mode=${mode} style="background: var(--lr-color-surface); padding: 8px">
        <lr-model-select value="custom-model" .catalog=${MODELS}></lr-model-select>
      </div>`);
      const el = wrap.querySelector<LyraModelSelect>('lr-model-select')!;
      el.open = true;
      await el.updateComplete;

      const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
      const option = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]')]
        .find((row) => row.querySelector('[part="option-badge"]') !== null)!;
      option.setAttribute('data-active', '');

      const surfaceBg = composite(getComputedStyle(listbox).backgroundColor, getComputedStyle(wrap).backgroundColor);
      const activeGround = composite(getComputedStyle(option).backgroundColor, surfaceBg);
      const badge = option.querySelector<HTMLElement>('[part="option-badge"]')!;
      expect(contrastRatio(getComputedStyle(badge).color, activeGround), `${mode} option-badge`).to.be.at.least(4.5);
    });
  }
});
