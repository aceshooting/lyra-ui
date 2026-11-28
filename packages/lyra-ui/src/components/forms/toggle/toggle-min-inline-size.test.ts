import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-toggle.js';

const button = (el: Element): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;

describe('lr-toggle --lr-toggle-min-inline-size', () => {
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
