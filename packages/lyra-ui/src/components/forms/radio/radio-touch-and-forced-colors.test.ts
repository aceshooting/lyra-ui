import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-radio-group.js';
import '../../lr-radio.js';
import '../../lr-radio-button.js';
import type { LyraRadio } from '../../lr-radio.js';
import type { LyraRadioButton } from '../../lr-radio-button.js';
import type { LyraRadioGroup } from '../../lr-radio-group.js';

describe('<lr-radio> and <lr-radio-button> touch floors and forced colors', () => {
  it('enforces a 44px inline and block touch floor on <lr-radio-button> under coarse pointers', async () => {
    const group = await fixture<LyraRadioGroup>(html`
      <lr-radio-group label="Tier">
        <lr-radio-button size="2xs" value="a">1</lr-radio-button>
        <lr-radio-button size="2xs" value="b">2</lr-radio-button>
      </lr-radio-group>
    `);
    const buttonHost = group.querySelector<LyraRadioButton>('lr-radio-button')!;
    await buttonHost.updateComplete;
    const button = buttonHost.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
    expect(button.getBoundingClientRect().width).to.be.at.least(24);

    const restore = forceCoarsePointer(buttonHost);
    try {
      const rect = button.getBoundingClientRect();
      expect(rect.width).to.be.at.least(44);
      expect(rect.height).to.be.at.least(44);
    } finally {
      restore();
    }
  });

  it('draws forced-colors hover, active, dashed invalid, and disabled cues on <lr-radio> and <lr-radio-button>', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const host = await fixture<HTMLDivElement>(html`<div>
        <span id="hl" style="forced-color-adjust: none; border: 1px solid Highlight"></span>
        <span id="gray" style="forced-color-adjust: none; color: GrayText"></span>
        <lr-radio-group id="radios" label="Choice" required style="--lr-transition-interactive: none">
          <lr-radio id="r1" value="a">Alpha</lr-radio>
          <lr-radio id="r2" value="b" disabled>Disabled</lr-radio>
        </lr-radio-group>
        <lr-radio-group id="buttons" label="Segment" required style="--lr-transition-interactive: none">
          <lr-radio-button id="rb1" value="a">One</lr-radio-button>
          <lr-radio-button id="rb2" value="b" disabled>Locked</lr-radio-button>
        </lr-radio-group>
      </div>`);
      const hl = getComputedStyle(host.querySelector('#hl')!);
      const gray = getComputedStyle(host.querySelector('#gray')!);

      const radioGroup = host.querySelector<LyraRadioGroup>('#radios')!;
      const radio1 = host.querySelector<LyraRadio>('#r1')!;
      const radio2 = host.querySelector<LyraRadio>('#r2')!;
      const buttonGroup = host.querySelector<LyraRadioGroup>('#buttons')!;
      const rb1 = host.querySelector<LyraRadioButton>('#rb1')!;
      const rb2 = host.querySelector<LyraRadioButton>('#rb2')!;
      await Promise.all([
        radioGroup.updateComplete,
        radio1.updateComplete,
        radio2.updateComplete,
        buttonGroup.updateComplete,
        rb1.updateComplete,
        rb2.updateComplete,
      ]);

      const circle = radio1.shadowRoot!.querySelector<HTMLElement>('[part~="circle"]')!;
      await hoverUntilMatched(circle, 'radio circle never hovered');
      await waitUntil(
        () => getComputedStyle(circle).borderTopColor === hl.borderTopColor,
        'radio hover border did not paint Highlight',
      );
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(circle).outlineStyle === 'double',
        'radio active outline did not paint double',
      );
      await sendMouse({ type: 'up' });

      const disabledRadioBase = radio2.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      expect(getComputedStyle(disabledRadioBase).opacity).to.equal('1');
      expect(getComputedStyle(disabledRadioBase).color).to.equal(gray.color);

      const segBtn = rb1.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
      await hoverUntilMatched(segBtn, 'radio-button never hovered');
      await waitUntil(() => getComputedStyle(segBtn).outlineStyle === 'solid', 'radio-button hover outline missing');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(segBtn).outlineStyle === 'double', 'radio-button active outline missing');
      await sendMouse({ type: 'up' });

      const disabledSegBtn = rb2.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
      expect(getComputedStyle(disabledSegBtn).opacity).to.equal('1');
      expect(getComputedStyle(disabledSegBtn).color).to.equal(gray.color);

      radioGroup.reportValidity();
      buttonGroup.reportValidity();
      await Promise.all([radio1.updateComplete, rb1.updateComplete]);
      if (radio1.matches(':state(user-invalid)')) {
        expect(getComputedStyle(circle).borderTopStyle).to.equal('dashed');
      }
      if (rb1.matches(':state(user-invalid)')) {
        expect(getComputedStyle(segBtn).borderTopStyle).to.equal('dashed');
      }
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
