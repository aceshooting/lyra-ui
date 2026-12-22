import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { aTimeout, fixture, expect, html, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-page-rail.js';
import type { LyraPageRail, PageThumbnailSource } from '../../lr-page-rail.js';
import type { LyraHighlight, LyraHighlightTone } from '../../../internal/document-anchors.js';
import '../../lr-pdf-viewer.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';
import '../../lr-pptx-viewer.js';
import type { LyraPptxViewer } from '../../lr-pptx-viewer.js';
import type { PptxRendererModule, PptxViewerApi } from '../pptx-viewer/pptx-loader.js';
import { viewerHostRole } from '../viewer-semantic-owner.js';

class StubViewer extends EventTarget implements PageThumbnailSource {
  page = 1;
  renderCalls: { page: number; width?: number }[] = [];
  renderResult = true;

  renderPageThumbnail(page: number, _canvas: HTMLCanvasElement, options?: { width?: number }): Promise<boolean> {
    this.renderCalls.push({ page, width: options?.width });
    return Promise.resolve(this.renderResult);
  }

  emitLoad(pageCount: number): void {
    this.dispatchEvent(new CustomEvent('lr-load', { detail: { pageCount } }));
  }

  emitPageChange(page: number): void {
    this.page = page;
    this.dispatchEvent(new CustomEvent('lr-page-change', { detail: { page } }));
  }
}

expectLocaleFallback('ar-EG', ['fileTypeFile', 'pageRailLabel', 'pageRailPage']);

// Every test above wires page-rail to hand-rolled `StubViewer`/`SnapshotViewer` doubles that
// reimplement `PageThumbnailSource` by hand -- they can never notice the real `lr-pdf-viewer`/
// `lr-pptx-viewer` classes drifting away from the contract they're documented to satisfy (e.g. a
// future rename of `renderPageThumbnail`/`pageViewerSnapshot`/`lr-page-viewer-state-change` on
// either side). These tests mount the real components instead, faking only the peer-loader/network
// boundary each component's own test file already fakes (see pdf-viewer.test.ts's
// `installFakeLoader`/`fakeDocument` and pptx-viewer.test.ts's `fakeModule`/`zipWithDeclaredSize`),
// so a real protocol drift fails here.
describe('lr-page-rail wired to the real lr-pdf-viewer/lr-pptx-viewer implementers', () => {
  function fakePdfPage(pageNumber: number) {
    return {
      pageNumber,
      getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({
        width: 200 * scale,
        height: 300 * scale,
        scale,
      }),
      render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
      streamTextContent: () => new ReadableStream({ start: (controller) => controller.close() }),
      getTextContent: () => Promise.resolve({ items: [] }),
    };
  }

  function fakePdfjsModule(pageCount: number) {
    return {
      getDocument: () => ({
        promise: Promise.resolve({
          numPages: pageCount,
          getPage: (pageNumber: number) => Promise.resolve(fakePdfPage(pageNumber)),
        }),
      }),
      GlobalWorkerOptions: { workerSrc: '' },
      TextLayer: class {
        async render(): Promise<void> {}
        cancel(): void {}
      },
    };
  }

  function stubFetch(body: ArrayBuffer): () => void {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve({
      ok: true,
      status: 200,
      statusText: 'OK',
      arrayBuffer: () => Promise.resolve(body),
    } as Response)) as typeof window.fetch;
    return () => {
      window.fetch = original;
    };
  }

  // A minimal but structurally valid single-entry ZIP central directory -- pptx-viewer's mount()
  // validates real bytes (assertPptxArchiveWithinLimits) before the fake renderer module is ever
  // reached. Mirrors pptx-viewer.test.ts's identically named helper.
  function zipWithDeclaredSize(uncompressedBytes = 1): ArrayBuffer {
    const localSize = 32;
    const directorySize = 47;
    const source = new ArrayBuffer(localSize + directorySize + 22);
    const view = new DataView(source);
    view.setUint32(0, 0x04034b50, true);
    view.setUint32(18, 1, true);
    view.setUint32(22, uncompressedBytes, true);
    view.setUint16(26, 1, true);
    view.setUint8(30, 0x61);
    view.setUint8(31, 0);
    view.setUint32(localSize, 0x02014b50, true);
    view.setUint32(localSize + 20, 1, true);
    view.setUint32(localSize + 24, uncompressedBytes, true);
    view.setUint16(localSize + 28, 1, true);
    view.setUint32(localSize + 42, 0, true);
    view.setUint8(localSize + 46, 0x61);
    const endOffset = localSize + directorySize;
    view.setUint32(endOffset, 0x06054b50, true);
    view.setUint16(endOffset + 8, 1, true);
    view.setUint16(endOffset + 10, 1, true);
    view.setUint32(endOffset + 12, directorySize, true);
    view.setUint32(endOffset + 16, localSize, true);
    return source;
  }

  function fakePptxModule(slideCount: number): PptxRendererModule {
    const viewer = new EventTarget() as PptxViewerApi;
    viewer.slideCount = slideCount;
    viewer.currentSlideIndex = 0;
    viewer.goToSlide = async (index: number) => {
      viewer.currentSlideIndex = index;
      viewer.dispatchEvent(new CustomEvent('slidechange', { detail: { index } }));
    };
    viewer.searchText = () => [];
    viewer.highlightSearchResult = async () => ({ dispose() {} });
    viewer.renderThumbnailToContainer = (index, container, options) => {
      const preview = document.createElement('div');
      preview.dataset['slideIndex'] = String(index);
      preview.dataset['width'] = String(options?.width);
      container.append(preview);
      return { ready: Promise.resolve(), dispose: () => preview.remove() };
    };
    viewer.clearSearchHighlights = () => {};
    viewer.destroy = () => {};
    return {
      PptxViewer: { open: async () => viewer },
      RECOMMENDED_ZIP_LIMITS: {},
    } as never;
  }

  it('tracks page/pageCount and renders real canvas thumbnails from the real lr-pdf-viewer implementer', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-pdf-viewer id="rail-real-pdf-source"></lr-pdf-viewer>
        <lr-page-rail for="rail-real-pdf-source" thumb-width="48"></lr-page-rail>
      </div>
    `);
    const pdfEl = wrapper.querySelector('lr-pdf-viewer') as LyraPdfViewer;
    const railEl = wrapper.querySelector('lr-page-rail') as LyraPageRail;
    (pdfEl as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () => Promise.resolve(fakePdfjsModule(2));
    const restoreFetch = stubFetch(new ArrayBuffer(8));
    try {
      pdfEl.src = 'https://example.test/real-source.pdf';
      await waitUntil(() => pdfEl.shadowRoot?.querySelector('[part="toolbar"]') != null);

      const list = railEl.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
        source: { count: number };
      };
      await waitUntil(
        () => list.source.count === 2,
        'page-rail never tracked pageCount from the real lr-pdf-viewer (PageThumbnailSource drift)',
      );
      expect(railEl.page).to.equal(1);

      await waitUntil(
        () => list.shadowRoot?.querySelector('canvas[part~="thumbnail-target"]') != null,
        'page-rail never rendered a real canvas thumbnail via the real lr-pdf-viewer.renderPageThumbnail()',
      );

      pdfEl.page = 2;
      await waitUntil(
        () => railEl.page === 2,
        'page-rail never tracked a page change from the real lr-pdf-viewer pageViewerSnapshot protocol',
      );
    } finally {
      restoreFetch();
    }
  });

  it('tracks page/pageCount and renders real DOM thumbnails from the real lr-pptx-viewer implementer', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-pptx-viewer id="rail-real-pptx-source"></lr-pptx-viewer>
        <lr-page-rail for="rail-real-pptx-source" thumb-width="48"></lr-page-rail>
      </div>
    `);
    const pptxEl = wrapper.querySelector('lr-pptx-viewer') as LyraPptxViewer;
    const railEl = wrapper.querySelector('lr-page-rail') as LyraPageRail;
    pptxEl.loadRenderer = async () => fakePptxModule(2);
    const restoreFetch = stubFetch(zipWithDeclaredSize());
    try {
      pptxEl.src = 'https://example.test/real-deck.pptx';
      await waitUntil(() => pptxEl.shadowRoot?.querySelector('[part="container"]') != null);

      const list = railEl.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
        source: { count: number };
      };
      await waitUntil(
        () => list.source.count === 2,
        'page-rail never tracked slideCount from the real lr-pptx-viewer (PageThumbnailSource drift)',
      );
      expect(railEl.page).to.equal(1);

      await waitUntil(
        () => list.shadowRoot?.querySelector('[part~="thumbnail-target"] [data-slide-index="0"]') != null,
        'page-rail never rendered a real DOM thumbnail via the real lr-pptx-viewer.renderPageThumbnailToContainer()',
      );

      pptxEl.page = 2;
      await waitUntil(
        () => railEl.page === 2,
        'page-rail never tracked a page change from the real lr-pptx-viewer pageViewerSnapshot protocol',
      );
    } finally {
      restoreFetch();
    }
  });
});

