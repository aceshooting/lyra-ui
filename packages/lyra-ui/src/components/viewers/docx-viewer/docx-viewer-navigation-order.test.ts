import { expect, oneEvent, waitUntil } from '@open-wc/testing';
import { BUFFER, loadWithMarkup, stubFetch } from '../../../../test/docx-viewer-fixtures.js';
import { nextFrame, twoFrames } from '../../../../test/frames.js';
import '../../lr-docx-viewer.js';
import type { LyraDocxViewer } from '../../lr-docx-viewer.js';
import { setDocxTextRuntimeLoaderForTest } from './docx-lazy-bridge.js';

/** Far more text around each part than the viewport shows. Inline sizes would not survive the viewer. */
const filler = '<p>text</p>'.repeat(20);
const markup = ['alpha', 'needle one', 'needle two', 'quoted text', 'cited text', 'assigned text', 'marked text']
  .map((text, index) => `<div data-place="${index}"><h2>Part ${index}</h2>${filler}<p>${text}</p>${filler}</div>`).join('');

function highlightButtons(el: LyraDocxViewer): HTMLButtonElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="highlight-action"]')];
}

const heading = (index: number) => ({ kind: 'fragment', id: `part-${index}` }) as const;

async function loaded(): Promise<LyraDocxViewer> {
  const { el, restore } = await loadWithMarkup(markup);
  restore();
  Object.assign(el, { maxHeight: '200px', anchorRetryIntervalMs: 5, anchorTimeoutMs: 100 });
  el.dataset['lrMotion'] = 'reduce';
  el.highlights = ['cited', 'marked'].map((id) => ({ id, anchor: { kind: 'text-quote' as const, quote: `${id} text` } }));
  await waitUntil(() => highlightButtons(el).length === 2);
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
  'an assigned anchor': (el) => {
    el.anchor = heading(5);
    return { place: 5, done: el.updateComplete.then(() => twoFrames()) };
  },
  'a highlight click': (el) => {
    highlightButtons(el)[1]!.click();
    return { place: 6, done: el.updateComplete };
  },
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

  function searchEvents(el: LyraDocxViewer): string[] {
    const events: string[] = [];
    el.addEventListener('lr-search-change', ({ detail }) => { events.push(`${detail.query}:${detail.matchCount}`); });
    return events;
  }

  for (const query of ['nothing', '']) {
    it(`a search for "${query}" ends the search before it`, async () => {
      const el = await loaded();
      await el.scrollToAnchor(heading(4));
      const events = searchEvents(el);
      expect(await Promise.all([el.search('needle'), el.search(query)])).to.deep.equal([0, 0]);
      await twoFrames();
      expect(events).to.deep.equal([`${query}:0`]);
      expect(place(el)).to.equal(4);
    });

    for (const [name, start] of [
      ['search', (el: LyraDocxViewer) => el.search('needle')],
      ['search step', (el: LyraDocxViewer) => el.searchNext()],
    ] as const) {
      it(`a search for "${query}" from a listener ends the ${name} that called it`, async () => {
        const el = await loaded();
        if (name === 'search step') await el.search('needle');
        await el.scrollToAnchor(heading(4));
        let replacement: Promise<number> | undefined;
        el.addEventListener('lr-search-change', () => { replacement = el.search(query); }, { once: true });
        expect(Number(await start(el))).to.equal(0);
        expect(await replacement).to.equal(0);
        await twoFrames();
        expect(place(el)).to.equal(4);
        expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(0);
      });
    }
  }

  it('a search without a match leaves the jump before it alone', async () => {
    const el = await loaded();
    el.anchor = heading(5);
    expect(await el.search('nothing')).to.equal(0);
    await el.updateComplete;
    await twoFrames();
    expect(place(el)).to.equal(5);
  });

  describe('while the text code still loads', () => {
    async function waiting(): Promise<{ el: LyraDocxViewer; release: () => Promise<void> }> {
      const code = await import('./docx-text-runtime.js');
      let arrive!: (loaded: typeof code) => void;
      let attempts = 0;
      setDocxTextRuntimeLoaderForTest(() => (++attempts === 1
        ? Promise.reject(new Error('chunk unavailable'))
        : new Promise((resolve) => { arrive = resolve; })));
      const { el, restore } = await loadWithMarkup(markup);
      restore();
      Object.assign(el, { maxHeight: '200px', anchorRetryIntervalMs: 5, anchorTimeoutMs: 100 });
      el.dataset['lrMotion'] = 'reduce';
      await el.updateComplete;
      return {
        el,
        release: async () => {
          await waitUntil(() => arrive !== undefined);
          arrive(code);
          await twoFrames();
        },
      };
    }

    it('a jump that a jump without a target replaced does not scroll', async () => {
      const { el, release } = await waiting();
      const older = el.scrollToAnchor(heading(3));
      await nextFrame();
      expect(await el.scrollToAnchor('missing')).to.equal(false);
      await release();
      expect(await older).to.equal(false);
      expect(place(el)).to.equal(0);
    });

    it('an anchor that was cleared does not scroll', async () => {
      const { el, release } = await waiting();
      el.anchor = heading(3);
      await nextFrame();
      el.anchor = null;
      await release();
      expect(place(el)).to.equal(0);
    });

    it('only the last of several searches runs', async () => {
      const { el, release } = await waiting();
      const events = searchEvents(el);
      const results = Promise.all([el.search('needle'), el.search('cited'), el.search('nothing')]);
      await release();
      expect(await results).to.deep.equal([0, 0, 0]);
      expect(events).to.deep.equal(['nothing:0']);
      expect(place(el)).to.equal(0);
    });
  });

  for (const assigned of [heading(5), null]) {
    it(`a jump called after ${assigned ? 'an anchor' : 'null'} was assigned wins over the later update`, async () => {
      const el = await loaded();
      if (!assigned) {
        el.anchor = heading(5);
        await oneEvent(el, 'lr-anchor-result');
      }
      el.anchor = assigned;
      expect(await el.scrollToAnchor(heading(3))).to.equal(true);
      await twoFrames();
      expect(place(el)).to.equal(3);
    });
  }

  it('the same anchor jumps again after it was cleared', async () => {
    const el = await loaded();
    const anchor = heading(5);
    for (let round = 0; round < 2; round++) {
      const result = oneEvent(el, 'lr-anchor-result');
      el.anchor = anchor;
      expect((await result).detail.found).to.equal(true);
      expect(place(el)).to.equal(5);
      el.anchor = null;
      await el.scrollToAnchor(heading(0));
      expect(place(el)).to.equal(0);
    }
  });

  for (const between of ['nothing', 'a search', 'a jump']) {
    it(`an anchor assigned together with a new document lands there, with ${between} in between`, async () => {
      const el = await loaded();
      Object.assign(el, { anchorTimeoutMs: 3000 });
      const restore = stubFetch(BUFFER);
      try {
        const result = oneEvent(el, 'lr-anchor-result');
        el.anchor = heading(5);
        if (between === 'a search') void el.search('needle');
        if (between === 'a jump') void el.scrollToAnchor(heading(3));
        el.src = 'https://example.test/next.docx';
        expect((await result).detail.found).to.equal(true);
        await twoFrames();
        expect(place(el)).to.equal(5);
      } finally {
        restore();
      }
    });
  }

  it('an assigned anchor survives a move of the viewer before its update', async () => {
    const el = await loaded();
    const parent = el.parentElement!;
    const result = oneEvent(el, 'lr-anchor-result');
    el.anchor = heading(5);
    void el.search('nothing');
    el.remove();
    parent.append(el);
    expect((await result).detail.found).to.equal(true);
    expect(place(el)).to.equal(5);
  });

  it('a search started while the locale changes is not replaced by the repeated older one', async () => {
    const el = await loaded();
    await el.search('needle');
    el.lang = 'en-GB';
    await el.updateComplete;
    const events = searchEvents(el);
    expect(await el.search('cited')).to.equal(1);
    await twoFrames();
    expect(events.at(-1)).to.equal('cited:1');
    expect(place(el)).to.equal(4);
  });
});
