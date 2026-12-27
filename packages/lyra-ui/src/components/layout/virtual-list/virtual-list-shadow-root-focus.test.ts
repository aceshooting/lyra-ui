import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-page-rail.js';
import '../../lr-virtual-list.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';

const frames = async (count: number): Promise<void> => {
  for (let index = 0; index < count; index += 1) await nextFrame();
};

for (const mode of ['open', 'closed'] as const) {
  describe(`a virtual list in a shadow root that is ${mode}`, () => {
    const place = async <E extends HTMLElement>(tagName: string, setUp: (el: E) => void): Promise<E> => {
      const host = await fixture<HTMLElement>(html`<div></div>`);
      const el = document.createElement(tagName) as E;
      setUp(el);
      host.attachShadow({ mode }).append(el);
      await frames(8);
      return el;
    };
    const mount = (): Promise<LyraVirtualList> => place<LyraVirtualList>('lr-virtual-list', (el) => {
      el.style.setProperty('--lr-virtual-list-height', '200px');
      el.rowHeight = 40;
      el.keyFunction = (item) => String(item);
      el.renderItem = (item) => html`<button>${item}</button>`;
      el.items = Array.from({ length: 200 }, (_, index) => index);
    });
    const button = (el: LyraVirtualList, text: string): HTMLButtonElement =>
      [...el.shadowRoot!.querySelectorAll('button')].find((candidate) => candidate.textContent === text)!;

    it('keeps the focused row while it is scrolled out of view', async () => {
      const el = await mount();
      button(el, '1').focus();
      el.scrollToIndex(150, { align: 'start', behavior: 'instant' });
      await frames(6);
      expect(el.shadowRoot!.activeElement?.textContent).to.equal('1');
    });

    it('keeps the focus when the rows change their order', async () => {
      const el = await mount();
      button(el, '1').focus();
      el.items = [3, 2, 1, 0];
      await frames(6);
      expect(el.shadowRoot!.activeElement?.textContent).to.equal('1');
    });

    it('focuses the last page of a page rail with tall pages on End', async () => {
      const rail = await place<HTMLElement & { pageCount: number }>('lr-page-rail', (el) => {
        el.pageCount = 500;
        el.style.cssText = '--lr-page-rail-height:400px;width:220px';
      });
      const list = rail.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
      const pages = (): HTMLElement[] => [...list.shadowRoot!.querySelectorAll<HTMLElement>('[part~="page"]')];
      const rowOf = (page: Element | null | undefined): string | undefined =>
        page?.closest<HTMLElement>('[data-row-index]')?.dataset['rowIndex'];
      await waitUntil(() => pages().length > 0, 'pages shown');
      pages()[0]!.focus();
      await sendKeys({ press: 'End' });
      await frames(20);
      expect(rowOf(list.shadowRoot!.activeElement)).to.equal('499');
      expect(pages().filter((page) => page.tabIndex === 0).map(rowOf)).to.deep.equal(['499']);
    });
  });
}