describe('lr-page-rail part reachability through the embedded virtual list', () => {
  // Page rows are produced by this component's `renderItem` but committed into
  // `<lr-virtual-list>`'s OWN shadow root, one boundary deeper than this component's stylesheet.
  // Every assertion below therefore reads back the *rendered* result on the real button/dot rather
  // than inspecting stylesheet text -- a declaration that never matches looks identical to one that
  // works from the source side.
  function resolveDeclaration(root: ShadowRoot, declaration: string, property: string): string {
    const probe = document.createElement('span');
    probe.setAttribute('style', declaration);
    root.appendChild(probe);
    const value = getComputedStyle(probe).getPropertyValue(property);
    probe.remove();
    return value;
  }

  async function rail(
    options: { style?: string; highlights?: LyraHighlight[]; className?: string } = {},
  ): Promise<{ el: LyraPageRail; vlistRoot: ShadowRoot }> {
    const wrapper = (await fixture(html`<div style=${options.style ?? ''}>
      <lr-page-rail
        class=${options.className ?? ''}
        page-count="3"
        .highlights=${options.highlights ?? []}
      ></lr-page-rail>
    </div>`)) as HTMLElement;
    const el = wrapper.querySelector('lr-page-rail') as LyraPageRail;
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part~="page-current"]') != null,
    );
    return { el, vlistRoot: el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot! };
  }

  it('applies the page-row layout instead of leaving raw UA button chrome', async () => {
    const { vlistRoot } = await rail();
    const button = vlistRoot.querySelector('[part~="page"]') as HTMLElement;
    const style = getComputedStyle(button);
    expect(style.display).to.equal('flex');
    expect(style.flexDirection).to.equal('column');
    expect(style.cursor).to.equal('pointer');
    expect(style.borderTopStyle).to.equal('none');

    const thumbnail = vlistRoot.querySelector('[part~="thumbnail"]') as HTMLElement;
    expect(getComputedStyle(thumbnail).display).to.equal('flex');
    expect(getComputedStyle(thumbnail).overflow).to.equal('hidden');

    const number = vlistRoot.querySelector('[part~="page-number"]') as HTMLElement;
    expect(getComputedStyle(number).color).to.equal(
      resolveDeclaration(vlistRoot, 'color: var(--lr-color-text-quiet)', 'color'),
    );
    expect(getComputedStyle(number).fontSize).to.equal(
      resolveDeclaration(vlistRoot, 'font-size: var(--lr-font-size-xs)', 'font-size'),
    );
  });

  it('tints the current page from --lr-page-rail-current-bg, defaulting to the brand-quiet token', async () => {
    const unset = await rail();
    const current = unset.vlistRoot.querySelector('[part~="page-current"]') as HTMLElement;
    expect(current.getAttribute('aria-current')).to.equal('true');
    expect(getComputedStyle(current).backgroundColor).to.equal(
      resolveDeclaration(unset.vlistRoot, 'background: var(--lr-color-brand-quiet)', 'background-color'),
    );

    const themed = await rail({ style: '--lr-page-rail-current-bg: rgb(0, 51, 102)' });
    const themedCurrent = themed.vlistRoot.querySelector('[part~="page-current"]') as HTMLElement;
    expect(getComputedStyle(themedCurrent).backgroundColor).to.equal('rgb(0, 51, 102)');
  });

  function heatHighlights(...tones: LyraHighlight['tone'][]): LyraHighlight[] {
    return tones.map((tone, i) => ({ id: `h${i}`, anchor: { kind: 'page', page: 1 } as const, tone }));
  }

  it('colors each heat dot from its tone token', async () => {
    const { vlistRoot } = await rail({ highlights: heatHighlights('danger', 'success', 'warning') });

    const cluster = vlistRoot.querySelector('[part~="heat"]') as HTMLElement;
    expect(getComputedStyle(cluster).display).to.equal('flex');

    const dot = vlistRoot.querySelector('[part~="heat-dot-danger"]') as HTMLElement;
    expect(dot.getAttribute('data-tone')).to.equal('danger');
    expect(getComputedStyle(dot).backgroundColor).to.equal(
      resolveDeclaration(vlistRoot, 'background: var(--lr-color-danger)', 'background-color'),
    );
    // The shared `heat-dot` rule still applies to the same element, since `part` is a list.
    expect(getComputedStyle(dot).borderTopLeftRadius).to.not.equal('0px');

    for (const [tone, token] of [
      ['success', '--lr-color-success'],
      ['warning', '--lr-color-warning'],
    ] as const) {
      const toned = vlistRoot.querySelector(`[part~="heat-dot-${tone}"]`) as HTMLElement;
      expect(getComputedStyle(toned).backgroundColor, tone).to.equal(
        resolveDeclaration(vlistRoot, `background: var(${token})`, 'background-color'),
      );
    }
  });

  it('keeps heat dots visible and tone-shaped under forced colors', async () => {
    const { vlistRoot } = await rail({ highlights: heatHighlights('danger', 'accent') });
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      // An engine that only reports the media query, without forcing colours, has nothing to paint.
      if (!matchMedia('(forced-colors: active)').matches || !CSS.supports('forced-color-adjust', 'none')) return;
      const danger = getComputedStyle(vlistRoot.querySelector('[part~="heat-dot-danger"]')!);
      const accent = getComputedStyle(vlistRoot.querySelector('[part~="heat-dot-accent"]')!);
      expect(danger.borderTopStyle).to.equal('solid');
      expect(danger.forcedColorAdjust).to.equal('none');
      expect(danger.borderTopLeftRadius).not.to.equal(accent.borderTopLeftRadius);
    } finally {
      await setForcedColors('none');
    }
  });

  it('lays the heat cluster out as a plain centered in-flow row, carrying no inert inset offset', async () => {
    const { vlistRoot } = await rail({ highlights: heatHighlights('danger', 'success') });
    const cluster = vlistRoot.querySelector('[part~="heat"]') as HTMLElement;
    const page = vlistRoot.querySelector('[part~="page"]') as HTMLElement;
    const clusterStyle = getComputedStyle(cluster);

    // The cluster is the third stacked child of the column-flex, center-aligned page button, so it
    // is positioned entirely by that flow. An inset declaration on a `position: static` box is
    // silently inert -- it survives every gate and every stylesheet-text check while doing
    // nothing -- so assert the box actually carries none rather than trusting the rule text.
    expect(clusterStyle.position).to.equal('static');
    expect(clusterStyle.insetInlineEnd).to.equal('auto');
    expect(clusterStyle.insetInlineStart).to.equal('auto');

    // ...and that the flow really does centre it, in both directions, which is what the inert
    // trailing-edge nudge would have broken had anyone "fixed" it by adding `position: relative`.
    const pageBox = page.getBoundingClientRect();
    const clusterBox = cluster.getBoundingClientRect();
    expect(Math.abs((clusterBox.left - pageBox.left) - (pageBox.right - clusterBox.right))).to.be.lessThan(1);
  });

  it('themes each heat-dot tone from its own cssprop, defaulting to the shared tone token', async () => {
    const cases: Array<[LyraHighlightTone, string]> = [
      ['accent', '--lr-page-rail-heat-accent-color'],
      ['success', '--lr-page-rail-heat-success-color'],
      ['warning', '--lr-page-rail-heat-warning-color'],
      ['danger', '--lr-page-rail-heat-danger-color'],
      ['neutral', '--lr-page-rail-heat-neutral-color'],
    ];
    for (const [tone, cssprop] of cases) {
      const { vlistRoot } = await rail({
        style: `${cssprop}: rgb(9, 8, 7)`,
        highlights: heatHighlights(tone),
      });
      const dot = vlistRoot.querySelector(`[part~="heat-dot-${tone}"]`) as HTMLElement;
      expect(getComputedStyle(dot).backgroundColor, tone).to.equal('rgb(9, 8, 7)');
    }
  });

  it('neutralizes the +n overflow marker while keeping the neutral tone token', async () => {
    // Only three tones are shown, so the fourth collapses into the `+n` overflow marker.
    const { vlistRoot } = await rail({ highlights: heatHighlights('neutral', 'accent', 'accent', 'accent') });

    const neutral = vlistRoot.querySelector('[part~="heat-dot-neutral"]') as HTMLElement;
    expect(getComputedStyle(neutral).backgroundColor).to.equal(
      resolveDeclaration(vlistRoot, 'background: var(--lr-color-text-quiet)', 'background-color'),
    );

    const overflow = vlistRoot.querySelector('[part~="heat-dot-overflow"]') as HTMLElement;
    expect(overflow.textContent).to.equal('+1');
    expect(getComputedStyle(overflow).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(overflow).color).to.equal(
      resolveDeclaration(vlistRoot, 'color: var(--lr-color-text-quiet)', 'color'),
    );
  });

  it('lets a consumer stylesheet reach the virtualized rows through exportparts', async () => {
    const sheet = document.createElement('style');
    sheet.textContent = `
      lr-page-rail.consumer-probe::part(page) { background: rgb(1, 2, 3); }
      lr-page-rail.consumer-probe::part(page-number) { color: rgb(4, 5, 6); }
    `;
    document.head.append(sheet);
    try {
      const { vlistRoot } = await rail({ className: 'consumer-probe' });
      const rows = vlistRoot.querySelectorAll('[part~="page"]');
      // Page 2: not the current row, so only the consumer rule and the base part rule compete.
      expect(getComputedStyle(rows[1] as HTMLElement).backgroundColor).to.equal('rgb(1, 2, 3)');
      expect(getComputedStyle(vlistRoot.querySelector('[part~="page-number"]') as HTMLElement).color).to.equal(
        'rgb(4, 5, 6)',
      );
    } finally {
      sheet.remove();
    }
  });

  it('is accessible in the current-page state with the prop themed', async () => {
    const { el, vlistRoot } = await rail({ style: '--lr-page-rail-current-bg: rgb(0, 51, 102)' });
    expect(vlistRoot.querySelectorAll('[part~="page"]')).to.have.lengthOf(3);
    await expect(el).to.be.accessible();
  });
});

