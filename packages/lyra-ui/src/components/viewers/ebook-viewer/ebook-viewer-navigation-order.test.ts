import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { deferred, fakeBookWithFeatures, stubFetch } from '../../../../test/ebook-viewer-fixtures.js';
import '../../lr-ebook-viewer.js';
import type { LyraEbookViewer } from '../../lr-ebook-viewer.js';
import { __setEpubJsForTesting } from './ebook-loader.js';

const cfi = (chapter: number): string => `epubcfi(/6/2!/4/ch${chapter}.xhtml)`;
const TEXTS = { 'ch1.xhtml': 'plain', 'ch2.xhtml': 'needle', 'ch3.xhtml': 'needle', 'ch4.xhtml': 'quoted' };

/** A book whose displays and scans of its first chapter end only when a test says so. */
async function heldBook(location = '') {
  const fake = fakeBookWithFeatures(TEXTS);
  const shown: string[] = [];
  const waits: { kind: 'scan' | 'display'; resolve(): void; reject(): void }[] = [];
  let hold = false;
  const wait = async (kind: 'scan' | 'display'): Promise<void> => {
    if (!hold) return;
    const gate = deferred<void>();
    waits.push({ kind, resolve: () => gate.resolve(), reject: () => gate.reject(new Error('late failure')) });
    await gate.promise;
  };
  // The peer runs its displays in the order of the calls, so the last call decides the place.
  const move = (target: string): Promise<void> => { shown.push(target); return wait('display'); };
  Object.assign(fake.rendition, {
    display: (target?: string) => target ? move(target) : Promise.resolve(),
    next: () => move('next'),
    prev: () => move('previous'),
  });
  fake.book.spine.spineItems[0]!.load = () => wait('scan');
  __setEpubJsForTesting(fake.factory as never);
  const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub" location=${location}></lr-ebook-viewer>`);
  const errors: unknown[] = [];
  el.addEventListener('lr-render-error', () => errors.push('render'));
  await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'book ready');
  Object.assign(el, { anchorRetryIntervalMs: 5, anchorTimeoutMs: 100 });
  return { el, fake, shown, waits, errors, hold: (value: boolean) => { hold = value; } };
}
type Held = Awaited<ReturnType<typeof heldBook>>;

const button = (el: LyraEbookViewer, name: string): HTMLButtonElement =>
  el.shadowRoot!.querySelector<HTMLButtonElement>(`[part~="${name}-button"]`)!;

/** Everything that moves the viewer. Each starts its request and returns the place it asks for. */
const ways: Record<string, (held: Held) => string> = {
  'the location property': ({ el }) => { el.location = 'ch9.xhtml'; return 'ch9.xhtml'; },
  'the next button': ({ el }) => { button(el, 'next').click(); return 'next'; },
  'the previous button': ({ el }) => { button(el, 'previous').click(); return 'previous'; },
  'a cfi jump': ({ el }) => { void el.scrollToAnchor({ kind: 'cfi', cfi: cfi(7) }); return cfi(7); },
  'a quote jump': ({ el }) => { void el.scrollToAnchor({ kind: 'text-quote', quote: 'quoted' }); return cfi(4); },
  'a search': ({ el }) => { void el.search('needle'); return cfi(2); },
  'a search step': ({ el }) => { void el.searchNext(); return cfi(3); },
  'a link inside the book': ({ fake, shown }) => {
    shown.push('link');
    fake.relocate({ start: { cfi: cfi(8), href: 'ch8.xhtml' } });
    return 'link';
  },
};
const searches = ['a search', 'a search step'];

async function prepare(...names: string[]): Promise<Held> {
  const held = await heldBook();
  if (names.includes('a search step')) await held.el.search('needle');
  // Ends the wait for the relocation of the opening or searched place, as the peer would.
  held.fake.relocate({ start: { cfi: cfi(1), href: 'ch1.xhtml' } });
  await held.el.updateComplete;
  held.shown.length = 0;
  return held;
}

