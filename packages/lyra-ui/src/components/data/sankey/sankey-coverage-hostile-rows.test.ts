import { expect, fixture, html } from '@open-wc/testing';
import type { LyraSankey, LyraSankeyLink, LyraSankeyNode } from './sankey.class.js';
import '../../lr-sankey.js';

const nodeNames = (el: LyraSankey): string[] =>
  [...el.shadowRoot!.querySelectorAll('[part~="node-label"]')].map((label) => label.textContent?.trim() ?? '');
const linkCount = (el: LyraSankey): number =>
  el.shadowRoot!.querySelectorAll('[part~="link"][role="button"]').length;

describe('<lr-sankey> malformed caller rows', () => {
  it('names an unlabelled node by its id and drops blank or non-string link ids', async () => {
    const nodes = [
      { id: 'leads', label: 'Leads' },
      { id: 'won', label: 42 },
      { id: 'lost' },
    ] as unknown as LyraSankeyNode[];
    const links = [
      { id: 'leads-won', source: 'leads', target: 'won', value: 30 },
      { id: '', source: 'leads', target: 'lost', value: 10 },
      { id: 7, source: 'leads', target: 'lost', value: 5 },
      { source: 'leads', target: 'lost', value: 20 },
    ] as unknown as LyraSankeyLink[];
    const el = await fixture<LyraSankey>(html`<lr-sankey label="Pipeline" .nodes=${nodes} .links=${links}></lr-sankey>`);
    expect(nodeNames(el)).to.include.members(['Leads', 'won', 'lost']);
    expect(linkCount(el)).to.equal(2);
    await expect(el).shadowDom.to.be.accessible();

    el.links = { source: 'leads', target: 'won', value: 3 } as unknown as LyraSankeyLink[];
    await el.updateComplete;
    expect(linkCount(el)).to.equal(0);
  });
});
