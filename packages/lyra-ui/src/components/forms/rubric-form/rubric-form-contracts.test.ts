import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-rubric-form.js';
import type { LyraRubricForm } from '../../lr-rubric-form.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';

describe('lr-rubric-form contracts', () => {
  it('omits aria-labelledby when label is whitespace-only or bare with-label is set', async () => {
    const whitespace = await fixture<LyraRubricForm>(html`
      <lr-rubric-form label="   " .keys=${[{ key: 'q', label: 'Quality', type: 'score', min: 0, max: 100 }]}></lr-rubric-form>
    `);
    await whitespace.updateComplete;
    const groupA = whitespace.shadowRoot!.querySelector('[part="base"]')!;
    expect(groupA.hasAttribute('aria-labelledby')).to.equal(false);

    const bare = await fixture<LyraRubricForm>(html`
      <lr-rubric-form with-label .keys=${[{ key: 'q', label: 'Quality', type: 'score', min: 0, max: 100 }]}></lr-rubric-form>
    `);
    await bare.updateComplete;
    const groupB = bare.shadowRoot!.querySelector('[part="base"]')!;
    expect(groupB.hasAttribute('aria-labelledby')).to.equal(false);
  });

  it('joins score control accessible labels with localized chartSummarySeparator without double periods', async () => {
    const el = await fixture<LyraRubricForm>(html`
      <lr-rubric-form
        .keys=${[{
          key: 'score',
          label: 'Accuracy',
          type: 'score',
          min: 0,
          max: 100,
          required: true,
          description: 'Rate accuracy carefully.',
        }]}
        .strings=${{ chartSummarySeparator: '。' }}
      ></lr-rubric-form>
    `);
    await el.updateComplete;
    el.reportValidity();
    await el.updateComplete;
    const slider = el.shadowRoot!.querySelector('lr-slider')!;
    const label = slider.getAttribute('aria-label') ?? '';
    expect(label).to.include('。');
    expect(label).to.not.include('..');
    expect(label).to.not.include('.。');
  });

  it('maintains distinct foreground and background contrast on submit button under forced colors', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const el = await fixture<LyraRubricForm>(html`
        <lr-rubric-form
          label="Review"
          .keys=${[{ key: 'q', label: 'Quality', type: 'score', min: 1, max: 5 }]}
        ></lr-rubric-form>
      `);
      await el.updateComplete;
      const submit = el.shadowRoot!.querySelector<HTMLButtonElement>('button[part="submit"]')!;
      const rest = getComputedStyle(submit);
      expect(rest.color).to.not.equal(rest.backgroundColor);

      const rect = submit.getBoundingClientRect();
      await sendMouse({ type: 'move', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
      const hovered = getComputedStyle(submit);
      expect(hovered.color).to.not.equal(hovered.backgroundColor);

      await sendMouse({ type: 'down' });
      const pressed = getComputedStyle(submit);
      expect(pressed.color).to.not.equal(pressed.backgroundColor);
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
