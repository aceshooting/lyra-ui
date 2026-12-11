import { expect, fixture, html, nextFrame, oneEvent } from '@open-wc/testing';
import '../../lr-context-menu.js';
import '../../lr-menu-item.js';
import type { LyraContextMenu } from './context-menu.class.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';

it('reads the anchor geometry for no unrelated DOM mutation or scroll among 1000 of each while open', async () => {
  const root = await fixture<HTMLElement>(html`
    <div style="padding: 40px">
      <lr-context-menu label="Row actions" style="--show-duration: 0ms; --hide-duration: 0ms">
        <div slot="trigger" style="inline-size: 300px; block-size: 160px"><button id="anchor">Row</button></div>
        <lr-menu-item value="copy">Copy</lr-menu-item>
      </lr-context-menu>
      <div id="churn"></div>
      <div id="scroller" style="block-size: 40px; overflow: auto"><div style="block-size: 4000px"></div></div>
    </div>
  `);
  const menu = root.querySelector<LyraContextMenu>('lr-context-menu')!;
  const anchor = root.querySelector<HTMLElement>('#anchor')!;
  const churn = root.querySelector<HTMLElement>('#churn')!;
  const scroller = root.querySelector<HTMLElement>('#scroller')!;
  await menu.updateComplete;
  const rect = anchor.getBoundingClientRect();
  const shown = oneEvent(menu, 'lr-after-show');
  menu.showAt({ x: rect.left, y: rect.bottom, contextElement: anchor });
  await shown;

  let anchorReads = 0;
  const read = anchor.getBoundingClientRect.bind(anchor);
  anchor.getBoundingClientRect = () => { anchorReads += 1; return read(); };
  try {
    for (let index = 0; index < 1000; index += 1) {
      churn.append(document.createElement('span'));
      scroller.dispatchEvent(new Event('scroll'));
    }
    // Let every mutation record and scroll listener deliver.
    await nextFrame();
    expect(menu.open, 'unrelated churn closed the menu').to.equal(true);
    expect(anchorReads).to.equal(0);
    recordScaleMeasurement('lr-context-menu', 'open with 1000 unrelated mutations and scrolls', { anchorReads });
  } finally {
    Reflect.deleteProperty(anchor, 'getBoundingClientRect');
    await menu.hide({ focusTrigger: false });
  }
});
