import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-voice-picker.js';
import type { LyraVoicePicker } from '../../lr-voice-picker.js';
import { contrastRatio, toRgba } from '../../../../test/color-contrast.js';

const composite = (foreground: string, background: string): string => {
  const a = toRgba(foreground);
  const b = toRgba(background);
  return `rgb(${a.slice(0, 3).map((value, i) => (value * a[3]) / 255 + b[i]! * (1 - a[3] / 255)).join(' ')})`;
};

const VOICES = [
  {
    id: 'alloy',
    label: 'Alloy',
    language: 'en-US',
    description: 'Warm neutral voice',
    previewUrl: 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=',
  },
  { id: 'verse', label: 'Verse', language: 'en-GB' },
];

describe('lr-voice-picker spacing/radius defaults and quiet-brand contrast', () => {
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

  it('resolves non-zero default gap and corner radius and honors public token overrides', async () => {
    const el = await fixture<LyraVoicePicker>(html`<lr-voice-picker .catalog=${VOICES}></lr-voice-picker>`);
    el.open = true;
    await el.updateComplete;

    const controlRow = el.shadowRoot!.querySelector<HTMLElement>('.control-row')!;
    const previewButton = el.shadowRoot!.querySelector<HTMLElement>('[part="preview-button"]')!;
    const option = el.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!;
    const optionPreview = el.shadowRoot!.querySelector<HTMLElement>('[part="option-preview"]')!;

    expect(parseFloat(getComputedStyle(controlRow).columnGap || getComputedStyle(controlRow).gap)).to.be.greaterThan(0);
    expect(parseFloat(getComputedStyle(previewButton).borderTopLeftRadius)).to.be.greaterThan(0);
    expect(parseFloat(getComputedStyle(option).borderTopLeftRadius)).to.be.greaterThan(0);
    expect(parseFloat(getComputedStyle(optionPreview).borderTopLeftRadius)).to.be.greaterThan(0);

    el.style.setProperty('--lr-voice-picker-radius', '14px');
    el.style.setProperty('--lr-voice-picker-gap', '20px');
    expect(parseFloat(getComputedStyle(controlRow).columnGap || getComputedStyle(controlRow).gap)).to.be.closeTo(20, 0.5);
    expect(parseFloat(getComputedStyle(previewButton).borderTopLeftRadius)).to.be.closeTo(14, 0.5);
    expect(parseFloat(getComputedStyle(optionPreview).borderTopLeftRadius)).to.be.closeTo(14, 0.5);
  });

  for (const mode of ['light', 'dark'] as const) {
    it(`maintains WCAG AA contrast on active brand-quiet option grounds (${mode})`, async () => {
      const wrap = await fixture<HTMLElement>(html`<div data-lr-mode=${mode} style="background: var(--lr-color-surface); padding: 8px">
        <lr-voice-picker value="custom-voice" .catalog=${VOICES}></lr-voice-picker>
      </div>`);
      const el = wrap.querySelector<LyraVoicePicker>('lr-voice-picker')!;
      el.open = true;
      await el.updateComplete;

      const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
      const options = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]')];
      const surfaceBg = composite(getComputedStyle(listbox).backgroundColor, getComputedStyle(wrap).backgroundColor);

      const syntheticOption = options.find((opt) => opt.querySelector('[part="option-badge"]') !== null)!;
      syntheticOption.setAttribute('data-active', '');
      const syntheticGround = composite(getComputedStyle(syntheticOption).backgroundColor, surfaceBg);
      const badge = syntheticOption.querySelector<HTMLElement>('[part="option-badge"]')!;
      expect(contrastRatio(getComputedStyle(badge).color, syntheticGround), `${mode} option-badge`).to.be.at.least(4.5);

      const previewOption = options.find((opt) => opt.querySelector('[part="option-preview"]') !== null)!;
      previewOption.setAttribute('data-active', '');
      const previewGround = composite(getComputedStyle(previewOption).backgroundColor, surfaceBg);
      for (const selector of ['[part="option-meta"]', '[part="option-preview"]']) {
        const node = previewOption.querySelector<HTMLElement>(selector)!;
        expect(contrastRatio(getComputedStyle(node).color, previewGround), `${mode} ${selector}`).to.be.at.least(4.5);
      }
    });
  }
});
