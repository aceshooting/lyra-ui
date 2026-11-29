import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-toggle.js';

const button = (el: Element): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;

describe('lr-toggle --lr-toggle-min-inline-size', () => {
  it('keeps a fixed adornment visible and still caps mixed content in a compact toolbar', async () => {
    const el = await fixture<HTMLElement>(html`
      <lr-toggle size="2xs" aria-label="Show details" dir="rtl"
        style="inline-size: 32px; --lr-toggle-padding-inline: 0; --lr-toggle-gap: 0">
        <svg slot="start" width="18" height="18" aria-hidden="true"></svg>
      </lr-toggle>
    `);
    const wrapper = el.shadowRoot!.querySelector('[part="start"]')!;
    expect(wrapper.getBoundingClientRect().width).to.be.closeTo(18, 0.5);
    const metadata = el.ownerDocument.createElement('span');
    metadata.slot = 'start';
    metadata.textContent = 'Long metadata without room';
    el.append(metadata);
    await waitUntil(() => wrapper.getBoundingClientRect().width < 16);
    metadata.remove();
    await waitUntil(() => Math.abs(wrapper.getBoundingClientRect().width - 18) < 0.5);
  });
  it('unset keeps the built-in floor of the control height', async () => {
    const el = await fixture<HTMLElement>(html`<lr-toggle>B</lr-toggle>`);
    const style = getComputedStyle(button(el));
    expect(style.minInlineSize).to.equal(style.minBlockSize);
  });

  it('raises the floor when set, so a short and a long label share one width', async () => {
    const wrap = await fixture<HTMLElement>(html`<div style="--lr-toggle-min-inline-size: 300px">
      <lr-toggle>B</lr-toggle><lr-toggle>Strikethrough</lr-toggle>
    </div>`);
    const [a, b] = Array.from(wrap.querySelectorAll('lr-toggle'));
    expect(getComputedStyle(button(a!)).minInlineSize).to.equal('300px');
    expect(Math.abs(button(a!).getBoundingClientRect().width - button(b!).getBoundingClientRect().width)).to.be.lessThan(1);
  });

  it('never drops below the conformant floor when set smaller', async () => {
    const el = await fixture<HTMLElement>(html`<lr-toggle style="--lr-toggle-min-inline-size: 1px">B</lr-toggle>`);
    const style = getComputedStyle(button(el));
    expect(style.minInlineSize).to.equal(style.minBlockSize);
  });
});
