import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { nextFrame } from '../../../../test/frames.js';
import { deferred, fakeModule, stubFetch, zipWithDeclaredSize } from '../../../../test/pptx-viewer-fixtures.js';
import '../../lr-pptx-viewer.js';
import type { LyraPptxViewer } from '../../lr-pptx-viewer.js';
import { NavigationIntent } from '../../../internal/navigation-intent.js';
import { PptxSlideDriver } from './pptx-slide-driver.js';
import type { PptxTextSearchResult, PptxViewerAdapter } from './pptx-loader.js';

const START = 5;
const match = (slideIndex: number, text: string): PptxTextSearchResult =>
  ({ slideIndex, nodeId: 'title', text, matchStart: 0, matchEnd: text.length }) as PptxTextSearchResult;

/** A deck at slide `START` whose slide requests end only when a test says so. */
async function heldDeck() {
  const deck = fakeModule(13);
  const { viewer } = deck;
  viewer.searchText = (query) => query === 'needle' ? [match(4, 'needle'), match(11, 'needle')] : [match(10, 'quote')];
  const restore = stubFetch();
  const errors: string[] = [];
  const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
  try {
    el.loadRenderer = async () => deck.module;
    const loaded = oneEvent(el, 'lr-load');
    el.src = 'https://example.test/deck.pptx';
    await loaded;
  } finally { restore(); }
  Object.assign(el, { anchorRetryIntervalMs: 5, anchorTimeoutMs: 40 });
  el.addEventListener('lr-render-error', () => errors.push('render'));
  el.highlights = [{ id: 'cited', anchor: { kind: 'page', page: 10 } }];
  const show = (index: number): void => {
    viewer.currentSlideIndex = index;
    viewer.dispatchEvent(new CustomEvent('slidechange', { detail: { index } }));
  };
  const calls: { index: number; show(): void; resolve(): void; reject(): void }[] = [];
  let held = false;
  viewer.goToSlide = async (index: number) => {
    if (!held) { show(index); return; }
    const gate = deferred<void>();
    calls.push({
      index, show: () => show(index), resolve: () => gate.resolve(),
      reject: () => gate.reject(new DOMException('superseded', 'AbortError')),
    });
    await gate.promise;
  };
  await el.goToSlide(START);
  // The peer answers first and reports the slide once more when its animated scroll arrives.
  show(START);
  await el.updateComplete;
  return { el, deck, calls, errors, show, hold: (value: boolean) => { held = value; } };
}
type Held = Awaited<ReturnType<typeof heldDeck>>;

/** Everything that moves the viewer. Each starts its request and returns the slide it asks for. */
const ways: Record<string, (held: Held) => number> = {
  'the page property': ({ el }) => { el.page = 9; return 8; },
  'goToSlide()': ({ el }) => { void el.goToSlide(2); return 2; },
  'the next button': ({ el, deck }) => {
    const next = deck.viewer.currentSlideIndex + 1;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"], [part~="next"]')!.click();
    return next;
  },
  'a page jump': ({ el }) => { void el.scrollToAnchor({ kind: 'page', page: 4 }); return 3; },
  'a quote jump': ({ el }) => { void el.scrollToAnchor({ kind: 'text-quote', quote: 'quote' }); return 10; },
  'a highlight jump': ({ el }) => { void el.scrollToAnchor('cited'); return 9; },
  'a search': ({ el }) => { void el.search('needle'); return 4; },
  'a search step': ({ el }) => { void el.searchNext(); return 11; },
};
/** The reader's own moves. With a scroll input even a slide on the way of a request is one. */
const readers: Record<string, (held: Held) => number> = {
  'the reader scrolling': ({ show }) => { show(0); return 0; },
  'the reader pressing PageDown': (held) => {
    stage(held).dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, composed: true }));
    held.show(7);
    return 7;
  },
  'the reader dragging the scrollbar': (held) => {
    const { right, top } = stage(held).getBoundingClientRect();
    stage(held).dispatchEvent(new PointerEvent('pointerdown', { clientX: right + 1, clientY: top + 5, bubbles: true, composed: true }));
    held.show(7);
    return 7;
  },
};
Object.assign(ways, readers);
function stage({ el }: Held): HTMLElement { return el.shadowRoot!.querySelector<HTMLElement>('[part~="container"]')!; }
const searches = ['a search', 'a search step'];

