import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import '../../lr-dock-panel.js';
import type { LyraDockPanel } from '../../lr-dock-panel.js';

const part = (el: LyraDockPanel, name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;

async function dock(style = ''): Promise<{ el: LyraDockPanel; list: HTMLElement }> {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="position: relative; block-size: 200px; display: flex;">
    <div style="flex: 1">main</div>
    <lr-dock-panel aria-label="Results" style=${style}>
      <div id="list" style="block-size: 100%; overflow: auto"><div style="block-size: 1000px">rows</div></div>
    </lr-dock-panel>
  </div>`);
  const el = wrapper.querySelector<LyraDockPanel>('lr-dock-panel')!;
  await el.updateComplete;
  await nextFrame();
  return { el, list: el.querySelector<HTMLElement>('#list')! };
}

it('keeps the surface and subtle border by default and accepts frame tokens', async () => {
  const { el } = await dock();
  const base = getComputedStyle(part(el, 'base'));
  expect(parseFloat(base.borderInlineStartWidth)).to.be.greaterThan(0);
  expect(base.backgroundColor).not.to.equal('rgba(0, 0, 0, 0)');
  expect(getComputedStyle(part(el, 'content')).overflowY, 'unset keeps content scrolling').to.equal('auto');

  el.style.setProperty('--lr-dock-panel-bg', 'transparent');
  el.style.setProperty('--lr-dock-panel-border', '0');
  const framed = getComputedStyle(part(el, 'base'));
  expect(framed.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  expect(parseFloat(framed.borderInlineStartWidth)).to.equal(0);
  expect(parseFloat(framed.borderBlockStartWidth)).to.equal(0);
});

it('hands scrolling to a slotted child that fills the content', async () => {
  const { el, list } = await dock('--lr-dock-panel-content-overflow: hidden');
  const content = part(el, 'content');
  expect(getComputedStyle(content).overflowY).to.equal('hidden');
  expect(list.clientHeight).to.be.closeTo(content.clientHeight, 1);
  expect(list.scrollHeight).to.be.greaterThan(list.clientHeight);
  expect(content.scrollHeight).to.be.at.most(content.clientHeight + 1);
  expect(content.hasAttribute('tabindex'), 'the clipped content takes no tab stop').to.equal(false);
  await expect(el).to.be.accessible();
});
