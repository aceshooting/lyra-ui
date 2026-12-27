import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { nextFrame } from '../../../../test/frames.js';
import { deferred, fakeModule, stubFetch } from '../../../../test/pptx-viewer-fixtures.js';
import '../../lr-pptx-viewer.js';
import type { LyraPptxViewer } from '../../lr-pptx-viewer.js';
import type { PptxTextSearchResult } from './pptx-loader.js';

const quote = { slideIndex: 3, nodeId: 'title', text: 'needle four', matchStart: 0, matchEnd: 6 } as PptxTextSearchResult;

/** A five-slide deck whose navigation to slide four waits until `release()`. */
async function heldDeck() {
  const deck = fakeModule(5, [quote]);
  const restore = stubFetch();
  const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
  try {
    el.loadRenderer = async () => deck.module;
    const loaded = oneEvent(el, 'lr-load');
    el.src = 'https://example.test/deck.pptx';
    await loaded;
    await el.updateComplete;
  } finally { restore(); }
  Object.assign(el, { anchorRetryIntervalMs: 5, anchorTimeoutMs: 500 });
  const gate = deferred<void>();
  let waiting = false;
  const go = deck.viewer.goToSlide.bind(deck.viewer);
  deck.viewer.goToSlide = async (index: number, ...rest: []) => {
    if (index === 3) { waiting = true; await gate.promise; }
    await go(index, ...rest);
  };
  return { el, deck, release: () => gate.resolve(), reached: () => waitUntil(() => waiting, 'navigation is running') };
}

const changes: Record<string, (el: LyraPptxViewer) => unknown> = {
  page: (el) => { el.page = 2; },
  'goToSlide()': (el) => el.goToSlide(1),
  'the next button': (el) => { el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"], [part~="next"]')!.click(); },
};

describe('lr-pptx-viewer slide changes newer than a jump or search', () => {
  for (const [name, change] of Object.entries(changes)) {
    for (const action of ['text-quote jump', 'search'] as const) {
      it(`${name} wins over a running ${action}`, async () => {
        const { el, deck, release, reached } = await heldDeck();
        const running = action === 'search'
          ? el.search('needle')
          : el.scrollToAnchor({ kind: 'text-quote', quote: 'needle four' });
        await reached();
        change(el);
        await waitUntil(() => deck.viewer.currentSlideIndex === 1, 'the newer slide is shown');
        release();
        const result = await running;
        expect(result).to.equal(action === 'search' ? 1 : false);
        await el.updateComplete;
        await nextFrame();
        await waitUntil(() => deck.viewer.currentSlideIndex === 1 && el.page === 2, 'the newer slide stays');
        expect(deck.calls.highlightSearchResult).to.equal(0);
      });
    }
  }

  it('a page set back to the shown slide wins over the slide still being opened', async () => {
    const { el, deck, release, reached } = await heldDeck();
    el.page = 4;
    await reached();
    el.page = 1;
    await el.updateComplete;
    release();
    await waitUntil(() => deck.calls.goToSlide >= 3, 'the older slide landed and was replaced');
    expect(deck.viewer.currentSlideIndex).to.equal(0);
    expect(el.page).to.equal(1);
  });

  for (const action of ['page jump', 'search'] as const) {
    it(`a ${action} requested after a page in the same task wins over it`, async () => {
      const { el, deck, release, reached } = await heldDeck();
      el.page = 2;
      const newer = action === 'search' ? el.search('needle') : el.scrollToAnchor({ kind: 'page', page: 4 });
      await reached();
      // The page has had every chance to be shown before the newer request ends.
      await el.updateComplete;
      await nextFrame();
      release();
      expect(await newer).to.equal(action === 'search' ? 1 : true);
      await el.updateComplete;
      await nextFrame();
      expect(deck.viewer.currentSlideIndex).to.equal(3);
      expect(el.page).to.equal(4);
    });
  }

  it('an older navigation that lands last gives way to the newer slide', async () => {
    const { el, deck, release, reached } = await heldDeck();
    const older = el.goToSlide(3);
    await reached();
    await el.goToSlide(1);
    release();
    await older;
    expect(deck.viewer.currentSlideIndex).to.equal(1);
    expect(el.page).to.equal(2);
  });

  it('an anchor assigned together with a page still wins', async () => {
    const { el, release } = await heldDeck();
    release();
    el.page = 2;
    el.anchor = { kind: 'page', page: 4 };
    await waitUntil(() => el.page === 4, 'the anchor assigned with the page is applied');
  });

  it('an older quote jump does not scroll after a newer page jump when its text code arrives late', async () => {
    const { el } = await heldDeck();
    const gate = deferred<void>();
    let requested = false;
    let applied = 0;
    Object.assign(el, { textRuntime: undefined, textRuntimePromise: undefined });
    el.loadTextRuntime = async () => {
      requested = true;
      await gate.promise;
      return {
        PptxTextRuntime: class {
          syncRoot(): void {}
          release(): void {}
          applyMountedAnchor(): boolean { applied++; return true; }
        },
      } as never;
    };
    const older = el.scrollToAnchor({ kind: 'fragment', id: 'first' });
    await waitUntil(() => requested, 'the text code is requested');
    expect(await el.scrollToAnchor({ kind: 'page', page: 2 })).to.equal(true);
    gate.resolve();
    expect(await older).to.equal(false);
    expect(applied).to.equal(0);
    expect(el.page).to.equal(2);
  });
});
