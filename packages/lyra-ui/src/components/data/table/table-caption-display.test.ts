import { expect, fixture, html } from '@open-wc/testing';
import { accessibleName } from '../../../../test/accessible-name.js';
import '../../lr-table.js';
import type { LyraTable } from '../../lr-table.js';
import { installTableTestHooks, type Row, columns, rows } from '../../../../test/table.js';
installTableTestHooks();

type CaptionTable = LyraTable<Row> & { captionDisplay: string };

async function make(attrs = '', dir = 'ltr', width = '480px'): Promise<{ scroller: HTMLElement; el: CaptionTable }> {
  const scroller = await fixture<HTMLElement>(html`<div></div>`);
  scroller.style.cssText = `inline-size: ${width}; block-size: 240px; overflow: auto;`;
  scroller.dir = dir;
  scroller.innerHTML = `<lr-table caption="Quarterly revenue" ${attrs}></lr-table>`;
  const el = scroller.querySelector('lr-table') as CaptionTable;
  el.columns = columns;
  el.rows = rows;
  el.rowKey = (r: Row) => r.id;
  await el.updateComplete;
  return { scroller, el };
}

const caption = (el: CaptionTable) => el.shadowRoot!.querySelector<HTMLElement>('[part="caption"]')!;
const grid = (el: CaptionTable) => el.shadowRoot!.querySelector<HTMLElement>('[part="table"]')!;
const firstHeaderTop = (el: CaptionTable) =>
  el.shadowRoot!.querySelector('[part~="header-cell"]')!.getBoundingClientRect().top - grid(el).getBoundingClientRect().top;

function isVisuallyHidden(node: HTMLElement): boolean {
  const rect = node.getBoundingClientRect();
  const style = getComputedStyle(node);
  return rect.width <= 1 && rect.height <= 1 && style.clipPath !== 'none' && style.overflow === 'hidden';
}

describe('lr-table caption-display', () => {
  it('shows the caption by default and reflects the default like label-display', async () => {
    const { el } = await make();
    expect(el.captionDisplay).to.equal('visible');
    expect(el.getAttribute('caption-display')).to.equal('visible');
    expect(isVisuallyHidden(caption(el))).to.equal(false);
    expect(caption(el).getBoundingClientRect().height).to.be.greaterThan(5);
    expect(firstHeaderTop(el)).to.be.greaterThan(5);
  });

  it('visually hides the caption, takes no layout and keeps it as the grid name', async () => {
    const { el } = await make('caption-display="hidden"');
    expect(el.captionDisplay).to.equal('hidden');
    const node = caption(el);
    expect(node.hidden).to.equal(false);
    expect(node.getAttribute('aria-hidden')).to.equal(null);
    expect(node.textContent).to.equal('Quarterly revenue');
    expect(isVisuallyHidden(node)).to.equal(true);
    expect(getComputedStyle(node).position).to.equal('absolute');
    expect(Math.abs(firstHeaderTop(el))).to.be.at.most(1);
    await expect(el).to.be.accessible();
    expect(grid(el).getAttribute('aria-labelledby')).to.equal(node.id);
    expect(accessibleName(grid(el))).to.equal('Quarterly revenue');
  });

  it('reflects property writes and restores the default on blank, unknown or removed values', async () => {
    const { el } = await make();
    el.captionDisplay = 'hidden';
    await el.updateComplete;
    expect(el.getAttribute('caption-display')).to.equal('hidden');
    expect(isVisuallyHidden(caption(el))).to.equal(true);
    for (const value of ['', 'bogus']) {
      el.setAttribute('caption-display', 'hidden');
      await el.updateComplete;
      el.setAttribute('caption-display', value);
      await el.updateComplete;
      expect(el.captionDisplay, `value ${JSON.stringify(value)}`).to.equal('visible');
      expect(el.getAttribute('caption-display')).to.equal('visible');
      expect(isVisuallyHidden(caption(el))).to.equal(false);
    }
    el.setAttribute('caption-display', 'hidden');
    await el.updateComplete;
    el.removeAttribute('caption-display');
    await el.updateComplete;
    expect(el.captionDisplay).to.equal('visible');
    expect(isVisuallyHidden(caption(el))).to.equal(false);
  });

  for (const dir of ['ltr', 'rtl']) {
    it(`keeps the hidden caption inside the table without inflating a scroller (${dir}, 320px)`, async () => {
      const { scroller, el } = await make('caption-display="hidden" scroll-mode="page"', dir, '320px');
      // Offset the table so a box escaping to an outer containing block lands outside the host.
      scroller.style.marginInlineStart = '40px';
      scroller.style.marginBlockStart = '60px';
      const box = caption(el).getBoundingClientRect();
      const host = el.getBoundingClientRect();
      expect(box.left).to.be.at.least(host.left - 1);
      expect(box.right).to.be.at.most(host.right + 1);
      expect(box.top).to.be.at.least(host.top - 1);
      expect(box.bottom).to.be.at.most(host.bottom + 1);
      expect(scroller.scrollWidth).to.be.at.most(scroller.clientWidth);
      expect(document.documentElement.scrollWidth).to.be.at.most(document.documentElement.clientWidth);
    });
  }

  it('stays visually hidden while rows are stacked', async () => {
    const { el } = await make('caption-display="hidden" stack="always"');
    expect(isVisuallyHidden(caption(el))).to.equal(true);
    await expect(el).to.be.accessible();
    expect(accessibleName(grid(el))).to.equal('Quarterly revenue');
  });
});
