import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-date-input.js';
import '../../lr-date-picker.js';
import type { LyraDateInput } from '../../lr-date-input.js';
import type { LyraDatePicker } from '../../lr-date-picker.js';

describe('<lr-date-input> and <lr-date-picker> forced-colors actions and disabled states', () => {
  it('paints distinct active cues on date-input actions and hover/active/disabled cues on date-picker dropdowns and presets', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const host = await fixture<HTMLDivElement>(html`<div style="--lr-transition-interactive: none">
        <span id="canvasText" style="forced-color-adjust: none; outline: 2px double CanvasText"></span>
        <span id="gray" style="forced-color-adjust: none; color: GrayText"></span>
        <span id="hl" style="forced-color-adjust: none; background-color: Highlight; color: HighlightText"></span>
        <lr-date-input id="di" value="2026-07-15" with-clear></lr-date-input>
        <lr-date-picker
          id="dp"
          mode="range"
          caption-layout="dropdown"
          focused-date="2026-07-01"
          .presets=${[
            { label: 'Week 1', start: '2026-07-01', end: '2026-07-07' },
            { label: 'Week 2', start: '2026-07-08', end: '2026-07-14' },
          ]}
        ></lr-date-picker>
        <lr-date-picker
          id="dp-disabled"
          disabled
          value="2026-07-15"
        ></lr-date-picker>
      </div>`);
      const canvasText = getComputedStyle(host.querySelector('#canvasText')!);
      const gray = getComputedStyle(host.querySelector('#gray')!);
      const hl = getComputedStyle(host.querySelector('#hl')!);

      const dateInput = host.querySelector<LyraDateInput>('#di')!;
      const datePicker = host.querySelector<LyraDatePicker>('#dp')!;
      const disabledPicker = host.querySelector<LyraDatePicker>('#dp-disabled')!;
      await Promise.all([dateInput.updateComplete, datePicker.updateComplete, disabledPicker.updateComplete]);

      const clearBtn = dateInput.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
      await hoverUntilMatched(clearBtn, 'date-input clear button never hovered');
      await waitUntil(() => getComputedStyle(clearBtn).outlineStyle === 'solid', 'date-input clear hover outline missing');
      await sendMouse({ type: 'down' });
      await waitUntil(
        () =>
          getComputedStyle(clearBtn).outlineStyle === 'double' &&
          getComputedStyle(clearBtn).outlineColor === canvasText.outlineColor,
        'date-input clear active outline did not switch to double CanvasText',
      );
      await sendMouse({ type: 'up' });

      const monthSelect = datePicker.shadowRoot!.querySelector<HTMLSelectElement>('[part="month-select"]')!;
      await hoverUntilMatched(monthSelect, 'month-select never hovered');
      await waitUntil(() => getComputedStyle(monthSelect).outlineStyle === 'dashed', 'month-select hover outline missing');
      await sendMouse({ type: 'down' });
      await waitUntil(
        () =>
          getComputedStyle(monthSelect).outlineStyle === 'double' ||
          (monthSelect.matches(':focus-visible') && getComputedStyle(monthSelect).outlineStyle === 'solid'),
        'month-select active outline missing',
      );
      await sendMouse({ type: 'up' });

      const presetBtn = datePicker.shadowRoot!.querySelector<HTMLButtonElement>('[part~="preset-button"]')!;
      await hoverUntilMatched(presetBtn, 'preset-button never hovered');
      await waitUntil(() => getComputedStyle(presetBtn).outlineStyle === 'dashed', 'preset-button hover outline missing');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(presetBtn).outlineStyle === 'double', 'preset-button active outline missing');
      await sendMouse({ type: 'up' });

      const disabledSelectedDay = disabledPicker.shadowRoot!.querySelector<HTMLButtonElement>('[data-date="2026-07-15"]')!;
      expect(getComputedStyle(disabledPicker).opacity).to.equal('1');
      expect(getComputedStyle(disabledSelectedDay).color).to.equal(gray.color);
      expect(getComputedStyle(disabledSelectedDay).backgroundColor).to.not.equal(hl.backgroundColor);
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
