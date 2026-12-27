import { expect, fixture, html } from '@open-wc/testing';
import { oncePerPage } from '../../test/once-per-page.js';

it('reservations.css keeps the height of the empty state for a tree without children', async function () {
  oncePerPage(this);
  const links = await Promise.all(['tokens-root.css', 'reservations.css'].map(async (name) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL(`./${name}`, import.meta.url).href;
    const loaded = new Promise((resolve) => { link.addEventListener('load', resolve, { once: true }); });
    document.head.append(link);
    await loaded;
    return link;
  }));
  try {
    const wide = await fixture<HTMLElement>(html`<div>
      <div style="inline-size: 320px"><lr-tree label="Files"></lr-tree><p>after</p></div>
      <div style="inline-size: 600px"><lr-tree label="Files"></lr-tree><p>after</p></div>
      <div style="inline-size: 600px"><lr-tree label="Own" class="own"><lr-tree-item value="a">A</lr-tree-item></lr-tree></div>
    </div>`);
    expect(customElements.get('lr-tree')).to.equal(undefined);
    const heights = (): number[] => [...wide.querySelectorAll('lr-tree')].map((tree) => tree.getBoundingClientRect().height);
    const reserved = heights();
    expect(getComputedStyle(wide.querySelector('.own')!).minBlockSize, 'children bring their own height').to.be.oneOf(['0px', 'auto']);
    await import('../components/lr-tree.js');
    for (const tree of wide.querySelectorAll('lr-tree')) await tree.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const upgraded = heights();
    expect(upgraded[0]).to.be.greaterThan(20);
    for (const index of [0, 1]) expect(reserved[index]).to.be.closeTo(upgraded[index]!, 1);
  } finally {
    for (const link of links) link.remove();
  }
});
