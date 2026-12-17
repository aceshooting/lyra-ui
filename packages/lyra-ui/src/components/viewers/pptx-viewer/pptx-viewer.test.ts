import { sinkTexts } from '../../../../test/announcements.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import '../../lr-pptx-viewer.js';
import type { LyraPptxViewer } from '../../lr-pptx-viewer.js';
import type { PptxRendererModule, PptxTextSearchResult, PptxViewerApi } from './pptx-loader.js';
import { getDefaultDocumentRendererRegistry } from '../document-viewer/registry.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { VIEWER_SEARCH_WORK_LIMIT } from '../viewer-search-limits.js';
import '../../../translations/fr.js';
import { response, deferred, fakeModule, stubFetch } from '../../../../test/pptx-viewer-fixtures.js';

describe("styling", () => {
  it("changes both rendered slide buttons under real pointer hover", async () => {
    const fake = fakeModule();
    const restore = stubFetch();
    try {
      const el = await fixture<LyraPptxViewer>(html`
        <lr-pptx-viewer
          style="--lr-color-brand-quiet: rgb(1, 2, 3)"
        ></lr-pptx-viewer>
      `);
      el.loadRenderer = async () => fake.module;
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/deck.pptx';
      await loaded;

      const previous = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="previous-button"]')!;
      const next = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!;
      previous.style.transition = 'none';
      next.style.transition = 'none';
      for (const [enabled, disabled] of [[next, previous], [previous, next]] as const) {
        expect(disabled.disabled).to.equal(true);
        const resting = getComputedStyle(disabled).backgroundColor;
        await hoverUntilMatched(disabled, 'disabled pager button never registered :hover');
        expect(getComputedStyle(disabled).backgroundColor).to.equal(resting);

        expect(enabled.disabled).to.equal(false);
        el.style.removeProperty('--lr-viewer-pager-button-hover-bg');
        await hoverUntilMatched(enabled, 'enabled pager button never registered :hover');
        expect(getComputedStyle(enabled).backgroundColor).to.equal('rgb(1, 2, 3)');
        el.style.setProperty('--lr-viewer-pager-button-hover-bg', 'rgb(4, 5, 6)');
        expect(getComputedStyle(enabled).backgroundColor).to.equal('rgb(4, 5, 6)');
        enabled.click();
        await waitUntil(() => !disabled.disabled);
      }
    } finally {
      await resetMouse();
      restore();
    }
  });

  it('mirrors slide-navigation chevrons when inherited direction changes', async () => {
    const fake = fakeModule();
    const restore = stubFetch();
    try {
      const wrapper = await fixture<HTMLDivElement>(html`
        <div dir="ltr"><lr-pptx-viewer></lr-pptx-viewer></div>
      `);
      const el = wrapper.querySelector('lr-pptx-viewer') as LyraPptxViewer;
      el.loadRenderer = async () => fake.module;
      el.src = 'https://example.test/deck.pptx';
      await oneEvent(el, 'lr-load');
      const previous = el.shadowRoot!.querySelector('[part="previous-icon"]') as HTMLElement;
      const next = el.shadowRoot!.querySelector('[part="next-icon"]') as HTMLElement;
      const horizontalScale = (icon: HTMLElement): number => {
        const transform = getComputedStyle(icon).transform;
        return transform === 'none' ? 1 : new DOMMatrix(transform).a;
      };

      expect(horizontalScale(previous)).to.be.closeTo(-1, 0.001);
      expect(horizontalScale(next)).to.be.closeTo(1, 0.001);
      wrapper.dir = 'rtl';
      await waitUntil(() => horizontalScale(previous) > 0.99 && horizontalScale(next) < -0.99);
      expect(horizontalScale(previous)).to.be.closeTo(1, 0.001);
      expect(horizontalScale(next)).to.be.closeTo(-1, 0.001);
    } finally {
      restore();
    }
  });
});

