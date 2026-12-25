import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { withClipboard } from '../../../../test/clipboard.js';
import '../../lr-xml-viewer.js';
import type { LyraXmlViewer } from '../../lr-xml-viewer.js';

const rows = (count: number, tail = '<last id="end">needle</last>'): string =>
  `<root>${Array.from({ length: count }, (_, index) => `<item id="${index}">Row ${index}</item>`).join('')}${tail}</root>`;
const mount = async (xml: string): Promise<LyraXmlViewer> => {
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer copyable max-height="200px" .xml=${xml}></lr-xml-viewer>`);
  await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list [part~="node"]'), 'virtual rows shown', { timeout: 5000 });
  return el;
};
const texts = (el: LyraXmlViewer): (string | null)[] => [...el.shadowRoot!.querySelectorAll('[part="text"]')].map(row => row.textContent);
const paths = (el: LyraXmlViewer): number => el.shadowRoot!.querySelectorAll('[part~="node"]').length;

describe('XML viewer with virtual rows', () => {
  it('keeps the events of its row list to itself', async () => {
    const el = await mount(rows(400));
    const leaked: string[] = [];
    for (const type of ['lr-virtual-scroll', 'lr-load-more', 'lr-visible-range-change']) el.addEventListener(type, () => leaked.push(type));
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    for (const type of ['lr-virtual-scroll', 'lr-load-more']) list.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true }));
    el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!.scrollTop = 2000;
    await waitUntil(() => !texts(el).includes('Row 0') && texts(el).length > 0, 'rows followed the scroller');
    expect(leaked).to.deep.equal([]);
  });

  it('mounts and marks a row far outside the window for a search and for an anchor', async () => {
    const el = await mount(rows(400));
    expect(paths(el)).to.be.lessThan(200);
    expect(el.shadowRoot!.textContent!.includes('needle')).to.equal(false);
    expect(await el.search('needle')).to.equal(1);
    await waitUntil(() => el.shadowRoot!.querySelector('[data-active-match]')?.textContent?.includes('end'), 'match shown');
    expect(texts(el)).to.include('needle');

    const other = await mount(rows(400));
    expect(await other.scrollToAnchor({ kind: 'node-path', path: [400] })).to.equal(true);
    expect(other.shadowRoot!.querySelector('[part~="node"][data-active]')?.textContent).to.include('end');
  });

  it('gives up on a row whose document was replaced while it was being mounted', async () => {
    const el = await mount(rows(400));
    const moving = el.scrollToAnchor({ kind: 'node-path', path: [400] });
    await Promise.resolve();
    el.xml = rows(300, '<last>other</last>');
    expect(await moving).to.equal(false);
    await el.updateComplete;
    const searching = el.search('other');
    el.remove();
    await searching;
    expect(el.shadowRoot!.querySelector('[data-active-match]') === null).to.equal(true);
  });

  it('copies nothing after the viewer has left the page', async () => {
    const el = await mount(rows(300));
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
    const written: string[] = [];
    await withClipboard({ writeText: (text: string) => { written.push(text); return Promise.resolve(); } }, async () => {
      button.click();
      await waitUntil(() => written.length === 1);
      el.remove();
      button.click();
      await Promise.resolve();
    });
    expect(written.length).to.equal(1);
  });

  it('stops at its row limit in a view without virtual rows, and says so', async () => {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer max-rows="3" .xml=${rows(5)}></lr-xml-viewer>`);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-virtual-list') === null).to.equal(true);
    expect([paths(el), texts(el)], 'the root, one item and its text').to.deep.equal([2, ['Row 0']]);
    expect(el.shadowRoot!.querySelector('[part="limit"]')!.textContent).to.include('3');
  });
});
