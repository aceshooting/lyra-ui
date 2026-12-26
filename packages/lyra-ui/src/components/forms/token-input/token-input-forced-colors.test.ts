import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-token-input.js';
import type { LyraTokenInput } from '../../lr-token-input.js';

describe('<lr-token-input> forced-colors pointer, invalid, and disabled cues', () => {
  it('draws forced-colors hover and active outlines on actions, dashed invalid borders, and GrayText disabled chrome', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const host = await fixture<HTMLDivElement>(html`<div>
        <span id="gray" style="forced-color-adjust: none; border: 1px solid GrayText; color: GrayText"></span>
        <lr-token-input id="live" label="Tags" with-clear .value=${['alpha']} style="--lr-transition-interactive: none"></lr-token-input>
        <lr-token-input id="invalid" label="Required tags" required style="--lr-transition-interactive: none"></lr-token-input>
        <lr-token-input id="disabled" label="Locked tags" disabled .value=${['beta']} style="--lr-transition-interactive: none"></lr-token-input>
      </div>`);
      const gray = getComputedStyle(host.querySelector('#gray')!);

      const live = host.querySelector<LyraTokenInput>('#live')!;
      const invalid = host.querySelector<LyraTokenInput>('#invalid')!;
      const disabled = host.querySelector<LyraTokenInput>('#disabled')!;
      await live.updateComplete;
      await invalid.updateComplete;
      await disabled.updateComplete;

      const clearBtn = live.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
      await hoverUntilMatched(clearBtn, 'token-input clear button never hovered');
      await waitUntil(() => getComputedStyle(clearBtn).outlineStyle === 'solid', 'clear hover outline missing');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(clearBtn).outlineStyle === 'double', 'clear active outline missing');
      await sendMouse({ type: 'up' });

      invalid.reportValidity();
      invalid.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')?.blur();
      invalid.blur();
      await invalid.updateComplete;
      const invalidWrapper = invalid.shadowRoot!.querySelector<HTMLElement>('[part~="input-wrapper"]')!;
      expect(getComputedStyle(invalidWrapper).borderTopStyle).to.equal('dashed');

      const disabledWrapper = disabled.shadowRoot!.querySelector<HTMLElement>('[part~="input-wrapper"]')!;
      expect(getComputedStyle(disabled).opacity).to.equal('1');
      expect(getComputedStyle(disabledWrapper).borderTopColor).to.equal(gray.borderTopColor);
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
