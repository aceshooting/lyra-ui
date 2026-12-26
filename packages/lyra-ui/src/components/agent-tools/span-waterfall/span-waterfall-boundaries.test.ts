import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { requestLayoutPass } from '../../../internal/layout-pass.js';
import '../../lr-span-waterfall.js';
import type { LyraSpanWaterfall } from '../../lr-span-waterfall.js';
import type { LyraSpan } from '../trace-tree/span.js';
import type { TraceTreeSource } from '../trace-tree/trace-tree.class.js';

before(() => expectDevWarning('change-in-update'));

const makeSpans = (count: number): LyraSpan[] => Array.from({ length: count }, (_, i) => ({
  id: `s${i}`,
  name: `Span ${i}`,
  kind: 'tool',
  startMs: i,
  endMs: i + 5,
  status: 'success',
}));

describe('lr-span-waterfall boundaries', () => {
  it('ignores non-element click targets, non-HTML focus targets, and stale or uninitialized keyboard input', async () => {
    const spans: LyraSpan[] = [
      { id: 'a', name: 'Alpha', kind: 'llm', status: 'success', startMs: 0, endMs: 100 },
      { id: 'b', name: 'Beta', kind: 'tool', status: 'success', startMs: 400, endMs: 500 },
    ];
    const el = await fixture<LyraSpanWaterfall>(html`
      <lr-span-waterfall .spans=${spans} view-start-ms="200" view-end-ms="300"></lr-span-waterfall>
    `);
    const selected: string[] = [];
    el.addEventListener('lr-span-select', (event) => selected.push(event.detail.spanId));

    // Click dispatched on a Text node inside [part="base"] hits !isElementNode(target).
    const nameText = el.shadowRoot!.querySelector('[part="name"]')!.firstChild!;
    nameText.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(selected.length).to.equal(0);

    // focus (capture) dispatched on shadowRoot (non-HTMLElement) hits !isHtmlElement(target) in onRenderRootFocus.
    el.shadowRoot!.dispatchEvent(new FocusEvent('focus'));
    // Reveal bars without awaiting updateComplete so focusedId is still null during keydown.
    const list = el.shadowRoot!.querySelector<HTMLElement>('[role="list"]')!;
    el.viewStartMs = null;
    el.viewEndMs = null;
    const down = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
    list.dispatchEvent(down);
    expect(down.defaultPrevented).to.equal(true);
    await el.updateComplete;

    // Assign treeSource synchronously and dispatch keydown on the stale list before update commits.
    el.treeSource = {
      revision: 1,
      project: async () => ({
        state: '1',
        total: 0,
        summary: { startMs: 0, endMs: 1 },
        rows: {
          count: 0,
          keyAt: () => '',
          indexOfKey: () => -1,
          itemAt: () => { throw new Error('unused'); },
        },
      }),
    };
    const ignored = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
    list.dispatchEvent(ignored);
    expect(ignored.defaultPrevented).to.equal(false);
    el.treeSource = undefined;
    await el.updateComplete;
  });

  it('skips non-HTML ancestors, uses default viewport fallback on zero-height scrollers, and tolerates scroll-frame clearing', async () => {
    // 1) Virtualized waterfall inside SVG foreignObject exercises !isHtmlElement(node) continue in scroller walk.
    const svg = await fixture<SVGSVGElement>(html`
      <svg width="400" height="300">
        <foreignObject width="400" height="300">
          <lr-span-waterfall .maxNodes=${1_200} .spans=${makeSpans(1_050)}></lr-span-waterfall>
        </foreignObject>
      </svg>
    `);
    const inSvg = svg.querySelector<LyraSpanWaterfall>('lr-span-waterfall')!;
    await nextFrame();
    await inSvg.updateComplete;
    expect(inSvg.shadowRoot!.querySelectorAll('[part="row"]').length).to.be.greaterThan(0);

    // 2) Zero-height scrollable host hits isHost clientHeight || WATERFALL_DEFAULT_VIEWPORT.
    const hostScroll = await fixture<LyraSpanWaterfall>(html`
      <lr-span-waterfall style="display:block;block-size:0px;overflow-y:auto"
        .maxNodes=${1_200} .spans=${makeSpans(1_050)}></lr-span-waterfall>
    `);
    await nextFrame();
    await hostScroll.updateComplete;
    hostScroll.dispatchEvent(new Event('scroll'));
    await nextFrame();
    expect(hostScroll.shadowRoot!.querySelectorAll('[part="row"]').length).to.be.greaterThan(0);

    // 3) Zero-height scrollable wrapper hits scrollerElement.clientHeight || WATERFALL_DEFAULT_VIEWPORT,
    //    and clearing spans before the queued scroll rAF hits count <= WATERFALL_VIRTUAL_THRESHOLD.
    const wrap = await fixture<HTMLDivElement>(html`
      <div style="block-size:0px;overflow-y:auto">
        <lr-span-waterfall .maxNodes=${1_200} .spans=${makeSpans(1_050)}></lr-span-waterfall>
      </div>
    `);
    const wrapped = wrap.querySelector<LyraSpanWaterfall>('lr-span-waterfall')!;
    await nextFrame();
    await wrapped.updateComplete;
    wrap.dispatchEvent(new Event('scroll'));
    await nextFrame();

    // Capture the queued scroll rAF, shrink legacyProjection to 0 via keydown, then fire rAF to hit count <= threshold.
    const origRaf = window.requestAnimationFrame;
    let capturedRaf: FrameRequestCallback | undefined;
    window.requestAnimationFrame = (cb) => { capturedRaf = cb; return 1; };
    try {
      wrap.dispatchEvent(new Event('scroll'));
      wrapped.spans = [];
      wrapped.shadowRoot!.querySelector<HTMLElement>('[role="list"]')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      capturedRaf?.(0);
    } finally {
      window.requestAnimationFrame = origRaf;
    }
    await wrapped.updateComplete;
    expect(wrapped.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);
  });

  it('handles missing requestAnimationFrame, detached iframe scroller teardown, and ResizeObserver entry fallbacks', async () => {
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe style="inline-size:480px;block-size:240px"></iframe>`);
    const frameDoc = iframe.contentDocument!;
    const frameWin = iframe.contentWindow! as Window & {
      ResizeObserver: typeof ResizeObserver;
      requestAnimationFrame?: typeof requestAnimationFrame;
    };

    const observerCallbacks: ResizeObserverCallback[] = [];
    const OriginalRO = frameWin.ResizeObserver;
    frameWin.ResizeObserver = class FakeRO implements ResizeObserver {
      constructor(cb: ResizeObserverCallback) { observerCallbacks.push(cb); }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };

    const scroller = frameDoc.createElement('div');
    scroller.style.blockSize = '200px';
    scroller.style.overflow = 'auto';
    frameDoc.body.append(scroller);

    const el = document.createElement('lr-span-waterfall') as LyraSpanWaterfall;
    el.maxNodes = 1_200;
    el.spans = makeSpans(1_050);
    scroller.append(el);
    await el.updateComplete;
    await nextFrame();
    await nextFrame();

    // Exercise ResizeObserver entry fallbacks: missing target, contentBoxSize-only, and contentRect-only.
    const axis = el.shadowRoot!.querySelector<HTMLElement>('[part="axis"]')!;
    const axisWidth = axis.getBoundingClientRect().width;
    const roCb = observerCallbacks[observerCallbacks.length - 1]!;
    const dummyObserver = {} as ResizeObserver;
    roCb([{} as ResizeObserverEntry], dummyObserver);
    roCb([{
      target: axis,
      borderBoxSize: undefined,
      contentBoxSize: [{ inlineSize: axisWidth, blockSize: 20 }],
      contentRect: { width: axisWidth },
    } as unknown as ResizeObserverEntry], dummyObserver);
    roCb([{
      target: axis,
      borderBoxSize: undefined,
      contentBoxSize: undefined,
      contentRect: { width: axisWidth },
    } as unknown as ResizeObserverEntry], dummyObserver);

    // Exercise onWaterfallScroll when requestAnimationFrame is unavailable on the owner window.
    const origRaf = frameWin.requestAnimationFrame;
    Reflect.set(frameWin, 'requestAnimationFrame', undefined);
    try {
      scroller.dispatchEvent(new frameWin.Event('scroll'));
    } finally {
      Reflect.set(frameWin, 'requestAnimationFrame', origRaf);
      frameWin.ResizeObserver = OriginalRO;
    }

    // Detach the iframe so ownerDocument.defaultView becomes null while virtualScroller is still attached.
    iframe.remove();
    el.spans = makeSpans(1_060);
    await el.updateComplete;
    expect(el.ownerDocument.defaultView).to.equal(null);
  });

  it('re-expands end-fitted axis ticks when widened, aborts disconnected layout writes, and handles zero-span fractional views and blank duration strings', async () => {
    // 1) Narrow container fits the 800ms tick to 'end', widening removes data-fit (hits hadFit & removeAttribute).
    const box = await fixture<HTMLDivElement>(html`
      <div style="inline-size:120px">
        <lr-span-waterfall .spans=${[
          { id: 'z', name: 'Trace', kind: 'tool', status: 'success', startMs: 0, endMs: 930 },
        ]}></lr-span-waterfall>
      </div>
    `);
    const el = box.querySelector<LyraSpanWaterfall>('lr-span-waterfall')!;
    await nextFrame();
    await nextFrame();
    const ticks = () => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="tick"]')];
    await waitUntil(() => ticks().some((t) => t.getAttribute('data-fit') === 'end'), 'narrow axis fits terminal interior tick');

    box.style.inlineSize = '640px';
    await waitUntil(() => ticks().every((t) => !t.hasAttribute('data-fit')), 'widened axis clears data-fit');

    // 2) Disconnect between read phase and write phase of fitAxisLabels hits write-phase !isConnected guard.
    el.viewEndMs = 850;
    await el.updateComplete;
    requestLayoutPass(document, {}, () => {
      el.remove();
      return undefined;
    });
    await nextFrame();
    expect(el.isConnected).to.equal(false);

    // 3) Blank durationMilliseconds string exercises startText fallback in both legacy and treeSource modes,
    //    and revealing before first projection commits hits projection === null in normalizeSourceSpan.
    const frac = await fixture<LyraSpanWaterfall>(html`
      <lr-span-waterfall .spans=${[
        { id: 'f', name: 'Point', kind: 'tool', status: 'success', startMs: 0, endMs: 10 },
      ]}></lr-span-waterfall>
    `);
    await frac.updateComplete;
    expect(frac.shadowRoot!.querySelectorAll('[part="tick"]').length).to.be.greaterThan(0);

    frac.strings = { durationMilliseconds: '' };
    await frac.updateComplete;
    expect(frac.shadowRoot!.querySelector('[part="bar"]')?.getAttribute('aria-label')).to.include('Point');

    const srcSpan: LyraSpan = { id: 'r1', name: 'Root', kind: 'agent', status: 'success', startMs: 0, endMs: 10 };
    const srcRow = {
      key: 'r1',
      value: srcSpan,
      parentKey: null,
      level: 1,
      position: 1,
      setSize: 1,
      childCount: 0,
      expanded: false,
      selected: false,
    };
    const source: TraceTreeSource = {
      revision: 1,
      project: async () => ({
        state: '1',
        total: 1,
        summary: { startMs: 0, endMs: 10 },
        rows: {
          count: 1,
          keyAt: () => 'r1',
          indexOfKey: (key: string) => (key === 'r1' ? 0 : -1),
          itemAt: () => srcRow,
        },
      }),
    };
    frac.treeSource = source;
    await waitUntil(
      () => frac.shadowRoot!.querySelector('[part="name"]')?.textContent?.trim() === 'Root',
      'source row rendered with blank duration string',
    );

    // A hostile row proxy that detaches the source mid-normalization exercises projection === undefined in normalizeSourceSpan.
    const hostile = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall></lr-span-waterfall>`);
    let tripped = false;
    const proxyRow = new Proxy(srcRow, {
      getOwnPropertyDescriptor(target, prop) {
        if (!tripped && prop === 'value') {
          tripped = true;
          hostile.treeSource = undefined;
        }
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    });
    hostile.treeSource = {
      revision: 1,
      project: async () => ({
        state: '1',
        total: 1,
        summary: { startMs: 0, endMs: 10 },
        rows: {
          count: 1,
          keyAt: () => 'r1',
          indexOfKey: (key: string) => (key === 'r1' ? 0 : -1),
          itemAt: () => proxyRow,
        },
      }),
    };
    await waitUntil(() => tripped, 'hostile row proxy ran during normalization');
    await hostile.updateComplete;
    expect(hostile.treeSource).to.equal(undefined);
  });
});