describe("PPTX registry", () => {
  it("advertises every anchor kind the element resolves, page included, from the element entry", async () => {
    const definition = getDefaultDocumentRendererRegistry().get(
      "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    )!;
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    expect([...(definition.capabilities?.anchors ?? [])]).to.deep.equal([...el.anchorKinds]);
  });

  it("forwards document anchors/highlights and advertises its text contracts", () => {
    const definition = getDefaultDocumentRendererRegistry().get(
      "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    )!;
    const highlights: LyraHighlight[] = [
      { id: "h1", anchor: { kind: "text-quote", quote: "Ada" } },
    ];
    const anchor = { kind: "fragment" as const, id: "section-one" };
    const host = document.createElement("div");
    render(
      definition.render!({
        name: "deck.pptx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        src: "https://example.test/deck.pptx",
        anchor,
        highlights,
      }) as never,
      host
    );
    const rendered = host.querySelector("lr-pptx-viewer") as LyraPptxViewer;
    expect(rendered.anchor).to.deep.equal(anchor);
    expect(rendered.highlights).to.deep.equal(highlights);
    expect(definition.capabilities).to.deep.equal({
      anchors: ["text-quote", "fragment", "page"],
      search: true,
      textSelect: true,
    });
  });
});

// -- Document-renderer registry entry ---------------------------------------

it("registers a application/vnd.openxmlformats-officedocument.presentationml.presentation renderer whose matches() and render() behave as declared", async () => {
  const { getDefaultDocumentRendererRegistry } = await import(
    "../document-viewer/registry.js"
  );
  const def = getDefaultDocumentRendererRegistry().get(
    "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  );
  expect(def, "importing the module registers the renderer").to.exist;
  expect(
    def!.matches!({
      name: "Deck.PPTX",
      mimeType:
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      src: "https://example.test/f",
    }),
    "Deck.PPTX"
  ).to.be.true;
  expect(
    def!.matches!({
      name: "deck.pdf",
      mimeType: "application/pdf",
      src: "https://example.test/f",
    }),
    "deck.pdf"
  ).to.be.false;
  expect(
    def!.capabilities,
    "capabilities are declared for host feature-detection"
  ).to.exist;

  const host = (await fixture(
    html`<div>
      ${def!.render!({
        name: "Deck.PPTX",
        mimeType:
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        src: "https://example.test/f",
      })}
    </div>`
  )) as HTMLElement;
  expect(
    host.querySelector("lr-pptx-viewer"),
    "render() produces the viewer element"
  ).to.exist;
});

it("validates maxHeight before assigning the base custom property", async () => {
  const el = await fixture<LyraPptxViewer>(
    html`<lr-pptx-viewer></lr-pptx-viewer>`
  );
  el.maxHeight = "10rem;position:fixed";
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.style.position).to.equal("");
  expect(base.style.getPropertyValue("--lr-pptx-viewer-max-height")).to.equal(
    ""
  );
  el.maxHeight = "calc(10rem + 2px)";
  await el.updateComplete;
  expect(base.style.getPropertyValue("--lr-pptx-viewer-max-height")).to.equal(
    "calc(10rem + 2px)"
  );
});

async function loadDeck(el: LyraPptxViewer, src: string, calls: { open: number }): Promise<void> {
  let cleanup = () => {};
  const outcome = new Promise<void>((resolve, reject) => {
    const loaded = () => { cleanup(); resolve(); };
    const failed = (event: CustomEvent<{ error: unknown }>) => {
      cleanup();
      const error = event.detail.error;
      reject(new Error(JSON.stringify({
        errorName: error instanceof Error ? error.name : typeof error,
        errorMessage: error instanceof Error ? error.message : typeof error,
        peerOpenCalls: calls.open,
        status: el.pageViewerSnapshot.status,
      })));
    };
    cleanup = () => {
      el.removeEventListener('lr-load', loaded);
      el.removeEventListener('lr-render-error', failed);
    };
    el.addEventListener('lr-load', loaded);
    el.addEventListener('lr-render-error', failed);
  });
  try {
    el.src = src;
    await outcome;
  } finally { cleanup(); }
}

it('reports an anchor-search peer exception without leaking it into the view and supports the next anchor', async () => {
  const fake = fakeModule(2);
  const restore = stubFetch();
  try {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    el.loadRenderer = async () => fake.module;
    await loadDeck(el, 'https://example.test/anchor-peer-failure.pptx', fake.calls);
    expect(fake.calls.open).to.equal(1);
    const timing = el as unknown as {
      anchorTimeoutMs: number;
      anchorRetryIntervalMs: number;
    };
    timing.anchorTimeoutMs = 20;
    timing.anchorRetryIntervalMs = 2;
    const container = el.shadowRoot!.querySelector<HTMLElement>('[part="container"]')!;
    const goToSlide = fake.viewer.goToSlide;
    fake.viewer.goToSlide = async (index) => {
      await goToSlide(index);
      const paragraph = document.createElement('p');
      paragraph.textContent = index === 1 ? 'needle' : 'First slide';
      container.replaceChildren(paragraph);
    };
    fake.viewer.searchText = () => { throw new Error('private peer search detail'); };
    const diagnostic = oneEvent(el, 'lr-viewer-diagnostic');
    expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'needle' })).to.equal(false);
    expect((await diagnostic).detail.diagnostic).to.deep.include({ code: 'pptx-search-error', fatal: false, source: 'pptx-renderer' });
    expect(el.shadowRoot!.textContent?.includes('private peer search detail')).to.equal(false);
    fake.viewer.searchText = () => [{ slideIndex: 1, nodeId: 'found', matchStart: 0, matchEnd: 6, text: 'needle' }];
    expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'needle' })).to.equal(true);
    expect(el.page).to.equal(2);
    expect(fake.calls.goToSlide).to.equal(1);
    expect(container.textContent).to.equal('needle');
  } finally { restore(); }
});