/** How the renderer ends both requests; the newer one must decide the slide each time. */
type Call = Held['calls'][number] | undefined;
const done = (call: Call): void => { call?.show(); call?.resolve(); };
const endings: Record<string, ((older: Call, newer: Call) => void)[]> = {
  'the older one ends last': [(_, newer) => done(newer), (older) => done(older)],
  'the older one fails last': [(_, newer) => done(newer), (older) => older?.reject()],
  'the older one ends while the shown newer one is pending': [
    (_, newer) => newer?.show(), (older) => done(older), (_, newer) => newer?.resolve(),
  ],
  'the older one ends first': [(older) => done(older), (_, newer) => done(newer)],
  'the older one fails first': [(older) => older?.reject(), (_, newer) => done(newer)],
};

async function settle({ el, calls, hold }: Held): Promise<void> {
  hold(false);
  for (let round = 0; round < 3; round++) {
    // Requests the viewer made in answer to the endings, such as going back to the newer slide.
    for (const call of calls.splice(0)) done(call);
    await el.updateComplete;
    await nextFrame();
  }
}

function expectSlide({ el, deck, errors }: Held, index: number, label: string): void {
  expect({ slide: deck.viewer.currentSlideIndex, page: el.page, status: el.pageViewerSnapshot.status, errors }, label)
    .to.deep.equal({ slide: index, page: index + 1, status: 'ready', errors: [] });
}

async function prepare(...names: string[]): Promise<Held> {
  const held = await heldDeck();
  if (names.includes('a search step')) await held.el.search('needle');
  return held;
}

