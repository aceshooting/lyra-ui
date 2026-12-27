import { expect } from '@open-wc/testing';
import { loadWithMarkup } from '../../../../test/docx-viewer-fixtures.js';
import { nextFrame, twoFrames } from '../../../../test/frames.js';
import '../../lr-docx-viewer.js';
import type { LyraDocxViewer } from '../../lr-docx-viewer.js';
import { setDocxTextRuntimeLoaderForTest } from './docx-lazy-bridge.js';

/** Far more text around each part than the viewport shows. Inline sizes would not survive the viewer. */
const filler = '<p>text</p>'.repeat(20);
const markup = ['alpha', 'needle one', 'needle two', 'quoted text', 'cited text']
  .map((text, index) => `<div data-place="${index}"><h2>Part ${index}</h2>${filler}<p>${text}</p>${filler}</div>`).join('');

async function loaded(): Promise<LyraDocxViewer> {
  const { el, restore } = await loadWithMarkup(markup);
  restore();
  Object.assign(el, { maxHeight: '200px', anchorRetryIntervalMs: 5, anchorTimeoutMs: 100 });
  el.dataset['lrMotion'] = 'reduce';
  el.highlights = [{ id: 'cited', anchor: { kind: 'text-quote', quote: 'cited text' } }];
  await el.updateComplete;
  return el;
}

/** The part of the document in the middle of the viewport. */
function place(el: LyraDocxViewer): number {
  const body = el.shadowRoot!.querySelector('[part="body"]')!.getBoundingClientRect();
  const parts = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-place]')];
  return parts.findIndex((part) => part.getBoundingClientRect().bottom > body.top + body.height / 2);
}

/** Everything that moves the viewer. Each starts its request and names the part it asks for. */
const ways: Record<string, (el: LyraDocxViewer) => { place: number; done: Promise<unknown> }> = {
  'a heading jump': (el) => ({ place: 0, done: el.scrollToAnchor({ kind: 'fragment', id: 'part-0' }) }),
  'a quote jump': (el) => ({ place: 3, done: el.scrollToAnchor({ kind: 'text-quote', quote: 'quoted text' }) }),
  'a highlight jump': (el) => ({ place: 4, done: el.scrollToAnchor('cited') }),
  'a search': (el) => ({ place: 1, done: el.search('needle') }),
  'a search step': (el) => ({ place: 2, done: el.searchNext() }),
};

describe('lr-docx-viewer: the newest request decides the place', () => {
  afterEach(() => { setDocxTextRuntimeLoaderForTest(); });

  for (const [older, startOlder] of Object.entries(ways)) {
    for (const [newer, startNewer] of Object.entries(ways)) {
      if (older === newer) continue;
      it(`${newer} after ${older}`, async () => {
        const el = await loaded();
        if ([older, newer].includes('a search step')) await el.search('needle');
        const first = startOlder(el);
        const second = startNewer(el);
        await Promise.all([first.done, second.done]);
        await twoFrames();
        expect(place(el)).to.equal(second.place);
      });
    }
  }

  for (const [newer, startNewer] of Object.entries(ways)) {
    if (newer === 'a search') continue;
    it(`${newer} from a listener of a search`, async () => {
      const el = await loaded();
      let chosen: ReturnType<typeof startNewer> | undefined;
      el.addEventListener('lr-search-change', () => { chosen = startNewer(el); }, { once: true });
      await el.search('needle');
      await chosen!.done;
      await nextFrame();
      expect(place(el)).to.equal(chosen!.place);
    });
  }
});