it('removes a previous thumbnail placeholder only after a real replacement handle becomes ready', async () => {
  const fake = fakeModule(2);
  const restore = stubFetch();
  try {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    el.loadRenderer = async () => fake.module;
    await loadDeck(el, 'https://example.test/thumbnail-replacement.pptx', fake.calls);
    const target = await fixture<HTMLDivElement>(html`<div><span>Previous preview</span></div>`);
    const previous = target.firstElementChild!;
    const handle = await el.renderPageThumbnailToContainer(1, target, { width: 80 });
    if (!handle) throw new Error('Expected the public preview handle');
    try {
      expect(previous.isConnected).to.equal(false);
      expect(target.children.length).to.equal(1);
      expect(target.firstElementChild?.getAttribute('data-slide-index')).to.equal('0');
      expect(target.firstElementChild?.getAttribute('data-width')).to.equal('80');
    } finally { handle.dispose(); }
    expect(target.children.length).to.equal(0);
  } finally { restore(); }
});

it('ignores invalid slide indices before and after loading without changing the presentation', async () => {
  const fake = fakeModule(2), restore = stubFetch();
  try {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    await el.goToSlide(0); expect(fake.calls.goToSlide).to.equal(0);
    el.loadRenderer = async () => fake.module;
    await loadDeck(el, 'https://example.test/invalid-navigation.pptx', fake.calls);
    let changes = 0; el.addEventListener('lr-slide-change', () => changes++);
    for (const index of [-1, 0.5, NaN, Infinity, 2, Number.MAX_SAFE_INTEGER]) await el.goToSlide(index);
    expect(fake.calls.goToSlide).to.equal(0); expect(changes).to.equal(0);
    expect(el.pageViewerSnapshot).to.deep.include({ status: 'ready', page: 1, pageCount: 2 });
    await el.goToSlide(1); expect(el.page).to.equal(2); expect(changes).to.equal(1);
  } finally { restore(); }
});

it('reports an AbortError from the current navigation as a render failure', async () => {
  const fake = fakeModule(2), restore = stubFetch();
  try {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    el.loadRenderer = async () => fake.module;
    await loadDeck(el, 'https://example.test/aborted-navigation.pptx', fake.calls);
    fake.viewer.goToSlide = () => Promise.reject(new DOMException('Renderer stopped', 'AbortError'));
    const failed = oneEvent(el, 'lr-render-error');
    await el.goToSlide(1);
    await failed;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'the error state renders');
  } finally { restore(); }
});

it('announces each accepted slide change politely, but not the initial load', async () => {
  const fake = fakeModule(3), restore = stubFetch();
  try {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    el.loadRenderer = async () => fake.module;
    const before = sinkTexts().length;
    await loadDeck(el, 'https://example.test/announced-navigation.pptx', fake.calls);
    expect(sinkTexts().slice(before).filter((text) => text.startsWith('Slide'))).to.deep.equal([]);
    await el.goToSlide(1);
    await el.goToSlide(1);
    expect(sinkTexts().slice(before).filter((text) => text.startsWith('Slide'))).to.deep.equal(['Slide 2 of 3']);
  } finally { restore(); }
});

