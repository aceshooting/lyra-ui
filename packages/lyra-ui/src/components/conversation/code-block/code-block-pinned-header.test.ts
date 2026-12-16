import { expect, fixture, html } from '@open-wc/testing';
import { LyraCodeBlock } from './code-block.class.js';

class HostBlock extends LyraCodeBlock {
  pinHeader(shown: boolean): void { this.hasHeaderActions = shown; }
}
customElements.define('code-block-host-probe', HostBlock);

it('lets a subclass pin its header actions open or closed whatever is slotted', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div></div>`);
  const block = new HostBlock();
  block.code = 'let a = 1;';
  wrapper.append(block);
  await block.updateComplete;
  const shown = (): boolean => {
    const actions = block.shadowRoot!.querySelector<HTMLElement>('[part~="header-actions"]');
    return actions !== null && !actions.hidden;
  };
  expect(shown()).to.equal(false);
  block.pinHeader(true);
  await block.updateComplete;
  expect(shown()).to.equal(true);
  block.pinHeader(false);
  await block.updateComplete;
  expect(shown()).to.equal(false);
});
