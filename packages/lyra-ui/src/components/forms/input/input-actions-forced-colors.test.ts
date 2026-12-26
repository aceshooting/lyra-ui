import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-input.js';
import '../../lr-number-input.js';
import '../../lr-recurrence-input.js';
import '../../lr-time-input.js';
import type { LyraInput } from '../../lr-input.js';
import type { LyraNumberInput } from '../../lr-number-input.js';
import type { LyraRecurrenceInput } from '../../lr-recurrence-input.js';
import type { LyraTimeInput } from '../../lr-time-input.js';

async function assertHoverAndActiveOutlines(control: HTMLElement, label: string): Promise<void> {
  await hoverUntilMatched(control, `${label} never hovered`);
  await waitUntil(() => getComputedStyle(control).outlineStyle === 'solid', `${label} hover outline missing`);
  await sendMouse({ type: 'down' });
  await waitUntil(
    () =>
      getComputedStyle(control).outlineStyle === 'double' ||
      (control.localName === 'select' && control.matches(':focus-visible') && getComputedStyle(control).outlineStyle === 'solid'),
    `${label} active outline missing`,
  );
  await sendMouse({ type: 'up' });
}

describe('input family inline actions under forced colors', () => {
  it('draws hover and active outlines on password-toggle, clear-button, steppers, presets, and time actions', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const host = await fixture<HTMLDivElement>(html`<div style="--lr-transition-interactive: none">
        <span id="gray" style="forced-color-adjust: none; color: GrayText"></span>
        <lr-input id="pwd" type="password" password-toggle label="Password" value="secret"></lr-input>
        <lr-input id="txt" clearable label="Name" value="Ada"></lr-input>
        <lr-number-input id="num" label="Count" value="4"></lr-number-input>
        <lr-recurrence-input id="rec" label="Schedule" with-presets preview-count="0"></lr-recurrence-input>
        <lr-time-input id="time" label="Time" value="09:30" clearable></lr-time-input>
      </div>`);
      const gray = getComputedStyle(host.querySelector('#gray')!);

      const pwd = host.querySelector<LyraInput>('#pwd')!;
      const txt = host.querySelector<LyraInput>('#txt')!;
      const num = host.querySelector<LyraNumberInput>('#num')!;
      const rec = host.querySelector<LyraRecurrenceInput>('#rec')!;
      const time = host.querySelector<LyraTimeInput>('#time')!;
      await Promise.all([pwd.updateComplete, txt.updateComplete, num.updateComplete, rec.updateComplete, time.updateComplete]);

      await assertHoverAndActiveOutlines(
        pwd.shadowRoot!.querySelector<HTMLButtonElement>('[part="password-toggle"]')!,
        'password-toggle',
      );
      await assertHoverAndActiveOutlines(
        txt.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!,
        'input clear-button',
      );
      await assertHoverAndActiveOutlines(
        num.shadowRoot!.querySelector<HTMLButtonElement>('[part~="stepper-up"]')!,
        'number stepper-up',
      );
      await assertHoverAndActiveOutlines(
        num.shadowRoot!.querySelector<HTMLButtonElement>('[part~="stepper-down"]')!,
        'number stepper-down',
      );
      await assertHoverAndActiveOutlines(
        rec.shadowRoot!.querySelector<HTMLSelectElement>('[part="presets"]')!,
        'recurrence presets',
      );
      await assertHoverAndActiveOutlines(
        time.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!,
        'time clear-button',
      );
      await assertHoverAndActiveOutlines(
        time.shadowRoot!.querySelector<HTMLButtonElement>('[part="expand-button"]')!,
        'time expand-button',
      );

      rec.readonly = true;
      num.readonly = true;
      await Promise.all([rec.updateComplete, num.updateComplete]);
      const disabledPresets = rec.shadowRoot!.querySelector<HTMLSelectElement>('[part="presets"]')!;
      const disabledStepper = num.shadowRoot!.querySelector<HTMLButtonElement>('[part~="stepper-up"]')!;
      expect(getComputedStyle(disabledPresets).opacity).to.equal('1');
      expect(getComputedStyle(disabledPresets).color).to.equal(gray.color);
      expect(getComputedStyle(disabledStepper).opacity).to.equal('1');
      expect(getComputedStyle(disabledStepper).color).to.equal(gray.color);
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
