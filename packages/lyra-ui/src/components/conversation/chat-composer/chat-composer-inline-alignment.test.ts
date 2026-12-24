import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import '../../lr-chat-composer.js';
import type { LyraChatComposer } from '../../lr-chat-composer.js';

const boxOf = (el: LyraChatComposer, part: string) =>
  el.shadowRoot!.querySelector(`[part="${part}"]`)!.getBoundingClientRect();
const centre = (box: DOMRect) => box.top + box.height / 2;

async function settle(el: LyraChatComposer): Promise<void> {
  await el.updateComplete;
  await nextFrame();
  await nextFrame();
}

describe('inline row alignment', () => {
  for (const style of ['', '--lr-chat-composer-action-size: 44px', '--lr-icon-button-size: 44px']) {
    it(`centres one line on the send button and keeps the button at the end of several (${style || 'default size'})`, async () => {
      const el = await fixture<LyraChatComposer>(html`
        <lr-chat-composer style=${`inline-size: 400px; ${style}`}>
          <button slot="start" style="block-size: 24px">+</button>
        </lr-chat-composer>
      `);
      await settle(el);
      expect(centre(boxOf(el, 'textarea'))).to.be.closeTo(centre(boxOf(el, 'action-button')), 0.6);
      expect(centre(boxOf(el, 'start'))).to.be.closeTo(centre(boxOf(el, 'action-button')), 0.6);

      el.value = 'one\ntwo\nthree\nfour';
      await settle(el);
      expect(boxOf(el, 'action-button').bottom).to.be.closeTo(boxOf(el, 'textarea').bottom, 0.6);
      expect(boxOf(el, 'action-button').top).to.be.greaterThan(boxOf(el, 'textarea').top + 10);

      el.value = 'one';
      await settle(el);
      expect(centre(boxOf(el, 'textarea'))).to.be.closeTo(centre(boxOf(el, 'action-button')), 0.6);
    });
  }

  it('centres one line beside a start control taller than the send button', async () => {
    const el = await fixture<LyraChatComposer>(html`
      <lr-chat-composer><button slot="start" style="block-size: 60px">+</button></lr-chat-composer>
    `);
    await settle(el);
    expect(centre(boxOf(el, 'textarea'))).to.be.closeTo(centre(boxOf(el, 'action-button')), 0.6);
  });

  it('leaves the stacked and below layouts as they were', async () => {
    for (const [layout, align] of [['stacked', 'stretch'], ['below', 'center']] as const) {
      const el = await fixture<LyraChatComposer>(html`
        <lr-chat-composer actions-layout=${layout} min-rows="3"><button slot="start">+</button></lr-chat-composer>
      `);
      await settle(el);
      const root = el.shadowRoot!;
      expect(getComputedStyle(root.querySelector('[part="row"]')!).alignItems).to.equal(align);
      expect(getComputedStyle(root.querySelector('[part="start"]')!).paddingBlockEnd).to.equal('0px');
    }
  });

  it('makes a one-line field taller through its padding property only', async () => {
    const el = await fixture<LyraChatComposer>(html`
      <lr-chat-composer style="--lr-chat-composer-textarea-padding-block: 14px"></lr-chat-composer>
    `);
    const plain = await fixture<LyraChatComposer>(html`<lr-chat-composer></lr-chat-composer>`);
    await settle(el);
    await settle(plain);
    const style = getComputedStyle(plain.shadowRoot!.querySelector('[part="textarea"]')!);
    const added = 28 - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    expect(added).to.be.greaterThan(0);
    expect(boxOf(el, 'textarea').height - boxOf(plain, 'textarea').height).to.be.closeTo(added, 0.6);
    expect(centre(boxOf(el, 'textarea'))).to.be.closeTo(centre(boxOf(el, 'action-button')), 0.6);
  });
});
