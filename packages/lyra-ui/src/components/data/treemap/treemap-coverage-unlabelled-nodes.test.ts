import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-treemap.js';
import type { LyraTreemap, LyraTreemapNode } from '../../lr-treemap.js';

describe('<lr-treemap> unlabelled nodes', () => {
  it('labels a node without a string label by its id', async () => {
    const nodes = [
      { id: 'compute', label: 'Compute', value: 60 },
      { id: 'storage', value: 30 },
      { id: 'network', label: 7, value: 10 },
    ] as unknown as LyraTreemapNode[];
    const el = await fixture<LyraTreemap>(html`<lr-treemap label="Spend" style="inline-size: 480px; block-size: 320px"
      .nodes=${nodes}></lr-treemap>`);
    const labels = [...el.shadowRoot!.querySelectorAll('[part="tile-label"]')].map((label) => label.textContent?.trim());
    expect(labels).to.include.members(['Compute', 'storage', 'network']);
    await expect(el).shadowDom.to.be.accessible();
  });
});