it('announces the final page when a slide-change listener redirects navigation', async () => {
  const fake = fakeModule(3), restore = stubFetch();
  try {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    el.loadRenderer = async () => fake.module;
    await loadDeck(el, 'https://example.test/redirected.pptx', fake.calls);
    const before = sinkTexts().length;
    el.addEventListener('lr-slide-change', () => { el.page = 3; }, { once: true });
    await el.goToSlide(1);
    await waitUntil(() => sinkTexts().slice(before).includes('Slide 3 of 3'), 'redirected page announced');
    expect(sinkTexts().slice(before)).not.to.include('Slide 2 of 3');
  } finally { restore(); }
});

for (const retirement of ['replaced', 'disconnected'] as const) {
  it(`contains an ${retirement} navigation rejection without damaging the current presentation`, async () => {
    const old = fakeModule(2), fresh = fakeModule(3), restore = stubFetch();
    const gate = deferred<void>(); let entered = false;
    const navigate = old.viewer.goToSlide;
    old.viewer.goToSlide = () => { entered = true; return gate.promise; };
    try {
      const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
      el.loadRenderer = async () => old.module;
      await loadDeck(el, 'https://example.test/old-navigation.pptx', old.calls);
      let errors = 0; el.addEventListener('lr-render-error', () => errors++);
      const pending = el.goToSlide(1); expect(entered).to.equal(true);
      if (retirement === 'replaced') {
        el.loadRenderer = async () => fresh.module;
        await loadDeck(el, 'https://example.test/fresh-navigation.pptx', fresh.calls);
      } else if (retirement === 'disconnected') {
        el.remove(); await waitUntil(() => old.calls.destroy === 1, 'removed presentation releases its renderer');
      }
      gate.reject(new DOMException('Cancelled slide', 'AbortError'));
      await pending; await el.updateComplete;
      expect(errors).to.equal(0);
      if (retirement === 'disconnected') {
        expect(el.pageViewerSnapshot.status).to.equal('idle'); expect(old.calls.destroy).to.equal(1);
      } else {
        expect(el.pageViewerSnapshot).to.deep.include({ status: 'ready', page: 1, pageCount: retirement === 'replaced' ? 3 : 2 });
        expect(fresh.calls.destroy).to.equal(0);
        old.viewer.goToSlide = navigate;
        await el.goToSlide(1); expect(el.page).to.equal(2);
      }
    } finally { gate.resolve(); old.viewer.goToSlide = navigate; restore(); }
  });
}

it('ignores an invalid renderer slide index after navigation and accepts a corrected index', async () => {
  const fake = fakeModule(2), restore = stubFetch();
  try {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    el.loadRenderer = async () => fake.module;
    await loadDeck(el, 'https://example.test/invalid-current-slide.pptx', fake.calls);
    const navigate = fake.viewer.goToSlide; let changes = 0;
    el.addEventListener('lr-slide-change', () => changes++);
    for (const index of [NaN, -1, 0.5, 2]) {
      fake.viewer.goToSlide = async () => { fake.viewer.currentSlideIndex = index; };
      await el.goToSlide(1);
      expect(el.pageViewerSnapshot.page).to.equal(1); expect(changes).to.equal(0);
    }
    fake.viewer.goToSlide = navigate;
    await el.goToSlide(1); expect(el.page).to.equal(2); expect(changes).to.equal(1);
  } finally { restore(); }
});

it('stops scanning candidates after the model-work budget and reports a partial match count', async () => {
  const match: PptxTextSearchResult = { slideIndex: 0, nodeId: 'n', matchStart: 0, matchEnd: 1,
    text: 'x'.repeat(VIEWER_SEARCH_WORK_LIMIT - 2) };
  let beyondLimitReads = 0;
  const results: unknown[] = [match, null];
  Object.defineProperty(results, '2', { get() { beyondLimitReads++; throw new Error('Search must stop at its budget'); } });
  const fake = fakeModule(1, results as PptxTextSearchResult[]), restore = stubFetch();
  try {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    el.loadRenderer = async () => fake.module;
    await loadDeck(el, 'https://example.test/search-budget.pptx', fake.calls);
    const changed = oneEvent(el, 'lr-search-change');
    expect(await el.search('x')).to.equal(1);
    expect((await changed).detail).to.deep.equal({ query: 'x', matchCount: 1, matchCountExact: false, activeIndex: 0 });
    expect(beyondLimitReads).to.equal(0); expect(fake.calls.highlightSearchResult).to.equal(1);
    el.clearSearch(); expect(el.pageViewerSnapshot.status).to.equal('ready');
  } finally { restore(); }
});

