import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../test/wtr-mouse.js';
import '../lr-number-input.js';
import '../lr-country-picker.js';
import type { LyraNumberInput } from '../lr-number-input.js';
import type { LyraCountryPicker } from '../lr-country-picker.js';

describe('shared keypad and catalog-picker-base forced-colors cues', () => {
  it('paints forced-colors hover, active, and disabled cues on keypad keys and catalog-picker search-retry', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const root = await fixture<HTMLDivElement>(html`<div style="display: grid; gap: 16px; padding: 16px; max-inline-size: 360px;">
        <span id="gray" style="forced-color-adjust: none; color: GrayText;"></span>
        <lr-number-input id="pad" keypad label="Amount" style="--lr-transition-interactive: none"></lr-number-input>
        <lr-number-input id="pad-disabled" keypad disabled label="Locked"></lr-number-input>
        <lr-country-picker id="picker" style="--lr-transition-interactive: none"></lr-country-picker>
      </div>`);
      const gray = getComputedStyle(root.querySelector('#gray')!);
      const pad = root.querySelector<LyraNumberInput>('#pad')!;
      const padDisabled = root.querySelector<LyraNumberInput>('#pad-disabled')!;
      const picker = root.querySelector<LyraCountryPicker>('#picker')!;

      await waitUntil(
        () => pad.shadowRoot!.querySelector('[part="keypad-key"]') !== null,
        'keypad keys never rendered',
      );
      await waitUntil(
        () => padDisabled.shadowRoot!.querySelector('[part="keypad-key"]') !== null,
        'disabled keypad keys never rendered',
      );

      const key = pad.shadowRoot!.querySelector<HTMLButtonElement>('[part="keypad-key"]')!;
      await hoverUntilMatched(key, 'keypad-key never hovered');
      await waitUntil(() => getComputedStyle(key).outlineStyle === 'solid', 'keypad hover outline missing');
      await sendMouse({ type: 'down' });
      try {
        await waitUntil(() => getComputedStyle(key).outlineStyle === 'double', 'keypad active outline missing');
      } finally {
        await sendMouse({ type: 'up' });
      }
      await settlePointer();

      const disabledKey = padDisabled.shadowRoot!.querySelector<HTMLButtonElement>('[part="keypad-key"]')!;
      expect(getComputedStyle(disabledKey).color).to.equal(gray.color);
      expect(getComputedStyle(disabledKey).opacity).to.equal('1');

      Object.assign(picker, { loadCombobox: () => Promise.reject(new Error('Unavailable module')) });
      picker.searchable = true;
      await waitUntil(
        () => picker.shadowRoot!.querySelector('[part="search-retry"]') !== null,
        'catalog-picker search-retry never rendered',
      );
      const retry = picker.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-retry"]')!;
      await hoverUntilMatched(retry, 'search-retry never hovered');
      await waitUntil(() => getComputedStyle(retry).outlineStyle === 'solid', 'search-retry hover outline missing');
      await sendMouse({ type: 'down' });
      try {
        await waitUntil(() => getComputedStyle(retry).outlineStyle === 'double', 'search-retry active outline missing');
      } finally {
        await sendMouse({ type: 'up' });
      }
      await settlePointer();
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
