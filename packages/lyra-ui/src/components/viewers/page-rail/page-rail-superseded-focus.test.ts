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

describe('lr-page-rail interrupted moves', () => {
  const settle = async (el: LyraPageRail): Promise<void> => {
    for (let index = 0; index < 10; index += 1) await frame();
    await list(el).updateComplete;
  };
  const start = async (): Promise<LyraPageRail> => {
    const el = await mount(500);
    pages(el)[0]!.focus();
    await el.updateComplete;
    await list(el).updateComplete;
    return el;
  };
  const visible = (el: LyraPageRail): boolean => {
    const row = list(el).shadowRoot!.activeElement!.getBoundingClientRect();
    const view = list(el).scrollContainer!.getBoundingClientRect();
    return row.bottom > view.top && row.top < view.bottom;
  };
  const stops = (el: LyraPageRail): (string | null | undefined)[] => pages(el).filter(page => page.tabIndex === 0)
    .map(page => page.closest('[data-row-index]')?.getAttribute('data-row-index'));

  for (const late of [false, true]) {
    it(`keeps one visible tab stop when the pages shrink ${late ? 'after the list updated' : 'in the same task'}`, async () => {
      const el = await start();
      press(el, 'End');
      if (late) {
        await el.updateComplete;
        await list(el).updateComplete;
      }
      el.pageCount = 300;
      await settle(el);
      expect(stops(el)).to.deep.equal([focused(el)]);
      expect(visible(el)).to.equal(true);
    });
  }

  for (const late of [false, true]) {
    it(`leaves the focus on a control that took it ${late ? 'while a page was being revealed' : 'in the same task'}`, async () => {
      const el = await start();
      const outside = document.createElement('button');
      outside.textContent = 'After';
      el.after(outside);
      try {
        press(el, 'End');
        if (late) {
          await el.updateComplete;
          await list(el).updateComplete;
        }
        outside.focus();
        await settle(el);
        expect(document.activeElement === outside).to.equal(true);
        expect(stops(el).length).to.equal(1);
      } finally {
        outside.remove();
      }
    });
  }

  it('moves focus to the last page also where a style sheet asks for smooth scrolling', async () => {
    const el = await fixture<LyraPageRail>(html`<lr-page-rail page-count="200" page="1" style="--lr-page-rail-height: 240px"></lr-page-rail>`);
    await waitUntil(() => pages(el).length > 0, 'pages shown');
    for (let index = 0; index < 10; index += 1) await frame();
    const scroller = list(el).scrollContainer!;
    scroller.style.scrollBehavior = 'smooth';
    pages(el)[0]!.focus();
    press(el, 'End');
    await waitUntil(() => focused(el) === '199', 'the last page has the focus', { timeout: 3000 });
    await settle(el);
    expect(getComputedStyle(scroller).scrollBehavior).to.equal('smooth');
    expect(focused(el)).to.equal('199');
    expect(stops(el)).to.deep.equal(['199']);
  });

  for (const mode of ['open', 'closed'] as const) {
    it(`moves focus inside a shadow root that is ${mode}, and leaves it on a neighbor there`, async () => {
      const host = await fixture<HTMLElement>(html`<div></div>`);
      const root = host.attachShadow({ mode });
      root.innerHTML = '<button>Neighbor</button><lr-page-rail page-count="500" style="block-size: 400px"></lr-page-rail>';
      const el = root.querySelector<LyraPageRail>('lr-page-rail')!;
      await el.updateComplete;
      await waitUntil(() => pages(el).length > 0, 'pages shown');
      await settle(el);
      pages(el)[0]!.focus();
      press(el, 'ArrowDown');
      await settle(el);
      expect([focused(el), ...stops(el)]).to.deep.equal(['1', '1']);
      press(el, 'End');
      await settle(el);
      expect([focused(el), ...stops(el)]).to.deep.equal(['499', '499']);
      press(el, 'Home');
      root.querySelector('button')!.focus();
      await settle(el);
      expect(root.activeElement?.localName).to.equal('button');
    });
  }

  it('shows the first page again when Home follows End at once', async () => {
    const el = await start();
    press(el, 'End');
    await el.updateComplete;
    await list(el).updateComplete;
    press(el, 'Home');
    await settle(el);
    expect(focused(el)).to.equal('0');
    expect(stops(el)).to.deep.equal(['0']);
    expect(visible(el)).to.equal(true);
  });
});