it('keeps a valid search usable when the renderer has no highlight handle', async () => {
  const fake = fakeModule(2, [{ slideIndex: 1, nodeId: 'match', text: 'needle', matchStart: 0, matchEnd: 6 }]);
  fake.viewer.highlightSearchResult = async () => null;
  const restore = stubFetch();
  try {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    el.loadRenderer = async () => fake.module;
    await loadDeck(el, 'https://example.test/no-highlight.pptx', fake.calls);
    let diagnostics = 0; el.addEventListener('lr-viewer-diagnostic', () => diagnostics++);
    expect(await el.search('needle')).to.equal(1); expect(el.page).to.equal(2);
    el.clearSearch();
    expect(await el.search('needle')).to.equal(1); expect(diagnostics).to.equal(0);
    expect(el.pageViewerSnapshot.status).to.equal('ready');
  } finally { restore(); }
});

for (const stage of ['response body', 'renderer open'] as const) {
  for (const retirement of ['aborted', 'replaced', 'disconnected'] as const) {
    it(`contains a ${retirement} ${stage} rejection without publishing an obsolete presentation error`, async () => {
      const original = window.fetch;
      const bytes = deferred<ArrayBuffer>(), opened = deferred<PptxViewerApi>();
      const fresh = fakeModule(3);
      let started = false, errors = 0, loads = 0;
      window.fetch = (url: RequestInfo | URL) => Promise.resolve(
        stage === 'response body' && String(url).includes('first.pptx')
          ? { ...response(), arrayBuffer() { started = true; return bytes.promise; } }
          : response(),
      );
      try {
        const element = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
        const pendingModule: PptxRendererModule = {
          PptxViewer: { open: () => { started = true; return opened.promise; } },
          RECOMMENDED_ZIP_LIMITS: { maxEntries: 10, maxEntryUncompressedBytes: 1024,
            maxTotalUncompressedBytes: 4096, maxMediaBytes: 4096, maxConcurrency: 1 },
        };
        element.loadRenderer = async () => stage === 'renderer open' ? pendingModule : fresh.module;
        element.addEventListener('lr-render-error', () => { errors++; });
        element.addEventListener('lr-load', () => { loads++; });
        element.src = 'https://example.test/first.pptx';
        await waitUntil(() => started, 'initial presentation reached the delayed stage');
        if (retirement === 'replaced') {
          element.loadRenderer = async () => fresh.module;
          const loaded = oneEvent(element, 'lr-load');
          element.src = 'https://example.test/second.pptx';
          await loaded;
        } else if (retirement === 'disconnected') {
          element.remove(); await aTimeout(0);
        } else {
          element.src = ''; await element.updateComplete; await aTimeout(0);
        }
        const error = retirement === 'aborted' ? new DOMException('Cancelled presentation', 'AbortError')
          : new Error('Retired presentation failure');
        if (stage === 'response body') bytes.reject(error);
        else opened.reject(error);
        await aTimeout(0); await element.updateComplete;
        expect(errors).to.equal(0);
        expect(loads).to.equal(retirement === 'replaced' ? 1 : 0);
        expect(element.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
        expect(fresh.calls.destroy).to.equal(0);
        if (retirement === 'replaced') {
          expect(element.pageViewerSnapshot).to.deep.include({ status: 'ready', page: 1, pageCount: 3 });
          await element.goToSlide(1);
          expect(element.pageViewerSnapshot.page).to.equal(2);
        }
      } finally { window.fetch = original; }
    });
  }
}

describe('lr-pptx-viewer load and search races', () => {
  const statusText = (el: LyraPptxViewer) => el.shadowRoot!.textContent ?? '';

  for (const failure of ['request', 'body'] as const) {
    it(`fails closed with the generic message when the deck ${failure} rejects`, async () => {
      const fake = fakeModule();
      const original = window.fetch;
      const cause = new Error('private transport detail');
      window.fetch = (() => failure === 'request' ? Promise.reject(cause)
        : Promise.resolve({ ok: true, status: 200, statusText: 'OK', arrayBuffer: () => Promise.reject(cause) } as unknown as Response)) as typeof window.fetch;
      try {
        const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
        el.loadRenderer = async () => fake.module;
        const failed = oneEvent(el, 'lr-render-error');
        el.src = 'https://example.test/deck.pptx';
        expect((await failed).detail.error === cause).to.equal(true);
        await el.updateComplete;
        expect(statusText(el)).to.include('Failed to load document.');
        expect(statusText(el)).not.to.include('private transport detail');
        expect(fake.calls.open).to.equal(0);
      } finally {
        window.fetch = original;
      }
    });
  }

  it('cancels the unread body of a rejected deck response', async () => {
    const fake = fakeModule();
    const original = window.fetch;
    let cancelled = 0;
    const body = new ReadableStream({ cancel() { cancelled++; } });
    window.fetch = (() => Promise.resolve(new Response(body, { status: 404 }))) as typeof window.fetch;
    try {
      const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
      el.loadRenderer = async () => fake.module;
      const failed = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/missing.pptx';
      await failed;
      await waitUntil(() => cancelled === 1, 'the response body was cancelled');
      expect(fake.calls.open).to.equal(0);
    } finally {
      window.fetch = original;
    }
  });

  it('does not open a deck whose viewer is detached while the slide container renders', async () => {
    const fake = fakeModule();
    const restore = stubFetch();
    try {
      const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
      el.loadRenderer = async () => fake.module;
      const parent = el.parentNode!;
      let loaded = false;
      const observer = new MutationObserver(() => {
        if (!loaded && el.isConnected && el.shadowRoot!.querySelector('[part="container"]')) el.remove();
      });
      observer.observe(el.shadowRoot!, { subtree: true, childList: true });
      el.addEventListener('lr-load', () => { loaded = true; });
      el.src = 'https://example.test/deck.pptx';
      await waitUntil(() => !el.isConnected, 'the mounted container rendered');
      observer.disconnect();
      await aTimeout(20);
      expect(fake.calls.open).to.equal(0);
      const reloaded = oneEvent(el, 'lr-load');
      parent.appendChild(el);
      await reloaded;
      expect(fake.calls.open).to.equal(1);
    } finally {
      restore();
    }
  });

  it('drops a failed search superseded while the renderer searched', async () => {
    const fake = fakeModule(3, []);
    const restore = stubFetch();
    try {
      const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
      el.loadRenderer = async () => fake.module;
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/deck.pptx';
      await loaded;
      const diagnostics: unknown[] = [];
      el.addEventListener('lr-viewer-diagnostic', event => diagnostics.push(event.detail.diagnostic));
      let newer: Promise<number> | undefined;
      fake.viewer.searchText = (query: string) => {
        if (query === 'older') { newer = el.search('newer'); throw new Error('renderer search failed'); }
        return [];
      };
      expect(await el.search('older')).to.equal(0);
      expect(await newer).to.equal(0);
      expect(diagnostics.length).to.equal(0);
    } finally {
      restore();
    }
  });

  it('lets only the replacement search navigate after a search-change listener reenters', async () => {
    const fake = fakeModule(2);
    fake.viewer.searchText = query => [0, 1].map(slideIndex => ({
      slideIndex, nodeId: String(slideIndex), text: query, matchStart: 0, matchEnd: query.length,
    }));
    const restore = stubFetch();
    try {
      const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
      el.loadRenderer = async () => fake.module;
      const loaded = oneEvent(el, 'lr-load');
      el.src = '/deck.pptx';
      await loaded;
      await el.search('first');
      const clears = fake.calls.clearSearchHighlights;
      const navigations = fake.calls.goToSlide;
      let replacement: Promise<number> | undefined;
      el.addEventListener('lr-search-change', () => { replacement = el.search('second'); }, { once: true });
      expect(await el.searchNext()).to.equal(false);
      await replacement;
      expect(fake.calls.goToSlide - navigations).to.equal(1);
      expect(fake.calls.clearSearchHighlights - clears).to.equal(2);
    } finally { restore(); }
  });

  it('replaces and disconnects a presentation even when renderer destruction throws', async () => {
    const fake = fakeModule();
    fake.viewer.destroy = () => { fake.calls.destroy++; throw new Error('destroy failed'); };
    const restore = stubFetch();
    try {
      const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
      el.loadRenderer = async () => fake.module;
      for (const src of ['/first.pptx', '/second.pptx']) {
        const loaded = oneEvent(el, 'lr-load');
        el.src = src;
        await loaded;
      }
      expect(fake.calls.destroy).to.equal(1);
      el.remove();
      await Promise.resolve();
      expect(fake.calls.destroy).to.equal(2);
      expect(el.pageViewerSnapshot.status).to.equal('idle');
    } finally { restore(); }
  });

  it('updates a persistent error when strings change', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    const failed = oneEvent(el, 'lr-render-error');
    el.src = 'javascript:void(0)';
    await failed;
    el.strings = { documentPreviewUrlNotAllowed: 'Changed message' };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('Changed message');
  });

  it('skips highlighting a match whose search was replaced while its slide opened', async () => {
    const match = (slideIndex: number, text: string): PptxTextSearchResult => ({ slideIndex, nodeId: `n${slideIndex}`, text, matchStart: 0, matchEnd: text.length });
    const fake = fakeModule(3, []);
    const restore = stubFetch();
    try {
      const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
      el.loadRenderer = async () => fake.module;
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/deck.pptx';
      await loaded;
      fake.viewer.searchText = (query: string) => [match(query === 'older' ? 2 : 1, query)];
      const open = fake.viewer.goToSlide;
      const slide = deferred<void>();
      let held = false;
      fake.viewer.goToSlide = async (index: number) => {
        if (!held) { held = true; await slide.promise; }
        return open(index);
      };
      const older = el.search('older');
      await waitUntil(() => held);
      expect(await el.search('newer')).to.equal(1);
      slide.resolve();
      expect(await older).to.equal(0);
      expect(fake.calls.highlighted.map(result => result.text)).to.deep.equal(['newer']);
    } finally {
      restore();
    }
  });
  it('declines a quote anchor when its slide never becomes current', async () => {
    const fake = fakeModule(3, [{ slideIndex: 2, nodeId: 'n2', matchStart: 0, matchEnd: 6, text: 'Target' }]);
    const restore = stubFetch();
    try {
      const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
      Object.assign(el, { anchorTimeoutMs: 20, anchorRetryIntervalMs: 2 });
      el.loadRenderer = async () => fake.module;
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/deck.pptx';
      await loaded;
      let requested = 0;
      fake.viewer.goToSlide = async () => { requested++; };
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'Target' })).to.equal(false);
      expect(requested).to.be.greaterThan(0);
      expect(fake.viewer.currentSlideIndex).to.equal(0);
    } finally {
      restore();
    }
  });
});