describe('lr-pptx-viewer: the newest request decides the slide', () => {
  for (const [older, startOlder] of Object.entries(ways)) {
    for (const [newer, startNewer] of Object.entries(ways)) {
      if (older === newer) continue;
      it(`${newer} after ${older}`, async () => {
        for (const [ending, steps] of Object.entries(endings)) {
          const held = await prepare(older, newer);
          held.hold(true);
          const start = async (way: (held: Held) => number) => {
            const index = way(held);
            const asked = (): Call => held.calls.find((call) => call.index === index);
            if (!Object.values(readers).includes(way)) await waitUntil(asked, 'the renderer is asked for the slide');
            return { index, call: asked() };
          };
          const first = await start(startOlder);
          const second = await start(startNewer);
          held.calls.length = 0;
          for (const step of steps) {
            step(first.call, second.call);
            await nextFrame();
          }
          await settle(held);
          expectSlide(held, second.index, ending);
        }
        const together = await prepare(older, newer);
        startOlder(together);
        const index = startNewer(together);
        await settle(together);
        expectSlide(together, index, 'both in one task');
      });
    }

    it(`a replaced deck is not touched by ${older}`, async () => {
      for (const end of ['resolve', 'reject'] as const) {
        const held = await prepare(older);
        held.hold(true);
        startOlder(held);
        await nextFrame();
        await nextFrame();
        const next = fakeModule(3);
        const restore = stubFetch();
        try {
          held.el.loadRenderer = async () => next.module;
          const loaded = oneEvent(held.el, 'lr-load');
          held.el.src = 'https://example.test/next.pptx';
          await loaded;
        } finally { restore(); }
        for (const call of held.calls.splice(0)) call[end]();
        await settle(held);
        expect(next.viewer.currentSlideIndex).to.equal(0);
        expect(held.el.page).to.equal(1);
        expect(held.errors).to.deep.equal([]);
      }
    });
  }

  for (const older of searches) {
    for (const [newer, startNewer] of Object.entries(ways)) {
      if (older === newer) continue;
      it(`${newer} from a listener of ${older}`, async () => {
        const held = await prepare(older);
        let index = -1;
        held.el.addEventListener('lr-search-change', () => { index = startNewer(held); }, { once: true });
        ways[older]!(held);
        await settle(held);
        expectSlide(held, index, 'listener');
      });
    }
  }

  /** Both requests of a pair ask for this slide. */
  const SAME = 8;
  const same: Record<string, (held: Held) => unknown> = {
    'the page property': ({ el }) => { el.page = SAME + 1; },
    'goToSlide()': ({ el }) => el.goToSlide(SAME),
    'a page jump': ({ el }) => el.scrollToAnchor({ kind: 'page', page: SAME + 1 }),
    'a quote jump': ({ el }) => el.scrollToAnchor({ kind: 'text-quote', quote: 'quote' }),
    'a highlight jump': ({ el }) => el.scrollToAnchor('cited'),
    'a search': ({ el }) => el.search('needle'),
    'a search step': ({ el }) => el.searchNext(),
  };
  /** The first match is slide `SAME`, or the second one where a step has to get there. */
  async function prepareSame(step: boolean, first = SAME): Promise<Held> {
    const held = await heldDeck();
    held.deck.viewer.searchText = (query) => query === 'needle'
      ? (step ? [match(4, 'needle'), match(SAME, 'needle')] : [match(first, 'needle')])
      : [match(SAME, 'quote')];
    held.el.highlights = [{ id: 'cited', anchor: { kind: 'page', page: SAME + 1 } }];
    if (step) await held.el.search('needle');
    await held.el.goToSlide(START);
    held.show(START);
    return held;
  }

  for (const [older, startOlder] of Object.entries(same)) {
    for (const [newer, startNewer] of Object.entries(same)) {
      // Repeating the assigned page is no change, and a step from another search goes to another match.
      if (older === newer ? older !== 'goToSlide()' && !older.endsWith('jump') && older !== 'a search'
        : searches.includes(older) && searches.includes(newer)) continue;
      it(`${newer} for the slide that ${older} is still opening`, async () => {
        for (const [ending, steps] of Object.entries(endings)) {
          const held = await prepareSame([older, newer].includes('a search step'));
          held.hold(true);
          void startOlder(held);
          await waitUntil(() => held.calls.length > 0, 'the older request is running');
          void startNewer(held);
          await waitUntil(() => held.calls.length > 1, 'the newer request has its own turn');
          const [first, second] = held.calls.splice(0);
          for (const step of steps) {
            step(first, second);
            await nextFrame();
          }
          await settle(held);
          expectSlide(held, SAME, ending);
        }
      });
    }
  }

  for (const older of searches) {
    for (const [newer, startNewer] of Object.entries(same)) {
      if (searches.includes(newer) && newer !== older) continue;
      it(`${newer} for the slide on which ${older} has failed`, async () => {
        const held = await prepareSame([older, newer].includes('a search step'));
        held.hold(true);
        const failing = same[older]!(held);
        await waitUntil(() => held.calls.length > 0, 'the older request is running');
        held.calls.splice(0)[0]!.reject();
        await failing;
        expect(held.deck.viewer.currentSlideIndex).to.equal(START);
        held.hold(false);
        // A step goes from the failed match to the first one; one more reaches the same slide.
        if (newer === 'a search step') await held.el.searchNext();
        await startNewer(held);
        await settle(held);
        expectSlide(held, SAME, 'after a failure');
      });
    }
  }

  for (const [newer, startNewer] of Object.entries(same)) {
    if (searches.includes(newer)) continue;
    it(`${newer} for the slide being opened, from a listener of a search`, async () => {
      const held = await prepareSame(false, 4);
      held.hold(true);
      void held.el.goToSlide(SAME);
      await waitUntil(() => held.calls.length > 0, 'the older request is running');
      held.el.addEventListener('lr-search-change', () => { void startNewer(held); }, { once: true });
      void held.el.search('needle');
      await nextFrame();
      await settle(held);
      expectSlide(held, SAME, 'listener');
    });
  }

  it('a search or jump that finds nothing leaves the page requested before it', async () => {
    const held = await heldDeck();
    held.deck.viewer.searchText = () => [];
    held.el.page = 3;
    expect(await held.el.search('absent')).to.equal(0);
    await settle(held);
    expectSlide(held, 2, 'search');
    held.el.page = 4;
    expect(await held.el.scrollToAnchor({ kind: 'fragment', id: 'absent' })).to.equal(false);
    expectSlide(held, 3, 'jump');
  });

  it('a highlight that arrives after a newer slide change is dropped', async () => {
    const held = await heldDeck();
    const gate = deferred<void>();
    let disposed = 0;
    let asked = false;
    held.deck.viewer.highlightSearchResult = async () => {
      asked = true;
      await gate.promise;
      return { dispose: () => { disposed++; } };
    };
    const search = held.el.search('needle');
    await waitUntil(() => asked, 'the highlight is requested');
    await held.el.goToSlide(0);
    gate.resolve();
    expect(await search).to.equal(2);
    expect(disposed).to.equal(1);
    expectSlide(held, 0, 'highlight');
  });

  it('a repeated notification of the shown slide keeps the search highlight', async () => {
    const held = await heldDeck();
    const gate = deferred<void>();
    let disposed = 0;
    let asked = false;
    held.deck.viewer.highlightSearchResult = async () => {
      asked = true;
      await gate.promise;
      return { dispose: () => { disposed++; } };
    };
    const search = held.el.search('needle');
    await waitUntil(() => asked, 'the highlight is requested');
    held.show(4);
    held.show(4);
    gate.resolve();
    await search;
    expect(disposed).to.equal(0);
  });

  it('the newest request waits until the renderer is back on its slide', async () => {
    const held = await heldDeck();
    held.hold(true);
    void held.el.goToSlide(3);
    let highlighted = -1;
    held.deck.viewer.highlightSearchResult = async () => { highlighted = held.deck.viewer.currentSlideIndex; return null as never; };
    const search = held.el.search('needle');
    const [older, newer] = held.calls.splice(0);
    newer!.show();
    done(older);
    newer!.resolve();
    await waitUntil(() => held.calls.length > 0, 'the renderer is sent back');
    done(held.calls.splice(0)[0]);
    expect(await search).to.equal(2);
    expect(highlighted).to.equal(4);
    expectSlide(held, 4, 'repair');
  });

  it('a slide chosen by a listener of the slide change gets no highlight of the older match', async () => {
    const held = await heldDeck();
    const { viewer } = held.deck;
    // This renderer moves without an event of its own.
    viewer.goToSlide = async (index: number) => { viewer.currentSlideIndex = index; };
    let highlighted = 0;
    viewer.highlightSearchResult = async () => { highlighted++; return null as never; };
    held.el.addEventListener('lr-slide-change', () => { void held.el.goToSlide(8); }, { once: true });
    await held.el.search('needle');
    await settle(held);
    expect(highlighted).to.equal(0);
    expectSlide(held, 8, 'listener');
  });

  it('a replaced renderer is neither read nor listened to', async () => {
    const held = await heldDeck();
    const { viewer } = held.deck;
    held.hold(true);
    const older = held.el.goToSlide(2);
    const newer = held.el.goToSlide(3);
    const [first, second] = held.calls.splice(0);
    done(second);
    await newer;
    const changes: number[] = [];
    held.el.addEventListener('lr-slide-change', (event) => changes.push(event.detail.index));
    const next = fakeModule(3);
    held.el.loadRenderer = async () => next.module;
    const loaded = oneEvent(held.el, 'lr-load');
    held.el.data = zipWithDeclaredSize();
    held.show(8);
    await loaded;
    const last = viewer.currentSlideIndex;
    let reads = 0;
    Object.defineProperty(viewer, 'currentSlideIndex', { configurable: true, get: () => { reads++; return last; } });
    first!.resolve();
    await older;
    expect(reads).to.equal(0);
    expect(changes).to.not.include(8);
  });

  it('an animated scroll through other slides is not taken for the reader', async () => {
    const held = await heldDeck();
    const gate = deferred<void>();
    // Like the peer, which answers before its animated scroll passes the slides on the way.
    await held.el.goToSlide(9);
    const original = held.el.loadTextRuntime;
    Object.assign(held.el, { textRuntime: undefined, textRuntimePromise: undefined });
    held.el.loadTextRuntime = async () => { await gate.promise; return original(); };
    const jump = held.el.scrollToAnchor({ kind: 'text-quote', quote: 'absent' });
    held.deck.viewer.searchText = () => [match(9, 'absent')];
    held.show(6);
    held.show(8);
    held.show(9);
    gate.resolve();
    await jump;
    expectSlide(held, 9, 'animation');
    held.show(8);
    held.show(6);
    held.hold(true);
    await settle(held);
    expectSlide(held, 6, 'the reader scrolls back');
  });

  const callOffs: Record<string, (held: Held) => unknown> = {
    'clearing it': ({ el }) => el.clearSearch(),
    'a search without a match': ({ el }) => el.search('absent'),
    'an empty search': ({ el }) => el.search(' '),
  };
  for (const [name, callOff] of Object.entries(callOffs)) {
    it(`a search that is still opening its slide leaves the reader there after ${name}`, async () => {
      for (const end of [done, (call: Call) => call?.reject()]) {
        const held = await heldDeck();
        held.deck.viewer.searchText = (query) => query === 'needle' ? [match(4, 'needle')] : [];
        held.hold(true);
        void held.el.search('needle');
        const [call] = held.calls.splice(0);
        void callOff(held);
        end(call);
        await nextFrame();
        void callOff(held); // once more, while the viewer goes back
        await settle(held);
        expectSlide(held, START, name);
      }
      const held = await heldDeck();
      held.deck.viewer.searchText = (query) => query === 'needle' ? [match(4, 'needle')] : [];
      held.hold(true);
      void held.el.search('needle');
      void held.el.scrollToAnchor({ kind: 'page', page: 9 });
      void callOff(held);
      await nextFrame();
      await settle(held);
      expectSlide(held, 8, 'a jump requested in between');
    });
  }

  for (const [name, next] of [
    ['another search', (el: LyraPptxViewer) => el.search('quote')],
    ['a search step', (el: LyraPptxViewer) => el.searchNext()],
  ] as const) {
    it(`clearing ${name} does not go back to the match of the search before it`, async () => {
      const held = await heldDeck();
      held.hold(true);
      void held.el.search('needle');
      const [first] = held.calls.splice(0);
      void next(held.el);
      const [second] = held.calls.splice(0);
      done(first);
      await nextFrame();
      held.el.clearSearch();
      done(second);
      await nextFrame();
      await settle(held);
      expectSlide(held, START, name);
    });
  }

  it('clearing a search does not go back to a match whose slide failed to open', async () => {
    const held = await heldDeck();
    held.hold(true);
    const failed = held.el.search('needle');
    held.calls.splice(0)[0]!.reject();
    await failed;
    void held.el.search('quote');
    const [call] = held.calls.splice(0);
    held.el.clearSearch();
    done(call);
    await nextFrame();
    await settle(held);
    expectSlide(held, START, 'after a failed match');
  });

  it('reports no slide of a presentation that a state listener has replaced', async () => {
    const { el } = await heldDeck();
    const slides: number[] = [];
    el.addEventListener('lr-slide-change', (event) => slides.push(event.detail.index));
    el.addEventListener('lr-page-change', (event) => slides.push(event.detail.page - 1));
    el.addEventListener('lr-page-viewer-state-change', () => { el.data = zipWithDeclaredSize(1); }, { once: true });
    void el.goToSlide(2);
    await el.updateComplete;
    expect(slides).to.not.include(2);
  });

  it('names the slide that is shown when a state listener chooses another one', async () => {
    for (const [choose, expected] of [
      [(el: LyraPptxViewer) => { el.page = 3; }, ['page 2', 'slide 2', 'page 3', 'slide 3']],
      [(el: LyraPptxViewer) => { void el.goToSlide(2); }, ['slide 3']],
    ] as const) {
      const held = await heldDeck();
      const { el } = held;
      const events: string[] = [];
      el.addEventListener('lr-page-change', (event) => events.push(`page ${event.detail.page}`));
      el.addEventListener('lr-slide-change', (event) => events.push(`slide ${event.detail.index + 1}`));
      el.addEventListener('lr-page-viewer-state-change', () => choose(el), { once: true });
      el.page = 2;
      await el.updateComplete;
      await settle(held);
      expectSlide(held, 2, expected.join());
      expect(events.filter((name) => expected.length > 1 || name.startsWith('slide'))).to.deep.equal(expected);
    }
  });

  it('a late answer of a released renderer changes nothing', async () => {
    const gates = [deferred<void>(), deferred<void>()];
    const viewer = { currentSlideIndex: 0, goToSlide: () => gates[0]!.promise } as unknown as PptxViewerAdapter;
    const navigation = new NavigationIntent<PptxViewerAdapter>(() => viewer);
    for (const end of ['resolve', 'reject'] as const) {
      const failures: unknown[] = [];
      const driver = new PptxSlideDriver(() => true, () => ({}));
      const moved = driver.drive(viewer, navigation.begin(), 1, (error) => failures.push(error));
      driver.release();
      expect(driver.pendingIndex(viewer)).to.equal(undefined);
      gates.shift()![end](undefined);
      expect(await moved).to.equal(false);
      expect(failures).to.deep.equal([]);
    }
  });

  it('a late answer of a released renderer does not wait for the next one', async () => {
    const renderer = () => {
      const gates: ReturnType<typeof deferred<void>>[] = [];
      const viewer = { currentSlideIndex: 0, goToSlide: () => { gates.push(deferred<void>()); return gates.at(-1)!.promise; } };
      return { gates, viewer: viewer as unknown as PptxViewerAdapter };
    };
    const [old, next] = [renderer(), renderer()];
    const navigation = new NavigationIntent<PptxViewerAdapter>(() => next.viewer);
    const driver = new PptxSlideDriver(() => true, () => ({}));
    const drive = (viewer: PptxViewerAdapter, index: number) => driver.drive(viewer, navigation.begin(), index, () => {});
    const moved = drive(old.viewer, 1);
    driver.release();
    void drive(next.viewer, 2);
    void drive(next.viewer, 3);
    next.gates[1]!.resolve();
    await nextFrame();
    next.gates[0]!.resolve();
    await nextFrame();
    expect(next.gates.length, 'the next renderer is sent back to its slide').to.equal(3);
    old.gates[0]!.resolve();
    expect(await Promise.race([moved, nextFrame().then(() => 'waits')])).to.equal(false);
  });

  it('the newest request still reports its own failure', async () => {
    const held = await heldDeck();
    held.hold(true);
    void held.el.goToSlide(2);
    void held.el.goToSlide(3);
    held.calls[0]!.resolve();
    held.calls[1]!.reject();
    await settle(held);
    expect(held.errors).to.deep.equal(['render']);
    expect(held.el.pageViewerSnapshot.status).to.equal('error');
  });
});
