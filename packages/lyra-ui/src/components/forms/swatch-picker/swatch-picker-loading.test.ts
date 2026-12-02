import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-swatch-picker.js';
import type { LyraSwatchPicker } from '../../lr-swatch-picker.js';

const items = [{ value: 'ruby', color: '#b33', label: 'Ruby', gemstone: 'ruby' }] as const;

it('installs the selected gemstone stylesheet and glyph only on the automatic gemstone route', async () => {
  const picker = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker .items=${items} value="ruby"></lr-swatch-picker>`);
  const root = picker.shadowRoot!;
  const hasGemstoneStyles = () => root.adoptedStyleSheets.some((sheet) =>
    [...sheet.cssRules].some((rule) => rule instanceof CSSKeyframesRule && rule.name === 'lr-gemstone-selected-shine'));
  expect(root.querySelector('[part="swatch-fill"]') !== null).to.be.true;
  expect(hasGemstoneStyles()).to.be.false;

  picker.mode = 'gemstone';
  await picker.updateComplete;
  expect(root.querySelector('[part="swatch-icon"] svg') !== null).to.be.true;
  expect(hasGemstoneStyles()).to.be.true;
});

it('renders an initially selected gemstone with its own styling on the first update', async () => {
  const picker = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker mode="gemstone" .items=${items} value="ruby"></lr-swatch-picker>`);
  const glyph = picker.shadowRoot!.querySelector('[data-lr-gemstone-selected]');
  expect(!!glyph?.querySelector('svg')).to.be.true;
  expect(glyph && getComputedStyle(glyph).filter).to.include('drop-shadow');
});
