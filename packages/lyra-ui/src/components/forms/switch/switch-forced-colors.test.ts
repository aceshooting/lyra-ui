import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-switch.js';
import type { LyraSwitch } from '../../lr-switch.js';

describe('<lr-switch> forced-colors pointer, invalid, and disabled cues', () => {
  it('draws distinct hover, active, invalid dashed, and disabled cues under forced colors', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const host = await fixture<HTMLDivElement>(html`<div>
        <span id="hl" style="forced-color-adjust: none; border: 1px solid Highlight; color: Highlight"></span>
        <span id="gray" style="forced-color-adjust: none; color: GrayText"></span>
        <lr-switch id="live" style="--lr-transition-interactive: none">Notifications</lr-switch>
        <lr-switch id="invalid" required style="--lr-transition-interactive: none">Accept</lr-switch>
        <lr-switch id="off" disabled style="--lr-transition-interactive: none">Disabled</lr-switch>
      </div>`);
      const hl = getComputedStyle(host.querySelector('#hl')!);
      const gray = getComputedStyle(host.querySelector('#gray')!);

      const live = host.querySelector<LyraSwitch>('#live')!;
      const invalid = host.querySelector<LyraSwitch>('#invalid')!;
      const off = host.querySelector<LyraSwitch>('#off')!;
      await live.updateComplete;
      await invalid.updateComplete;
      await off.updateComplete;

      const liveTrack = live.shadowRoot!.querySelector<HTMLElement>('[part~="track"]')!;
      await hoverUntilMatched(liveTrack, 'switch track never hovered');
      await waitUntil(
        () => getComputedStyle(liveTrack).borderTopColor === hl.borderTopColor,
        'switch hover border did not switch to Highlight',
      );
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(liveTrack).outlineStyle === 'double',
        'switch active outline did not switch to double',
      );
      await sendMouse({ type: 'up' });

      invalid.reportValidity();
      invalid.shadowRoot!.querySelector<HTMLElement>('.switch-owner')?.blur();
      invalid.blur();
      await invalid.updateComplete;
      const invalidTrack = invalid.shadowRoot!.querySelector<HTMLElement>('[part~="track"]')!;
      expect(getComputedStyle(invalidTrack).outlineStyle).to.equal('dashed');

      const disabledLayout = off.shadowRoot!.querySelector<HTMLElement>('.switch-layout')!;
      const disabledLabel = off.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
      expect(getComputedStyle(disabledLayout).opacity).to.equal('1');
      expect(getComputedStyle(disabledLabel).color).to.equal(gray.color);
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
