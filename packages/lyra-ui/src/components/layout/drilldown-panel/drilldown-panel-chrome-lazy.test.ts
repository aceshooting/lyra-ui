import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-drilldown-panel.js';
import type { LyraDrilldownPanel } from './drilldown-panel.class.js';

describe('lr-drilldown-panel lazy chrome registration', () => {
  it('registers empty, breadcrumb, tab-group, and pager buttons only when each branch renders', async () => {
    const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel></lr-drilldown-panel>`);
    expect(customElements.get('lr-empty')).to.not.equal(undefined);
    for (const tagName of ['lr-breadcrumb', 'lr-breadcrumb-item', 'lr-tab-group', 'lr-tab', 'lr-tab-panel', 'lr-button']) {
      expect(customElements.get(tagName), `${tagName} stays undefined when empty`).to.equal(undefined);
    }

    el.path = [
      {
        nodeId: 'n1',
        label: 'Node 1',
        evidence: [{ evidenceId: 'ev1', title: 'Single evidence' }],
      },
    ];
    await el.updateComplete;
    expect(customElements.get('lr-breadcrumb')).to.not.equal(undefined);
    expect(customElements.get('lr-breadcrumb-item')).to.not.equal(undefined);
    for (const tagName of ['lr-tab-group', 'lr-tab', 'lr-tab-panel', 'lr-button']) {
      expect(customElements.get(tagName), `${tagName} stays undefined for single unpaged category`).to.equal(undefined);
    }

    el.path = [
      {
        nodeId: 'n2',
        label: 'Node 2',
        evidence: Array.from({ length: 10 }, (_, i) => ({ evidenceId: `ev${i}`, title: `Item ${i}` })),
        entities: [{ entityId: 'ent1', label: 'Ada' }],
      },
    ];
    await el.updateComplete;
    for (const tagName of ['lr-tab-group', 'lr-tab', 'lr-tab-panel', 'lr-button']) {
      expect(customElements.get(tagName), `${tagName} upgrades once multi-category and paging render`).to.not.equal(undefined);
      expect(el.shadowRoot!.querySelector(tagName)?.matches(':defined')).to.equal(true);
    }
  });
});