describe('lr-pptx-viewer remediation', () => {
  it('emits lr-page-change when a slide change moves the page', async () => {
    const fake = fakeModule(3);
    const restore = stubFetch();
    try {
      const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
      el.loadRenderer = async () => fake.module;
      el.src = 'https://example.test/deck.pptx';
      await oneEvent(el, 'lr-load');
      const changed = oneEvent(el, 'lr-page-change');
      el.page = 3;
      expect((await changed).detail).to.deep.equal({ page: 3, pageCount: 3 });
    } finally {
      restore();
    }
  });

  it('shows an error when the renderer rejects with an AbortError while the load is current', async () => {
    const restore = stubFetch();
    try {
      const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
      el.loadRenderer = async () => ({
        PptxViewer: { open: () => Promise.reject(new DOMException('peer aborted', 'AbortError')) },
        RECOMMENDED_ZIP_LIMITS: {},
      }) as never;
      const failed = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/deck.pptx';
      await failed;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
    } finally {
      restore();
    }
  });

  it('names the region with name for a whitespace-only label and keeps an explicit empty label', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer name="Quarterly" label="   "></lr-pptx-viewer>`);
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Quarterly');
    el.label = '';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('');
  });

  it('composes the shared viewer frame', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    const style = getComputedStyle(el.shadowRoot!.querySelector('[part="base"]')!);
    expect(style.display).to.equal('flex');
    expect(style.overflow).to.equal('hidden');
    expect(parseFloat(style.borderTopWidth)).to.be.greaterThan(0);
    expect(style.minWidth).to.equal('0px');
  });

  it('makes an overflowing slide container keyboard scrollable', async () => {
    const fake = fakeModule(2);
    const restore = stubFetch();
    try {
      const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer max-height="5rem" name="Deck"></lr-pptx-viewer>`);
      el.loadRenderer = async () => fake.module;
      el.src = 'https://example.test/deck.pptx';
      await oneEvent(el, 'lr-load');
      const container = el.shadowRoot!.querySelector<HTMLElement>('[part="container"]')!;
      const filler = document.createElement('div');
      filler.style.blockSize = '2000px';
      container.append(filler);
      await waitUntil(() => container.getAttribute('tabindex') === '0', 'overflowing container never became focusable');
      expect(container.getAttribute('aria-label')).to.equal('Scrollable content');
    } finally {
      restore();
    }
  });
});
