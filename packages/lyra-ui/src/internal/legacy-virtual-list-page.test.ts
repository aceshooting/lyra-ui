import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../components/lr-json-viewer.js';
import '../components/lr-xml-viewer.js';
import '../components/lr-diff-view.js';
import '../components/lr-virtual-list.js';

type Viewer = HTMLElement & { withWindowing: boolean; readonly updateComplete: Promise<boolean> };
const COUNT = 600;
const numbers = Array.from({ length: COUNT }, (_, index) => index);
const viewers: Record<string, { row: string; fill: (el: Viewer) => void }> = {
  'lr-json-viewer': { row: '[part~="row"]', fill: (el) => Object.assign(el, { data: numbers.map((index) => `item ${index}`) }) },
  'lr-xml-viewer': {
    row: '[part~="text"]',
    fill: (el) => Object.assign(el, { xml: `<list>${numbers.map((index) => `<i>item ${index}</i>`).join('')}</list>` }),
  },
  'lr-diff-view': {
    row: '[part~="line"]',
    fill: (el) => Object.assign(el, { oldText: '', newText: numbers.map((index) => `item ${index}`).join('\n') }),
  },
};

for (const [name, { row, fill }] of Object.entries(viewers)) {
  describe(`${name} with-windowing`, () => {
    const mount = async (on: boolean, style = '') => {
      const box = await fixture<HTMLElement>(html`<div style=${style}></div>`);
      const el = document.createElement(name) as Viewer;
      el.withWindowing = on;
      fill(el);
      box.append(el);
      await el.updateComplete;
      const rows = (): Element[] => [...el.shadowRoot!.querySelectorAll(row)];
      const has = (index: number): boolean => rows().some((entry) => new RegExp(`item ${index}(?!\\d)`).test(entry.textContent ?? ''));
      const windowed = (): Promise<void> => waitUntil(() => rows().length > 0 && rows().length < 200 && has(0), 'only rows near the viewport');
      return { box, el, rows, has, windowed };
    };
    afterEach(() => window.scrollTo(0, 0));

    it('mounts every row of a scrolling page without it', async () => {
      const { el, rows } = await mount(false);
      expect(el.hasAttribute('with-windowing')).to.equal(false);
      expect(rows().length).to.be.at.least(COUNT);
      window.dispatchEvent(new Event('beforeprint'));
      window.dispatchEvent(new Event('afterprint'));
      await el.updateComplete;
      expect(rows().length).to.be.at.least(COUNT);
    });

    it('follows the page, also after a reconnect', async () => {
      const { box, el, has, rows, windowed } = await mount(true);
      await windowed();
      for (let round = 0; round < 2; round += 1) {
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
        await waitUntil(() => {
          window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
          return has(COUNT - 1);
        }, 'the last row');
        expect(rows().length).to.be.lessThan(200);
        el.remove();
        window.scrollTo(0, 0);
        box.append(el);
        await windowed();
      }
    });

    it('follows the box that scrolls, not one that grows with its content', async () => {
      const { box, el, has, windowed } = await mount(true, 'height:300px;overflow:auto');
      const inner = document.createElement('div');
      inner.style.overflow = 'auto';
      box.append(inner);
      inner.append(el);
      await windowed();
      await waitUntil(() => {
        box.scrollTop = box.scrollHeight;
        return has(COUNT - 1);
      }, 'the last row');
    });

    it('prints every row and returns to the rows near the viewport', async () => {
      const { el, rows, windowed } = await mount(true);
      await windowed();
      await el.updateComplete;
      window.dispatchEvent(new Event('beforeprint'));
      expect(rows().length).to.be.at.least(COUNT);
      window.dispatchEvent(new Event('afterprint'));
      await windowed();
      await el.updateComplete;
      el.remove();
      await nextFrame();
      window.dispatchEvent(new Event('beforeprint'));
      expect(rows().length).to.be.lessThan(200);
    });

    it('can be switched on and off', async () => {
      const { el, rows, windowed } = await mount(false);
      el.withWindowing = true;
      await windowed();
      el.withWindowing = false;
      await el.updateComplete;
      expect(rows().length).to.be.at.least(COUNT);
    });
  });
}
