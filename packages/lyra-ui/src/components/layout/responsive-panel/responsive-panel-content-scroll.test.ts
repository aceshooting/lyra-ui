import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-responsive-panel.js';
import type { LyraResponsivePanel } from '../../lr-responsive-panel.js';

const part = (el: LyraResponsivePanel, name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;

async function panel(style = ''): Promise<{ el: LyraResponsivePanel; list: HTMLElement }> {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 1000px; block-size: 400px">
    <lr-responsive-panel open mode="inline" label="Results" style="block-size: 100%; ${style}">
      <div id="list" style="block-size: 100%; overflow: auto"><div style="block-size: 2000px">rows</div></div>
    </lr-responsive-panel>
  </div>`);
  const el = wrapper.querySelector<LyraResponsivePanel>('lr-responsive-panel')!;
  await waitUntil(() => el.effectiveMode === 'inline');
  await el.updateComplete;
  await nextFrame();
  return { el, list: el.querySelector<HTMLElement>('#list')! };
}

it('keeps the docked body scrolling by default', async () => {
  const { el } = await panel();
  expect(getComputedStyle(part(el, 'body')).overflowY).to.equal('auto');
});

it('fills a sized host and lets a slotted child own scrolling', async () => {
  const { el, list } = await panel('--lr-responsive-panel-docked-block-size: 100%; --lr-responsive-panel-body-overflow: hidden; --lr-responsive-panel-padding: 0');
  const base = part(el, 'base');
  const body = part(el, 'body');
  const panelPart = part(el, 'panel');
  expect(base.getBoundingClientRect().height).to.be.closeTo(el.getBoundingClientRect().height, 1);
  expect(getComputedStyle(body).overflowY).to.equal('hidden');
  expect(list.clientHeight).to.be.closeTo(body.clientHeight, 1);
  expect(list.scrollHeight).to.be.greaterThan(list.clientHeight);
  expect(panelPart.scrollHeight).to.be.at.most(panelPart.clientHeight + 1);
  expect(body.hasAttribute('tabindex'), 'the clipped body takes no tab stop').to.equal(false);
  await expect(el).to.be.accessible();
});

it('shrinks a short docked panel to its content while the block size is unset', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 1000px; block-size: 400px">
    <lr-responsive-panel open mode="inline" label="Short" style="block-size: 100%">Short</lr-responsive-panel>
  </div>`);
  const el = wrapper.querySelector<LyraResponsivePanel>('lr-responsive-panel')!;
  await waitUntil(() => el.effectiveMode === 'inline');
  await el.updateComplete;
  expect(part(el, 'base').getBoundingClientRect().height).to.be.lessThan(200);
});
