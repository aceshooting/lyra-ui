import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tab-panel.js';
import type { LyraTabPanel } from '../../lr-tab-panel.js';

describe('lr-tab-panel remediation', () => {
  it('restores the empty name when the attribute is removed', async () => {
    const panel = await fixture<LyraTabPanel>(html`<lr-tab-panel name="general" active>General</lr-tab-panel>`);
    panel.removeAttribute('name');
    await panel.updateComplete;
    expect(panel.name).to.equal('');
  });

  it('may shrink below wide content inside a flex row', async () => {
    const row = await fixture<HTMLElement>(html`<div style="display: flex; inline-size: 320px">
      <lr-tab-panel name="wide" active><div style="inline-size: 900px">Wide</div></lr-tab-panel>
    </div>`);
    const panel = row.querySelector<LyraTabPanel>('lr-tab-panel')!;
    await panel.updateComplete;
    expect(panel.getBoundingClientRect().width).to.be.at.most(320.5);
  });
});