describe('thumbnail window ownership', () => {
  it('releases states and callbacks when visited rows leave the mounted window', async () => {
    const viewer = new StubViewer();
    const el = await fixture<LyraPageRail>(html`<lr-page-rail .viewer=${viewer}></lr-page-rail>`);
    const target = el as unknown as {
      thumbnailRef(page: number): (element: Element | undefined) => void;
      thumbnailRowRef(page: number): (element: Element | undefined) => void;
      thumbnailRowRefs: Map<number, unknown>;
      thumbnailStates: Map<number, unknown>;
      thumbnailRefs: Map<number, unknown>;
      thumbnailTargets: Map<number, unknown>;
    };
    for (let page = 1; page <= 100; page++) {
      const row = target.thumbnailRowRef(page);
      row(document.createElement('span'));
      const ref = target.thumbnailRef(page);
      ref(document.createElement('canvas'));
      await Promise.resolve();
      ref(undefined);
      row(undefined);
    }
    expect(target.thumbnailTargets.size).to.equal(0);
    expect(target.thumbnailStates.size).to.equal(0);
    expect(target.thumbnailRefs.size).to.equal(0);
    expect(target.thumbnailRowRefs.size).to.equal(0);
  });

  it('keeps an unavailable thumbnail settled without retrying its fallback', async () => {
    class FakeResizeObserver {
      static instances: FakeResizeObserver[] = [];
      observedTargets: Element[] = [];
      constructor(public callback: ResizeObserverCallback) { FakeResizeObserver.instances.push(this); }
      observe(target: Element): void { this.observedTargets.push(target); }
      unobserve(): void {}
      disconnect(): void {}
      deliver(width: number): void {
        const entry: ResizeObserverEntry = {
          target: this.observedTargets[0]!, contentRect: new DOMRect(0, 0, width, 0),
          borderBoxSize: [], contentBoxSize: [], devicePixelContentBoxSize: [],
        };
        this.callback([entry], this);
      }
    }
    const original = window.ResizeObserver;
    window.ResizeObserver = FakeResizeObserver;
    try {
      const viewer = new StubViewer();
      viewer.renderResult = false;
      const el = await fixture<LyraPageRail>(html`<lr-page-rail .viewer=${viewer}></lr-page-rail>`);
      viewer.emitLoad(1);
      const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
      await waitUntil(() => Boolean(list.shadowRoot?.querySelector('lr-file-icon')));
      expect(viewer.renderCalls).to.deep.equal([{ page: 1, width: 96 }]);
      const observer = FakeResizeObserver.instances.find(instance => instance.observedTargets.includes(el));
      expect(Boolean(observer)).to.equal(true);
      observer!.deliver(200);
      el.label = 'Pages';
      await el.updateComplete;
      await aTimeout(50); // wait-reason: allow an accidental fallback retry loop to schedule
      expect(viewer.renderCalls).to.deep.equal([{ page: 1, width: 96 }]);
      expect(list.shadowRoot!.querySelectorAll('lr-file-icon').length).to.equal(1);

      observer!.deliver(64);
      await waitUntil(() => viewer.renderCalls.some(call => call.width === 64));
      expect(viewer.renderCalls).to.deep.equal([{ page: 1, width: 96 }, { page: 1, width: 64 }]);
    } finally {
      window.ResizeObserver = original;
    }
  });
});

