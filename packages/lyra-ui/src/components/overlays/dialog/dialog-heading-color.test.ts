import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-dialog.js';
import type { LyraDialog } from '../../lr-dialog.js';

it('applies --lr-dialog-heading-color to the heading and inherits while unset', async () => {
  const el = await fixture<LyraDialog>(html`<lr-dialog open label="Heading" style="--lr-duration-base: 0ms">Body</lr-dialog>`);
  const heading = el.shadowRoot!.querySelector<HTMLElement>('[part~="heading"]')!;
  const inherited = getComputedStyle(heading).color;
  el.style.setProperty('--lr-dialog-heading-color', 'rgb(1, 2, 3)');
  expect(getComputedStyle(heading).color).to.equal('rgb(1, 2, 3)');
  el.style.removeProperty('--lr-dialog-heading-color');
  expect(getComputedStyle(heading).color).to.equal(inherited);
  el.open = false;
  await el.updateComplete;
});
