import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-page-rail.js';
import type { LyraPageRail, PageThumbnailSource } from '../../lr-page-rail.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';

const frame = (): Promise<void> => new Promise(resolve => requestAnimationFrame(() => resolve()));
const list = (el: LyraPageRail) => el.shadowRoot!.querySelector('lr-virtual-list')!;
const pages = (el: LyraPageRail): HTMLElement[] => [...list(el).shadowRoot!.querySelectorAll<HTMLElement>('[part~="page"]')];
const focused = (el: LyraPageRail): string | null | undefined => list(el).shadowRoot!.activeElement?.closest('[data-row-index]')?.getAttribute('data-row-index');
const press = (el: LyraPageRail, key: string): void => {
  list(el).shadowRoot!.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
};
async function mount(count: number, height = 400): Promise<LyraPageRail> {
  const el = await fixture<LyraPageRail>(html`<lr-page-rail page-count=${count} style="block-size: ${height}px"></lr-page-rail>`);
  await waitUntil(() => pages(el).length > 0, 'pages shown');
  await frame();
  return el;
}

describe('lr-page-rail focus and foreign data', () => {
  it('moves focus by one viewport of pages, and by a single page when a row is taller than the rail', async () => {
    const tall = await mount(200, 600);
    pages(tall)[0]!.focus();
    press(tall, 'PageDown');
    await waitUntil(() => Number(focused(tall)) > 0, 'tall rail moved');
    const step = Number(focused(tall));
    const row = list(tall).shadowRoot!.querySelector('[data-row-index]')!.getBoundingClientRect().height;
    expect(step).to.equal(Math.max(1, Math.floor(list(tall).getBoundingClientRect().height / row)));

    const short = await mount(200);
    list(short).style.blockSize = '40px';
    await frame();
    expect(list(short).getBoundingClientRect().height).to.be.lessThan(pages(short)[0]!.getBoundingClientRect().height);
    pages(short)[0]!.focus();
    press(short, 'PageDown');
    await waitUntil(() => focused(short) === '1', `short rail moved by one, not to ${focused(short)}`);
  });

  it('gives up a jump to a distant page once the rail leaves the document or the pages change', async () => {
    const el = await mount(500);
    pages(el)[0]!.focus();
    press(el, 'End');
    await el.updateComplete;
    el.remove();
    await frame();
    await frame();
    expect(list(el).shadowRoot!.activeElement === null).to.equal(true);

    // Fewer pages while the jump is under way: its target is gone, so focus stays where it was.
    const other = await mount(500);
    pages(other)[0]!.focus();
    press(other, 'End');
    other.pageCount = 300;
    for (let index = 0; index < 8; index += 1) {
      await frame();
      expect(focused(other), `frame ${index}`).to.equal('0');
    }
  });

  it('ignores page and state events that are not about the bound viewer', async () => {
    const snapshot = { identity: 1, status: 'ready', page: 2, pageCount: 3 };
    const viewer = Object.assign(new EventTarget(), { page: 2, pageViewerSnapshot: snapshot }) as unknown as PageThumbnailSource & EventTarget;
    const el = await fixture<LyraPageRail>(html`<lr-page-rail .viewer=${viewer}></lr-page-rail>`);
    await waitUntil(() => pages(el).length === 3, 'snapshot pages');
    viewer.dispatchEvent(new CustomEvent('lr-page-change', { detail: { page: 3 } }));
    viewer.dispatchEvent(new CustomEvent('lr-load', { detail: { pageCount: 9 } }));
    await el.updateComplete;
    expect(el.page, 'the snapshot, not the event, is the source of the page').to.equal(2);
    expect(pages(el).length).to.equal(3);
  });

  it('skips a highlight without an anchor object', async () => {
    const highlights = [{ id: 'none', anchor: null }, { id: 'text', anchor: 'page-2' }, { id: 'ok', anchor: { kind: 'page', page: 1 } }] as unknown as LyraHighlight[];
    const el = await fixture<LyraPageRail>(html`<lr-page-rail page-count="2" .highlights=${highlights}></lr-page-rail>`);
    await waitUntil(() => pages(el).length === 2);
    expect(pages(el).map(page => page.getAttribute('aria-label'))).to.deep.equal(['Page 1, 1 highlighted passage', 'Page 2']);
  });

  it('keeps working after it is moved into another document', async () => {
    const holder = await fixture<HTMLIFrameElement>(html`<iframe title="other" style="inline-size: 300px; block-size: 400px"></iframe>`);
    const el = await mount(5);
    holder.contentDocument!.body.append(el);
    await el.updateComplete;
    await waitUntil(() => pages(el).length === 5, 'pages shown in the other document');
    pages(el)[0]!.focus();
    press(el, 'ArrowDown');
    await waitUntil(() => focused(el) === '1');
    el.remove();
  });
});
