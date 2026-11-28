import { expect, fixture, html } from '@open-wc/testing';
import { css, LitElement, type CSSResult } from 'lit';
import { setForcedColors } from '../../../test/wtr-media.js';
import { formControlPresetButton } from './preset-button.styles.js';

class TestPresetRow extends LitElement {
  static override styles: CSSResult[] = [formControlPresetButton, css`.probe { forced-color-adjust: none; color: Highlight; background: HighlightText; }`];
  override render() {
    return html`<button part="preset-button" type="button">Week</button><button part="preset-button" type="button" data-active>Month</button><span class="probe"></span>`;
  }
}
customElements.define('lr-test-preset-row', TestPresetRow);

it('paints the active preset with the system selection pair under forced colors', async () => {
  const el = await fixture<TestPresetRow>(html`<lr-test-preset-row></lr-test-preset-row>`);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const probe = getComputedStyle(el.shadowRoot!.querySelector('.probe')!);
    const [resting, active] = [...el.shadowRoot!.querySelectorAll('button')].map((button) => getComputedStyle(button));
    expect([active!.backgroundColor, active!.color]).to.deep.equal([probe.color, probe.backgroundColor]);
    expect(resting!.backgroundColor).to.not.equal(active!.backgroundColor);
  } finally {
    await setForcedColors('none');
  }
});
