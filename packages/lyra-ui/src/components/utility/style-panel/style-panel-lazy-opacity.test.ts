import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { oncePerPage } from '../../../../test/once-per-page.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-style-panel.js';
import type { LyraStylePanel } from '../../lr-style-panel.js';
import type { LyraSlider } from '../../forms/slider/slider.class.js';
import { getLyraStyle, setLyraStyle } from '../../../theme/theme.js';

it('moves an opacity slider that was rendered before its element was defined', async function () {
  oncePerPage(this);
  expect(customElements.get('lr-slider')).to.equal(undefined);
  const before = getLyraStyle();
  try {
    setLyraStyle({ surface: 'glass', surfaceOpacity: 0.6 });
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="surface surface-opacity"></lr-style-panel>`);
    await customElements.whenDefined('lr-slider');
    const slider = panel.shadowRoot!.querySelector<LyraSlider>('[part="surface-opacity"]')!;
    await slider.updateComplete;
    expect(slider.value).to.equal(0.6);
    await focusByKeyboard(slider);
    await sendKeys({ press: 'Home' });
    await waitUntil(() => getLyraStyle().surfaceOpacity === 0, 'the new opacity was not written');
    expect(slider.valueAsNumber).to.equal(0);
  } finally {
    setLyraStyle(before);
  }
});
