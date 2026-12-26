import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-date-input.js';
import type { LyraDateInput } from '../../lr-date-input.js';

async function type(el: LyraDateInput, text: string): Promise<void> {
  await focusByKeyboard(el.input!);
  el.input!.select();
  await sendKeys({ type: text });
  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
}

describe('lr-date-input entry boundaries', () => {
  it('rejects a slashed date under the ISO format and accepts an ISO one', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input date-format="YYYY-MM-DD"></lr-date-input>`);
    await type(el, '3/4/2028');
    expect(el.value).to.equal('');
    expect(el.validity.badInput).to.equal(true);
    await type(el, '2028-03-04');
    expect(el.value).to.equal('2028-03-04');
    expect(el.validity.valid).to.equal(true);
  });

  it('keeps unnamed children out of its day content', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input value="2028-03-04"><i>plain</i><b slot="day-2028-03-04">4!</b></lr-date-input>`);
    await el.show();
    await el.updateComplete;
    const names = [...el.shadowRoot!.querySelectorAll<HTMLSlotElement>('slot')].map(slot => slot.name).filter(name => name.startsWith('day-'));
    expect(names).to.deep.equal(['day-2028-03-04']);
    await el.hide();
  });

  it('defers focus requested before the first render until the internal input mounts', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement('lr-date-input') as LyraDateInput;
    host.append(el);
    el.focus();
    await el.updateComplete;
    expect(el.shadowRoot?.activeElement === el.input).to.equal(true);
  });
});
