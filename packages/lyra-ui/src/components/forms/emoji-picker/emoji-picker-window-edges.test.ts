import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-emoji-picker.js';
import type { LyraEmojiPicker } from '../../lr-emoji-picker.js';
import { groups, manyEmojis } from '../../../../test/emoji-picker-fixtures.js';

const search = (el: LyraEmojiPicker): HTMLInputElement => el.shadowRoot!.querySelector('input')!;
const rows = (el: LyraEmojiPicker): number => el.shadowRoot!.querySelectorAll('[part="virtual-row"]').length;
const active = (el: LyraEmojiPicker): string | null => search(el).getAttribute('aria-activedescendant');
const key = (el: LyraEmojiPicker, name: string): void => {
  search(el).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, cancelable: true }));
};

async function windowed(): Promise<LyraEmojiPicker> {
  const el = await fixture<LyraEmojiPicker>(html`<lr-emoji-picker .groups=${manyEmojis(1200)}></lr-emoji-picker>`);
  await waitUntil(() => rows(el) > 0, 'rows are windowed');
  await nextFrame();
  return el;
}

describe('lr-emoji-picker windowed grid at its edges', () => {
  it('stays on the first and last row when an arrow would leave the grid', async () => {
    const el = await windowed();
    key(el, 'ArrowDown');
    key(el, 'ArrowUp');
    key(el, 'ArrowUp');
    await el.updateComplete;
    const first = active(el);
    key(el, 'ArrowUp');
    expect(active(el)).to.equal(first);
    const option = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"]')!;
    option.focus();
    option.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true, cancelable: true }));
    await nextFrame();
    const last = active(el);
    key(el, 'ArrowDown');
    await nextFrame();
    expect(active(el)).to.equal(last);
  });

  it('returns to the plain grid when the set shrinks, also while the window is still being built', async () => {
    const el = await windowed();
    el.groups = manyEmojis(1300);
    el.groups = groups;
    await el.updateComplete;
    expect(rows(el)).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="emoji"]').length).to.equal(3);

    el.groups = manyEmojis(1200);
    await el.updateComplete;
    el.groups = groups;
    await el.updateComplete;
    await nextFrame();
    expect(rows(el)).to.equal(0);
  });

  it('keeps the focused option when the windowed set is replaced', async () => {
    const el = await windowed();
    const option = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"][data-index="3"]')!;
    option.focus();
    const name = option.getAttribute('aria-label');
    el.groups = manyEmojis(1100);
    await el.updateComplete;
    await nextFrame();
    expect(el.shadowRoot!.activeElement?.getAttribute('aria-label')).to.equal(name);
  });

  it('survives removal before its first window is measured', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
    el.groups = manyEmojis(1200);
    wrapper.append(el);
    await el.updateComplete;
    el.remove();
    await nextFrame();
    wrapper.append(el);
    await waitUntil(() => rows(el) > 0, 'rows return with the picker');
    expect(el.shadowRoot!.querySelector('[part="grid"]')!.scrollTop).to.equal(0);
  });
});
