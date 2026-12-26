import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-stepper.js';
import '../../lr-step.js';
import type { LyraStepper } from '../../lr-stepper.js';
import type { LyraStep } from '../../lr-step.js';

describe('<lr-stepper> and <lr-step> touch targets and forced colors', () => {
  it('enforces a 44px coarse-pointer touch floor on step buttons in data and slotted steppers', async () => {
    const dataStepper = await fixture<LyraStepper>(html`
      <lr-stepper
        .steps=${[
          { stepId: 'a', label: 'A', state: 'completed' },
          { stepId: 'b', label: 'B', state: 'current' },
        ]}
      ></lr-stepper>
    `);
    await dataStepper.updateComplete;
    const dataButton = dataStepper.shadowRoot!.querySelector<HTMLButtonElement>('button[part="step"]')!;
    const restoreData = forceCoarsePointer(dataStepper);
    try {
      const rect = dataButton.getBoundingClientRect();
      expect(rect.width).to.be.at.least(44);
      expect(rect.height).to.be.at.least(44);
    } finally {
      restoreData();
    }

    const slottedStepper = await fixture<LyraStepper>(html`
      <lr-stepper clickable active="b">
        <lr-step name="a" completed>A</lr-step>
        <lr-step name="b">B</lr-step>
      </lr-stepper>
    `);
    await slottedStepper.updateComplete;
    const step = slottedStepper.querySelector<LyraStep>('lr-step')!;
    await step.updateComplete;
    const stepButton = step.shadowRoot!.querySelector<HTMLButtonElement>('button.body')!;
    const restoreStep = forceCoarsePointer(step);
    try {
      const rect = stepButton.getBoundingClientRect();
      expect(rect.width).to.be.at.least(44);
      expect(rect.height).to.be.at.least(44);
    } finally {
      restoreStep();
    }
  });

  it('paints forced-colors hover, active, current, and disabled cues on stepper and step buttons', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const probeHost = await fixture<HTMLDivElement>(html`<div>
        <span id="gray" style="forced-color-adjust: none; color: GrayText; background-color: Canvas"></span>
        <span id="hl" style="forced-color-adjust: none; color: HighlightText; background-color: Highlight"></span>
        <lr-stepper
          style="--lr-transition-interactive: none"
          .steps=${[
            { stepId: 'a', label: 'Done', state: 'completed' },
            { stepId: 'b', label: 'Active', state: 'current' },
            { stepId: 'c', label: 'Locked', state: 'current', disabled: true },
          ]}
        ></lr-stepper>
        <lr-stepper clickable active="two" style="--lr-transition-interactive: none">
          <lr-step name="one" completed>One</lr-step>
          <lr-step name="two">Two</lr-step>
          <lr-step name="three" disabled>Three</lr-step>
        </lr-stepper>
      </div>`);
      const gray = getComputedStyle(probeHost.querySelector('#gray')!);
      const hl = getComputedStyle(probeHost.querySelector('#hl')!);
      const [dataStepper, slottedStepper] = probeHost.querySelectorAll<LyraStepper>('lr-stepper');
      await dataStepper!.updateComplete;
      await slottedStepper!.updateComplete;

      const dataButtons = dataStepper!.shadowRoot!.querySelectorAll<HTMLButtonElement>('button[part="step"]');
      const enabledStep = dataButtons[0]!;
      const currentStep = dataButtons[1]!;
      const disabledCurrent = dataButtons[2]!;

      expect(getComputedStyle(currentStep).backgroundColor).to.equal(hl.backgroundColor);
      expect(getComputedStyle(currentStep.querySelector('[part="step-label"]')!).color).to.equal(hl.color);
      expect(getComputedStyle(disabledCurrent).color).to.equal(gray.color);
      expect(getComputedStyle(disabledCurrent).backgroundColor).to.not.equal(hl.backgroundColor);

      await hoverUntilMatched(enabledStep, 'stepper button never hovered');
      await waitUntil(() => getComputedStyle(enabledStep).outlineStyle === 'solid', 'stepper hover outline missing');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(enabledStep).outlineStyle === 'double', 'stepper active outline missing');
      await sendMouse({ type: 'up' });

      const stepNodes = slottedStepper!.querySelectorAll<LyraStep>('lr-step');
      for (const node of stepNodes) await node.updateComplete;
      const slottedEnabled = stepNodes[0]!.shadowRoot!.querySelector<HTMLButtonElement>('button.body')!;
      const slottedDisabled = stepNodes[2]!.shadowRoot!.querySelector<HTMLElement>('.body')!;

      await hoverUntilMatched(slottedEnabled, 'slotted step button never hovered');
      await waitUntil(() => getComputedStyle(slottedEnabled).outlineStyle === 'solid', 'step hover outline missing');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(slottedEnabled).outlineStyle === 'double', 'step active outline missing');
      await sendMouse({ type: 'up' });
      await settlePointer();
      expect(getComputedStyle(slottedDisabled).color).to.equal(gray.color);
      expect(getComputedStyle(slottedDisabled).opacity).to.equal('1');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
