import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tool-call-block.js';
import type { LyraToolCallBlock } from '../../lr-tool-call-block.js';

const chrome = (el: LyraToolCallBlock) => {
  const { borderTopWidth, borderTopLeftRadius, backgroundColor } = getComputedStyle(el.shadowRoot!.querySelector('[part="base"]')!);
  return [borderTopWidth, borderTopLeftRadius, backgroundColor];
};

it('keeps the card by default and drops only its chrome with frame="plain"', async () => {
  const el = await fixture<LyraToolCallBlock>(html`<lr-tool-call-block name="read" status="success" expanded></lr-tool-call-block>`);
  const card = chrome(el);
  expect([el.frame, el.hasAttribute('frame'), card[0]]).to.deep.equal(['card', false, '1px']);
  el.frame = 'plain';
  await el.updateComplete;
  expect([el.getAttribute('frame'), ...chrome(el)]).to.deep.equal(['plain', '0px', '0px', 'rgba(0, 0, 0, 0)']);
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="body"]')!).borderTopWidth).to.equal('1px');
  await expect(el).to.be.accessible();
  el.setAttribute('frame', 'nonsense');
  await el.updateComplete;
  expect([el.frame, chrome(el)]).to.deep.equal(['card', card]);
});
