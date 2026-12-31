import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraCombobox } from '../../forms/combobox/combobox.class.js';
import type { LyraPopover } from './popover.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-popover.js';
import '../../lr-combobox.js';
import '../../lr-option.js';

/** A popover that closes as soon as the combobox inside it reports a choice. */
async function openWithChoice(topLayer: boolean): Promise<{ popover: LyraPopover; trigger: HTMLButtonElement; combobox: LyraCombobox }> {
  const popover = await fixture<LyraPopover>(html`
    <lr-popover aria-label="Currency">
      <button slot="trigger">Currency</button>
      <lr-combobox label="Currency" ?top-layer=${topLayer} @lr-change=${() => void popover.hide()}>
        <lr-option value="eur">Euro</lr-option>
        <lr-option value="gbp">Pound</lr-option>
      </lr-combobox>
    </lr-popover>
  `);
  const trigger = popover.querySelector('button')!;
  const combobox = popover.querySelector<LyraCombobox>('lr-combobox')!;
  await popover.show();
  await focusByKeyboard(combobox);
  await sendKeys({ press: 'ArrowDown' });
  await waitUntil(() => combobox.open, 'the list opens');
  return { popover, trigger, combobox };
}

describe('lr-popover closed by a choice inside it', () => {
  for (const topLayer of [false, true]) {
    it(`returns focus to its trigger${topLayer ? ' with a top-layer list' : ''}`, async () => {
      const { popover, trigger, combobox } = await openWithChoice(topLayer);
      await sendKeys({ press: 'ArrowDown' });
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => !popover.open && !combobox.open, 'both close');
      await popover.updateComplete;
      await waitUntil(() => document.activeElement === trigger, 'the trigger has the focus again');
      expect(combobox.value).to.not.equal('');
    });
  }

  it('leaves focus that a listener moved elsewhere', async () => {
    const { popover, combobox } = await openWithChoice(false);
    const outside = await fixture<HTMLButtonElement>(html`<button>Elsewhere</button>`);
    combobox.addEventListener('lr-change', () => outside.focus());
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => !popover.open && !combobox.open, 'both close');
    await popover.updateComplete;
    expect(document.activeElement === outside).to.equal(true);
  });
});
