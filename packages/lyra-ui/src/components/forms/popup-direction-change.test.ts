import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../lr-color-picker.js';
import '../lr-date-input.js';
import '../lr-time-input.js';

interface PopupField extends HTMLElement {
  open: boolean;
  placement: string;
  readonly updateComplete: Promise<boolean>;
}

const FIELDS = [
  { tag: 'lr-date-input', anchor: '[part="input-wrapper"]', popup: '[part="popup"]' },
  { tag: 'lr-time-input', anchor: '[part~="time-input"]', popup: '[part="popup"]' },
  { tag: 'lr-color-picker', anchor: '[part~="trigger"]', popup: '[part~="panel"]' },
];

for (const { tag, anchor, popup } of FIELDS) {
  it(`<${tag}> moves an open popup to the other side when the page direction changes`, async () => {
    const wrapper = await fixture<HTMLElement>(html`<div dir="ltr"
      style="position:fixed;inset-block-start:100px;inset-inline:0;margin-inline:auto;inline-size:140px"></div>`);
    const field = document.createElement(tag) as PopupField;
    field.setAttribute('aria-label', tag);
    field.placement = 'right-start';
    field.style.inlineSize = '140px';
    wrapper.append(field);
    await field.updateComplete;
    field.open = true;
    const side = (): string => {
      const at = field.shadowRoot!.querySelector(anchor)!.getBoundingClientRect();
      const box = field.shadowRoot!.querySelector(popup)!.getBoundingClientRect();
      if (box.width === 0) return 'closed';
      return box.left >= at.right - 1 ? 'right' : box.right <= at.left + 1 ? 'left' : 'over';
    };
    await waitUntil(() => side() === 'right', `opens on the right, not ${side()}`);
    wrapper.dir = 'rtl';
    await waitUntil(() => side() === 'left', 'follows the new direction');
    expect(field.open).to.equal(true);
    wrapper.dir = 'ltr';
    await waitUntil(() => side() === 'right', 'returns with the first direction');
  });
}