describe('lr-page-rail empty landmark', () => {
  it('exposes no navigation landmark or name while there are no pages, then gains both', async () => {
    const el = await fixture<LyraPageRail>(html`<lr-page-rail></lr-page-rail>`);
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.hasAttribute('role')).to.equal(false);
    expect(base.hasAttribute('aria-label')).to.equal(false);
    el.pageCount = 3;
    await el.updateComplete;
    expect(base.getAttribute('role')).to.equal('navigation');
    expect(base.getAttribute('aria-label')).to.equal('Page thumbnails');
    el.pageCount = 0;
    await el.updateComplete;
    expect(base.hasAttribute('role')).to.equal(false);
    expect(base.hasAttribute('aria-label')).to.equal(false);
  });

  it('gives a host-named empty rail no host role until pages arrive', async () => {
    const el = await fixture<LyraPageRail>(html`<lr-page-rail aria-label="Document pages"></lr-page-rail>`);
    expect(viewerHostRole(el)).to.equal(null);
    el.pageCount = 2;
    await el.updateComplete;
    expect(viewerHostRole(el)).to.equal('navigation');
  });

  it('keeps current page highlight and child labels legible on hover and press under forced-colors: active', async () => {
    await setForcedColors('active');
    try {
      const highlights: LyraHighlight[] = Array.from({ length: 6 }, (_, i) => ({
        id: `h-${i}`,
        anchor: { kind: 'page', page: 1 },
      }));
      const el = await fixture<LyraPageRail>(html`
        <lr-page-rail page-count="3" page="1" .highlights=${highlights}></lr-page-rail>
      `);
      const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
      await waitUntil(() => list.shadowRoot?.querySelector('[part~="page-current"]') !== null);
      const current = list.shadowRoot!.querySelector<HTMLElement>('[part~="page-current"]')!;
      const pageNumber = list.shadowRoot!.querySelector<HTMLElement>('[part~="page-number-current"]')!;
      const overflow = list.shadowRoot!.querySelector<HTMLElement>('[part~="heat-dot-overflow-current"]')!;
      const restBg = getComputedStyle(current).backgroundColor;
      const restFg = getComputedStyle(current).color;
      expect(restBg).to.not.equal(restFg);
      expect(getComputedStyle(pageNumber).color).to.equal(restFg);
      expect(getComputedStyle(overflow).color).to.equal(restFg);

      const rect = current.getBoundingClientRect();
      const cx = Math.round(rect.left + rect.width / 2);
      const cy = Math.round(rect.top + rect.height / 2);
      await sendMouse({ type: 'move', position: [cx, cy] });
      expect(getComputedStyle(current).backgroundColor).to.equal(restBg);
      expect(getComputedStyle(current).color).to.equal(restFg);
      await sendMouse({ type: 'down' });
      expect(getComputedStyle(current).backgroundColor).to.equal(restBg);
      expect(getComputedStyle(current).color).to.equal(restFg);
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
