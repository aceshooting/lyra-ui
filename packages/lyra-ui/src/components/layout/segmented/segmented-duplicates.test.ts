import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-segmented.js';
import type { LyraSegmented } from '../../lr-segmented.js';

const buttons = (el: LyraSegmented): HTMLButtonElement[] => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="segment"]')];
const checked = (el: LyraSegmented): (string | null)[] => buttons(el).map((button) => button.getAttribute('aria-checked'));

describe('lr-segmented value resolution', () => {
  it('reads non-string values as text and null as no selection', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented .items=${[{ value: '5', label: 'Five' }, { value: 'x', label: 'X' }]}></lr-segmented>`);
    (el as unknown as { value: unknown }).value = 5;
    await el.updateComplete;
    expect(el.value).to.equal('5');
    expect(checked(el)).to.deep.equal(['true', 'false']);
    (el as unknown as { value: unknown }).value = null;
    await el.updateComplete;
    expect(el.value).to.equal('');
    expect(checked(el)).to.deep.equal(['false', 'false']);
  });

  it('follows its value into replaced items, skipping a disabled one', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented value="b" .items=${[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]}></lr-segmented>`);
    el.items = [{ value: 'b', label: 'B2' }, { value: 'c', label: 'C' }];
    await el.updateComplete;
    expect(checked(el)).to.deep.equal(['true', 'false']);
    el.items = [{ value: 'b', label: 'B3', disabled: true }, { value: 'c', label: 'C' }];
    await el.updateComplete;
    expect(checked(el)).to.deep.equal(['false', 'false']);
    expect(el.value).to.equal('b');
    el.items = [{ value: 'b', label: 'B4' }];
    await el.updateComplete;
    expect(checked(el)).to.deep.equal(['true']);
  });

  it('refuses a pick whose segment its own request listener disabled, and ignores an unknown segment', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented value="a" .items=${[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]}></lr-segmented>`);
    let changes = 0;
    el.addEventListener('lr-change', () => { changes++; });
    el.addEventListener('lr-change-request', () => {
      el.value = 'b';
      el.items = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B', disabled: true }];
    }, { once: true });
    buttons(el)[1]!.click();
    await el.updateComplete;
    expect(changes).to.equal(0);
    expect(checked(el)).to.deep.equal(['false', 'false']);
    expect(() => el.scrollToValue('missing')).to.not.throw();
  });
});
