import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-input.js';
import type { LyraInput } from './input.class.js';

// Its own file: the keypad and formatting runtime loads once per page, and here it must not have.
it('loads a failed keypad runtime again on focus or reconnect, not on every keystroke', async () => {
  await fixture(html`<lr-input label="Warm up"></lr-input>`);
  const el = document.createElement('lr-input') as LyraInput;
  let loads = 0;
  Object.assign(el, { loadStagedKeypad: () => { loads += 1; return Promise.resolve(undefined); } });
  el.keypad = true;
  el.mask = '(999) 999';
  el.label = 'PIN';
  document.body.append(el);
  try {
    await el.updateComplete;
    expect(loads).to.equal(1);
    const native = el.input!;
    for (const text of ['1', '12', '123']) {
      native.value = text;
      native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: text.at(-1)! }));
      await el.updateComplete;
    }
    expect([loads, el.value]).to.deep.equal([1, '123']);
    el.dispatchEvent(new FocusEvent('focus'));
    await el.updateComplete;
    expect(loads).to.equal(2);
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    expect(loads).to.equal(3);
  } finally {
    el.remove();
  }
});