async function finish(held: Held, place: string, label: string, errors: string[] = []): Promise<void> {
  held.hold(false);
  for (let round = 0; round < 3; round++) {
    for (const wait of held.waits.splice(0)) wait.resolve();
    await twoFrames();
  }
  expect({ place: held.shown.at(-1), errors: held.errors }, label).to.deep.equal({ place, errors });
}

describe('lr-ebook-viewer: the newest request decides the place', () => {
  let restore: () => void;
  beforeEach(() => { restore = stubFetch(); });
  afterEach(() => { restore(); __setEpubJsForTesting(undefined); });

  for (const [older, startOlder] of Object.entries(ways)) {
    for (const [newer, startNewer] of Object.entries(ways)) {
      if (older === newer) continue;
      it(`${newer} after ${older}`, async () => {
        for (const end of ['resolve', 'reject'] as const) {
          for (const olderFirst of [true, false]) {
            const held = await prepare(older, newer);
            held.hold(true);
            startOlder(held);
            await twoFrames();
            const pending = held.waits.splice(0);
            const place = startNewer(held);
            await twoFrames();
            const newest = held.waits.splice(0);
            held.hold(false);
            const endOlder = (): void => {
              // A failed scan goes on with the next chapter; a failed display ends the request.
              for (const wait of pending) wait[end]();
            };
            const endNewer = (): void => { for (const wait of newest) wait.resolve(); };
            for (const step of olderFirst ? [endOlder, endNewer] : [endNewer, endOlder]) {
              step();
              await twoFrames();
            }
            // The peer names no cause, so a move during a pending display counts as the end of that one.
            const failed = end === 'reject' && newer === 'a link inside the book'
              && pending.some(({ kind }) => kind === 'display');
            await finish(held, place, `${end}, ${olderFirst ? 'older' : 'newer'} first`, failed ? ['render'] : []);
          }
        }
        const together = await prepare(older, newer);
        startOlder(together);
        await finish(together, startNewer(together), 'both in one task');
      });
    }
  }

  for (const older of searches) {
    for (const [newer, startNewer] of Object.entries(ways)) {
      if (older === newer) continue;
      it(`${newer} from a listener of ${older}`, async () => {
        const held = await prepare(older);
        let place = '';
        held.el.addEventListener('lr-search-change', () => { place = startNewer(held); }, { once: true });
        ways[older]!(held);
        await twoFrames();
        await finish(held, place, 'listener');
      });
    }
  }

  for (const [name, query, errors] of [
    ['fails alone', undefined, ['render']],
    ['fails while a search without a match runs', 'absent', []],
    ['fails after a search has moved', 'needle', []],
  ] as const) {
    it(`reports the result of a jump that ${name}`, async () => {
      const held = await prepare();
      const seen: boolean[] = [];
      held.el.addEventListener('lr-anchor-result', (event) => { seen.push(event.detail.found); });
      held.hold(true);
      const jump = held.el.scrollToAnchor({ kind: 'cfi', cfi: cfi(5) });
      await waitUntil(() => held.waits.length > 0, 'the jump displays its place');
      const [display] = held.waits.splice(0);
      if (query === 'needle') held.hold(false);
      if (query) void held.el.search(query);
      await twoFrames();
      display!.reject();
      const answer = await jump;
      await twoFrames();
      expect({ answer, seen, errors: held.errors }).to.deep.equal({ answer: false, seen: [false], errors });
      for (const wait of held.waits.splice(0)) wait.resolve();
    });
  }

  it('reports the result of a jump without a book when the render fails', async () => {
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
    const seen: boolean[] = [];
    el.addEventListener('lr-anchor-result', (event) => { seen.push(event.detail.found); });
    // What a failed render does to the jump that waits for it. Lit would report a real one a second
    // time, as an unhandled rejection of the next update.
    Object.defineProperty(el, 'updateComplete', { configurable: true, get() {
      Reflect.deleteProperty(el, 'updateComplete');
      return Promise.reject(new Error('render failure'));
    } });
    expect(await el.scrollToAnchor({ kind: 'cfi', cfi: cfi(5) })).to.equal(false);
    expect(seen).to.deep.equal([false]);
  });

  it('a replaced book does not answer for a search of the former one', async () => {
    const held = await prepare();
    held.hold(true);
    const search = held.el.search('needle');
    await waitUntil(() => held.waits.length > 0, 'the scan waits for a chapter');
    const next = fakeBookWithFeatures({ 'ch1.xhtml': 'beta' });
    let opened = false;
    next.book.renderTo = () => { opened = true; return next.rendition; };
    __setEpubJsForTesting(next.factory as never);
    held.hold(false);
    held.el.src = 'https://example.test/next.epub';
    await held.el.updateComplete;
    await waitUntil(() => opened && held.el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'next book');
    expect(await held.el.search('beta')).to.equal(1);
    held.waits[0]!.resolve();
    expect(await search).to.equal(0);
  });

  for (const before of ['a display that failed', 'a book that opened at its location'] as const) {
    it(`a link inside the book during a search, after ${before}`, async () => {
      const failed = before === 'a display that failed';
      const held = failed ? await prepare() : await heldBook(cfi(1));
      held.hold(true);
      if (failed) {
        held.el.location = 'ch9.xhtml';
        await held.el.updateComplete;
        held.waits.shift()!.reject();
        await twoFrames();
      } else held.fake.relocate({ start: { cfi: cfi(1), href: 'ch1.xhtml' } });
      held.shown.length = 0;
      const search = held.el.search('needle');
      await waitUntil(() => held.waits.length > 0, 'the scan waits for a chapter');
      held.fake.relocate({ start: { cfi: cfi(8), href: 'ch8.xhtml' } });
      held.waits.shift()!.resolve();
      expect(await search).to.equal(2);
      expect(held.shown).to.deep.equal([]);
    });
  }

  it('a link inside the book during a search, after a display that a newer one replaced', async () => {
    const held = await prepare();
    held.hold(true);
    for (const place of ['ch8.xhtml', 'ch9.xhtml']) {
      held.el.location = place;
      await held.el.updateComplete;
    }
    for (const wait of held.waits.splice(0)) wait.resolve();
    await twoFrames();
    // One report for both, with the start of the page.
    held.fake.relocate({ start: { cfi: cfi(9), href: 'ch9.xhtml' } });
    held.shown.length = 0;
    const search = held.el.search('needle');
    await waitUntil(() => held.waits.length > 0, 'the scan waits for a chapter');
    held.fake.relocate({ start: { cfi: cfi(7), href: 'ch7.xhtml' } });
    held.waits.shift()!.resolve();
    expect(await search).to.equal(2);
    expect(held.shown).to.deep.equal([]);
  });

  const dismissals: Record<string, (el: LyraEbookViewer) => void> = {
    'clearSearch()': (el) => el.clearSearch(),
    'an empty search': (el) => void el.search(''),
    'a search without a match': (el) => void el.search('absent'),
  };
  for (const [name, dismiss] of Object.entries(dismissals)) {
    it(`${name} keeps the place shown before a match that still opens`, async () => {
      const held = await prepare();
      const open = async (): Promise<void> => {
        held.shown.length = 0;
        void held.el.search('needle');
        await waitUntil(() => held.shown.at(-1) === cfi(2), 'the match opens');
      };
      await open();
      held.hold(true);
      void held.el.searchNext();
      await waitUntil(() => held.waits.length === 1, 'the next match opens');
      dismiss(held.el);
      // The dismissed match arrives before the way back ends; a repeat must not take it for the place.
      held.fake.relocate({ start: { cfi: cfi(3), href: 'ch3.xhtml' } });
      dismiss(held.el);
      await finish(held, cfi(2), 'dismissed twice');
      held.fake.relocate({ start: { cfi: cfi(1), href: 'ch1.xhtml' } });
      await open();
      await twoFrames();
      dismiss(held.el);
      await finish(held, cfi(2), 'an opened match stays');
      held.hold(true);
      void held.el.search('needle');
      await waitUntil(() => held.waits.some(({ kind }) => kind === 'scan'), 'the scan waits');
      held.waits.shift()!.resolve();
      await waitUntil(() => held.waits.some(({ kind }) => kind === 'display'), 'the match opens again');
      held.el.location = 'ch9.xhtml';
      dismiss(held.el);
      await finish(held, 'ch9.xhtml', 'a newer place stays');
    });
  }

  for (const reported of [false, true]) {
    for (const first of ['a search', 'a cfi jump']) {
      it(`a dismissed match goes back to the place of ${first} ${reported ? 'after' : 'before'} its relocation`, async () => {
        const held = await prepare();
        const place = ways[first]!(held);
        await waitUntil(() => held.shown.at(-1) === place, 'the first place is shown');
        await twoFrames();
        if (reported) held.fake.relocate({ start: { cfi: place, href: 'first.xhtml' } });
        held.hold(true);
        if (first === 'a search') void held.el.searchNext();
        else void held.el.search('needle');
        await waitUntil(() => held.waits.length > 0, 'the next request waits');
        if (first !== 'a search') held.waits.shift()!.resolve();
        await waitUntil(() => held.waits.some(({ kind }) => kind === 'display'), 'the next match opens');
        held.el.clearSearch();
        await finish(held, place, 'dismissed');
      });
    }
  }

  for (const [name, reports, link] of [
    ['late relocations of a dismissed match and of the way back do not end the search that replaced it', [3, 1], false],
    ['a link wins over the search that replaced a match which the peer never reports', [1], true],
  ] as const) it(name, async () => {
    const held = await prepare('a search step');
    held.hold(true);
    void held.el.searchNext();
    await waitUntil(() => held.waits.length === 1, 'the next match opens');
    void held.el.search('quoted');
    await waitUntil(() => held.waits.length === 3, 'the way back and the scan run');
    const scan = held.waits.findIndex(({ kind }) => kind === 'scan');
    const [pending] = held.waits.splice(scan, 1);
    for (const wait of held.waits.splice(0)) wait.resolve();
    await twoFrames();
    for (const chapter of reports) held.fake.relocate({ start: { cfi: cfi(chapter), href: `ch${chapter}.xhtml` } });
    const place = link ? ways['a link inside the book']!(held) : cfi(4);
    held.waits.push(pending!);
    await finish(held, place, 'the newest request is shown');
  });

  it('reports a failed way back from a match that an empty search dismissed', async () => {
    const held = await prepare('a search step');
    held.hold(true);
    void held.el.searchNext();
    await waitUntil(() => held.waits.length === 1, 'the next match opens');
    void held.el.search('');
    await waitUntil(() => held.waits.length === 2, 'the way back runs');
    held.waits.shift()!.resolve();
    await twoFrames();
    held.waits.shift()!.reject();
    await twoFrames();
    expect(held.errors).to.deep.equal(['render']);
  });

  it('leaves a match that still opens when a repeat of its search finds nothing', async () => {
    const held = await prepare('a search step');
    held.hold(true);
    void held.el.searchNext();
    await waitUntil(() => held.waits.length === 1, 'the next match opens');
    for (const item of held.fake.book.spine.spineItems) item.load = () => Promise.reject(new Error('unreadable chapter'));
    expect(await held.el.search('needle')).to.equal(0);
    await finish(held, cfi(1), 'the repeat found nothing');
  });

  it('the newest request still reports its own failure', async () => {
    const held = await prepare();
    held.hold(true);
    held.el.location = 'ch9.xhtml';
    await held.el.updateComplete;
    const failed = oneEvent(held.el, 'lr-render-error');
    held.waits[0]!.reject();
    await failed;
    expect(held.errors).to.deep.equal(['render']);
  });
});
