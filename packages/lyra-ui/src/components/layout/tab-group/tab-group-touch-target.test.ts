import { expect, fixture, html } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';
import type { LyraTabGroup } from '../../lr-tab-group.js';

describe('<lr-tab-group> tab hit targets', () => {
  it('holds a 24px inline floor on short tabs under fine pointers and expands to 44px on coarse pointers', async () => {
    const el = await fixture<LyraTabGroup>(html`
      <lr-tab-group style="--lr-tab-padding: 0">
        <lr-tab panel="a">1</lr-tab>
        <lr-tab panel="b">2</lr-tab>
        <lr-tab-panel name="a">Panel A</lr-tab-panel>
        <lr-tab-panel name="b">Panel B</lr-tab-panel>
      </lr-tab-group>
    `);
    await el.updateComplete;
    const tab = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="tab"]')!;
    const fineRect = tab.getBoundingClientRect();
    expect(fineRect.width).to.be.at.least(24);

    const restore = forceCoarsePointer(el);
    try {
      const coarseRect = tab.getBoundingClientRect();
      expect(coarseRect.width).to.be.at.least(44);
      expect(coarseRect.height).to.be.at.least(44);
    } finally {
      restore();
    }
  });

  it('expands vertical tabs to a 44px block and inline floor under coarse pointers', async () => {
    const el = await fixture<LyraTabGroup>(html`
      <lr-tab-group placement="start" style="--lr-tab-padding: 0">
        <lr-tab panel="a">A</lr-tab>
        <lr-tab panel="b">B</lr-tab>
        <lr-tab-panel name="a">Panel A</lr-tab-panel>
        <lr-tab-panel name="b">Panel B</lr-tab-panel>
      </lr-tab-group>
    `);
    await el.updateComplete;
    const tab = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="tab"]')!;
    const restore = forceCoarsePointer(el);
    try {
      const rect = tab.getBoundingClientRect();
      expect(rect.width).to.be.at.least(44);
      expect(rect.height).to.be.at.least(44);
    } finally {
      restore();
    }
  });
});
