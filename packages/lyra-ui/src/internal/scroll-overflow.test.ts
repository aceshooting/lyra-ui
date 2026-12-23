import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { html as litHtml, type ReactiveController, type ReactiveControllerHost } from 'lit';
import { LyraElement } from './lyra-element.js';
import { defineElement } from './prefix.js';
import { scrollOverflowFadeStyles } from './scroll-overflow.styles.js';
import {
  ScrollOverflowController,
  SCROLL_OVERFLOW_ATTRIBUTE,
  SCROLL_START_ATTRIBUTE,
  SCROLL_END_ATTRIBUTE,
  scrollEdgePosition,
} from './scroll-overflow.js';

/** A minimal `ReactiveControllerHost` that records the controller so a test can drive
 *  `hostUpdated()`/`hostDisconnected()` by hand — the controller measures real layout, so it needs
 *  real elements but not a real LitElement. Mirrors orientation-breakpoint.test.ts's stub host. */
function makeHost(): ReactiveControllerHost & { update(): void; connect(): void; disconnect(): void } {
  const controllers: ReactiveController[] = [];
  return {
    addController(c: ReactiveController) {
      controllers.push(c);
    },
    removeController() {},
    requestUpdate() {},
    updateComplete: Promise.resolve(true),
    update() {
      for (const c of controllers) c.hostUpdated?.();
    },
    connect() {
      for (const c of controllers) c.hostConnected?.();
    },
    disconnect() {
      for (const c of controllers) c.hostDisconnected?.();
    },
  };
}

interface ResizeRecord {
  callback: ResizeObserverCallback;
  observed: Element[];
  disconnectCalls: number;
  observer: ResizeObserver;
}

function installResizeObserverStub(owner: Window): { records: ResizeRecord[]; restore(): void } {
  const original = owner.ResizeObserver;
  const records: ResizeRecord[] = [];
  class StubResizeObserver implements ResizeObserver {
    private readonly record: ResizeRecord;

    constructor(callback: ResizeObserverCallback) {
      this.record = { callback, observed: [], disconnectCalls: 0, observer: this };
      records.push(this.record);
    }

    observe(target: Element): void {
      this.record.observed.push(target);
    }

    unobserve(): void {}

    disconnect(): void {
      this.record.disconnectCalls += 1;
    }
  }
  (owner as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = StubResizeObserver;
  return {
    records,
    restore(): void {
      (owner as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = original;
    },
  };
}

/** A fixed-width scroll container holding one child of `contentWidth`. */
async function makeTrack(contentWidth: string): Promise<HTMLElement> {
  return (await fixture(html`
    <div style="inline-size: 100px; overflow-x: auto; white-space: nowrap;">
      <div style="inline-size: ${contentWidth}; block-size: 10px;"></div>
    </div>
  `)) as HTMLElement;
}

/** Same shape as `makeTrack`, but under `dir="rtl"` so the tracked element's own computed
 *  direction (what `isRtl()` reads) is RTL -- exercising the CSSOM View convention where
 *  `scrollLeft` runs 0 (logical start) down to a negative `extent` (logical end). */
async function makeRtlTrack(contentWidth: string): Promise<HTMLElement> {
  return (await fixture(html`
    <div dir="rtl" style="inline-size: 100px; overflow-x: auto; white-space: nowrap;">
      <div style="inline-size: ${contentWidth}; block-size: 10px; display: inline-block;"></div>
    </div>
  `)) as HTMLElement;
}

describe('ScrollOverflowController', () => {
  it('leaves the attribute off when the content fits', async () => {
    const track = await makeTrack('50px');
    const host = makeHost();
    new ScrollOverflowController(host, () => track);
    host.update();
    await nextFrame();
    expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.be.false;
  });

  it('defers initial mount and reconnect layout reads to an animation frame instead of forcing synchronous layout', async () => {
    const track = await makeTrack('400px');
    let layoutReads = 0;
    const origScrollWidth = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth')!.get!;
    const origClientWidth = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')!.get!;
    Object.defineProperties(track, {
      scrollWidth: { configurable: true, get: () => { layoutReads += 1; return origScrollWidth.call(track); } },
      clientWidth: { configurable: true, get: () => { layoutReads += 1; return origClientWidth.call(track); } },
    });
    let current: HTMLElement | null = null;
    const host = makeHost();
    const controller = new ScrollOverflowController(host, () => current);
    try {
      // Simulate initial Lit mount: hostConnected() before first render, then first hostUpdated() with track.
      host.connect();
      current = track;
      host.update();
      expect(layoutReads, 'initial mount must not synchronously read layout').to.equal(0);
      await nextFrame();
      expect(layoutReads).to.be.greaterThan(0);
      expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.be.true;

      // Reconnect also defers its layout read.
      host.disconnect();
      const beforeReconnect = layoutReads;
      host.connect();
      expect(layoutReads, 'reconnect must not synchronously read layout').to.equal(beforeReconnect);
      await nextFrame();
      expect(layoutReads).to.be.greaterThan(beforeReconnect);

      // Subsequent host updates also defer and coalesce into a single animation frame instead of
      // forcing synchronous layout inside Lit's update microtask.
      const beforeUpdates = layoutReads;
      host.update();
      host.update();
      host.update();
      expect(layoutReads, 'subsequent hostUpdated() calls must not synchronously read layout').to.equal(beforeUpdates);
      await nextFrame();
      expect(layoutReads - beforeUpdates, 'coalesced hostUpdated() burst performs one measurement').to.equal(2);

      // Direct measure() stays synchronous and cancels any pending animation frame.
      host.update();
      const beforeDirect = layoutReads;
      controller.measure();
      expect(layoutReads).to.be.greaterThan(beforeDirect);
      const afterDirect = layoutReads;
      await nextFrame();
      expect(layoutReads, 'explicit measure() cancelled the pending frame').to.equal(afterDirect);
    } finally {
      host.disconnect();
      delete (track as { scrollWidth?: unknown }).scrollWidth;
      delete (track as { clientWidth?: unknown }).clientWidth;
    }
  });

  it('sets the attribute when the content overflows', async () => {
    const track = await makeTrack('400px');
    const host = makeHost();
    new ScrollOverflowController(host, () => track);
    host.update();
    await nextFrame();
    expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.be.true;
  });

  it('clears the attribute when overflowing content shrinks to fit', async () => {
    const track = await makeTrack('400px');
    const host = makeHost();
    new ScrollOverflowController(host, () => track);
    host.update();
    await nextFrame();
    expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.be.true;

    (track.firstElementChild as HTMLElement).style.inlineSize = '20px';
    host.update();
    await nextFrame();
    expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.be.false;
  });

  it('does not treat a one-pixel sub-pixel rounding difference as overflow', async () => {
    const track = await makeTrack('100.4px');
    const host = makeHost();
    new ScrollOverflowController(host, () => track);
    host.update();
    await nextFrame();
    expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.be.false;
  });

  it('re-targets when the resolver starts returning a different element', async () => {
    const first = await makeTrack('400px');
    const second = await makeTrack('10px');
    let current = first;
    const host = makeHost();
    new ScrollOverflowController(host, () => current);
    host.update();
    await nextFrame();
    expect(first.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.be.true;

    current = second;
    host.update();
    await nextFrame();
    expect(second.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.be.false;
  });

  it('tolerates a missing element', async () => {
    const host = makeHost();
    new ScrollOverflowController(host, () => null);
    expect(() => host.update()).to.not.throw();
  });

  it('stops observing on disconnect', async () => {
    const track = await makeTrack('400px');
    const host = makeHost();
    const controller = new ScrollOverflowController(host, () => track);
    host.update();
    host.disconnect();

    // measure() is now a no-op: the tracked element was released, so a later size change can't
    // flip the attribute back on behind a detached component's back.
    track.removeAttribute(SCROLL_OVERFLOW_ATTRIBUTE);
    controller.measure();
    expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.be.false;
  });

  it('ignores detached updates and resumes overflow observation after reconnect', async () => {
    const track = await makeTrack('400px');
    const parent = track.parentNode!;
    const host = makeHost();
    const resize = installResizeObserverStub(window);
    try {
      new ScrollOverflowController(host, () => track);
      track.remove();
      host.connect();
      host.update();
      expect(resize.records.length).to.equal(0);
      expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.equal(false);

      for (let connection = 1; connection <= 2; connection += 1) {
        parent.appendChild(track);
        host.connect();
        await nextFrame();
        expect(resize.records.length).to.equal(connection);
        expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.equal(true);
        track.remove();
        host.disconnect();
        track.removeAttribute(SCROLL_OVERFLOW_ATTRIBUTE);
        host.update();
        await nextFrame();
        expect(resize.records.length).to.equal(connection);
        expect(resize.records[connection - 1]!.disconnectCalls).to.equal(1);
        expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.equal(false);
      }
    } finally {
      host.disconnect();
      resize.restore();
    }
  });

  it('re-enrolls extra observed elements after a disconnect and reconnect', async () => {
    const track = await makeTrack('400px');
    const child = document.createElement('span');
    track.append(child);
    const host = makeHost();
    const resize = installResizeObserverStub(window);
    try {
      const controller = new ScrollOverflowController(host, () => track);
      host.connect();
      controller.observeExtra([child]);
      host.disconnect();
      host.connect();
      const latest = resize.records[resize.records.length - 1]!;
      expect(resize.records.length).to.equal(2);
      expect(latest.observed.includes(child)).to.equal(true);
    } finally {
      host.disconnect();
      resize.restore();
    }
  });

  it('enrolls extras handed over before the first observer exists', async () => {
    const track = await makeTrack('400px');
    const child = document.createElement('span');
    track.append(child);
    const host = makeHost();
    const resize = installResizeObserverStub(window);
    try {
      const controller = new ScrollOverflowController(host, () => track);
      controller.observeExtra([child]);
      host.connect();
      expect(resize.records[0]!.observed.includes(child)).to.equal(true);
    } finally {
      host.disconnect();
      resize.restore();
    }
  });

  it('observes each extra element once however often observeExtra repeats it', async () => {
    const track = await makeTrack('400px');
    const children = [document.createElement('span'), document.createElement('span')];
    track.append(...children);
    const host = makeHost();
    const resize = installResizeObserverStub(window);
    try {
      const controller = new ScrollOverflowController(host, () => track);
      host.connect();
      for (let pass = 0; pass < 3; pass += 1) {
        controller.observeExtra(children);
        host.update();
      }
      const observedChildren = resize.records[0]!.observed.filter((element) => element !== track);
      expect(observedChildren.length).to.equal(2);
    } finally {
      host.disconnect();
      resize.restore();
    }
  });

  it('stops observing an extra element once it leaves the document', async () => {
    const track = await makeTrack('400px');
    const child = document.createElement('span');
    track.append(child);
    const host = makeHost();
    const resize = installResizeObserverStub(window);
    try {
      const controller = new ScrollOverflowController(host, () => track);
      host.connect();
      controller.observeExtra([child]);
      child.remove();
      controller.observeExtra([]);
      host.disconnect();
      host.connect();
      expect(resize.records[1]!.observed.includes(child)).to.equal(false);
    } finally {
      host.disconnect();
      resize.restore();
    }
  });

  it('replaceExtras releases a still-connected element that is no longer listed', async () => {
    const track = await makeTrack('400px');
    const kept = document.createElement('span');
    const moved = document.createElement('span');
    track.append(kept, moved);
    const elsewhere = document.createElement('div');
    document.body.append(elsewhere);
    const host = makeHost();
    const resize = installResizeObserverStub(window);
    try {
      const controller = new ScrollOverflowController(host, () => track);
      host.connect();
      controller.replaceExtras([kept, moved]);
      elsewhere.append(moved);
      controller.replaceExtras([kept]);
      host.disconnect();
      host.connect();
      expect(resize.records[1]!.observed.includes(kept)).to.equal(true);
      expect(resize.records[1]!.observed.includes(moved)).to.equal(false);
      controller.replaceExtras([]);
      host.disconnect();
      host.connect();
      expect(resize.records[2]!.observed.includes(kept)).to.equal(false);
    } finally {
      host.disconnect();
      resize.restore();
      elsewhere.remove();
    }
  });

  it('uses the observed element owner constructor and replaces it across adoption with stale callbacks inert', async () => {
    const frame = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = frame.contentDocument;
    const frameWindow = frame.contentWindow;
    if (!frameDocument || !frameWindow) throw new Error('The iframe realm was unavailable.');
    const ambient = installResizeObserverStub(window);
    const destination = installResizeObserverStub(frameWindow);
    const track = frameDocument.createElement('div');
    let scrollWidth = 400;
    let clientWidth = 100;
    Object.defineProperties(track, {
      scrollWidth: { configurable: true, get: () => scrollWidth },
      clientWidth: { configurable: true, get: () => clientWidth },
    });
    frameDocument.body.append(track);
    const host = makeHost();
    new ScrollOverflowController(host, () => track);

    try {
      host.update();
      await new Promise<void>((resolve) => frameWindow.requestAnimationFrame(() => resolve()));
      expect(destination.records.length).to.equal(1);
      expect(destination.records[0]!.observed[0] === track).to.equal(true);
      expect(ambient.records.length, 'the ambient constructor must stay inert').to.equal(0);
      expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.be.true;

      const stale = destination.records[0]!;
      host.disconnect();
      expect(stale.disconnectCalls).to.equal(1);
      document.adoptNode(track);
      document.body.append(track);
      scrollWidth = 50;
      clientWidth = 100;
      host.connect();
      await nextFrame();
      expect(ambient.records.length).to.equal(1);
      expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.be.false;

      scrollWidth = 400;
      stale.callback([], stale.observer);
      expect(
        track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE),
        'a callback retained by the old owner must not measure the new binding',
      ).to.be.false;
      ambient.records[0]!.callback([], ambient.records[0]!.observer);
      expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.be.true;
    } finally {
      host.disconnect();
      track.remove();
      destination.restore();
      ambient.restore();
      frame.remove();
    }
  });

  it('leaves both logical-edge attributes off when the content fits', async () => {
    const track = await makeTrack('50px');
    const host = makeHost();
    new ScrollOverflowController(host, () => track);
    host.update();
    await nextFrame();
    expect(track.hasAttribute(SCROLL_START_ATTRIBUTE)).to.be.false;
    expect(track.hasAttribute(SCROLL_END_ATTRIBUTE)).to.be.false;
  });

  it('sets only the end attribute at the initial (start) scroll position of an overflowing LTR track', async () => {
    const track = await makeTrack('400px');
    const host = makeHost();
    new ScrollOverflowController(host, () => track);
    host.update();
    await nextFrame();
    expect(track.hasAttribute(SCROLL_START_ATTRIBUTE)).to.be.false;
    expect(track.hasAttribute(SCROLL_END_ATTRIBUTE)).to.be.true;
  });

  it('flips to only the start attribute once a LTR track is scrolled to its end', async () => {
    const track = await makeTrack('400px');
    const host = makeHost();
    new ScrollOverflowController(host, () => track);
    host.update();
    await nextFrame();

    track.scrollLeft = track.scrollWidth - track.clientWidth;
    track.dispatchEvent(new Event('scroll'));
    expect(track.hasAttribute(SCROLL_START_ATTRIBUTE)).to.be.true;
    expect(track.hasAttribute(SCROLL_END_ATTRIBUTE)).to.be.false;
  });

  it('sets both logical-edge attributes while an overflowing track sits mid-scroll', async () => {
    const track = await makeTrack('400px');
    const host = makeHost();
    new ScrollOverflowController(host, () => track);
    host.update();
    await nextFrame();

    const maximum = track.scrollWidth - track.clientWidth;
    track.scrollLeft = Math.round(maximum / 2);
    track.dispatchEvent(new Event('scroll'));
    expect(track.hasAttribute(SCROLL_START_ATTRIBUTE)).to.be.true;
    expect(track.hasAttribute(SCROLL_END_ATTRIBUTE)).to.be.true;
  });

  it('normalizes the logical edges under RTL, where scrollLeft runs 0 down to a negative extent', async () => {
    const track = await makeRtlTrack('400px');
    const host = makeHost();
    new ScrollOverflowController(host, () => track);
    host.update();
    await nextFrame();
    // At the logical start (scrollLeft 0 under the CSSOM View RTL convention), only the end
    // (further into the row) should read as reachable -- the same shape the LTR test above
    // asserts, just with the physical scrollLeft convention inverted.
    expect(track.hasAttribute(SCROLL_START_ATTRIBUTE)).to.be.false;
    expect(track.hasAttribute(SCROLL_END_ATTRIBUTE)).to.be.true;

    const maximum = track.scrollWidth - track.clientWidth;
    track.scrollLeft = -maximum;
    track.dispatchEvent(new Event('scroll'));
    expect(track.hasAttribute(SCROLL_START_ATTRIBUTE)).to.be.true;
    expect(track.hasAttribute(SCROLL_END_ATTRIBUTE)).to.be.false;
  });

  it('refreshes cached direction on scroll when dir toggles dynamically without a host update', async () => {
    const track = await makeTrack('400px');
    const host = makeHost();
    new ScrollOverflowController(host, () => track);
    host.update();
    await nextFrame();

    const maximum = track.scrollWidth - track.clientWidth;
    // Scroll while LTR to populate cached #rtl = false.
    track.scrollLeft = Math.round(maximum / 2);
    track.dispatchEvent(new Event('scroll'));
    expect(track.hasAttribute(SCROLL_START_ATTRIBUTE)).to.equal(true);
    expect(track.hasAttribute(SCROLL_END_ATTRIBUTE)).to.equal(true);

    // Toggle dir dynamically to RTL without calling host.update() or measure().
    track.setAttribute('dir', 'rtl');
    track.scrollLeft = -maximum;
    track.dispatchEvent(new Event('scroll'));
    expect(track.hasAttribute(SCROLL_START_ATTRIBUTE), 'RTL scroll to logical end must expose start fade').to.equal(true);
    expect(track.hasAttribute(SCROLL_END_ATTRIBUTE), 'RTL scroll to logical end must clear end fade').to.equal(false);

    // Toggle back to LTR dynamically without calling host.update() or measure().
    track.setAttribute('dir', 'ltr');
    track.scrollLeft = maximum;
    track.dispatchEvent(new Event('scroll'));
    expect(track.hasAttribute(SCROLL_START_ATTRIBUTE), 'LTR scroll to logical end must expose start fade').to.equal(true);
    expect(track.hasAttribute(SCROLL_END_ATTRIBUTE), 'LTR scroll to logical end must clear end fade').to.equal(false);
  });

  it('re-measures on a native scroll event without waiting for a host update or ResizeObserver callback', async () => {
    const track = await makeTrack('400px');
    const host = makeHost();
    new ScrollOverflowController(host, () => track);
    host.update();
    await nextFrame();
    expect(track.hasAttribute(SCROLL_START_ATTRIBUTE)).to.be.false;

    track.scrollLeft = track.scrollWidth - track.clientWidth;
    // No host.update() call: the fix under test is that the controller's own scroll listener
    // (not a Lit re-render) is what re-measures here.
    track.dispatchEvent(new Event('scroll'));
    expect(track.hasAttribute(SCROLL_START_ATTRIBUTE)).to.be.true;
  });

  it('stops listening for scroll once disconnected', async () => {
    const track = await makeTrack('400px');
    const host = makeHost();
    new ScrollOverflowController(host, () => track);
    host.update();
    host.disconnect();

    track.removeAttribute(SCROLL_START_ATTRIBUTE);
    track.scrollLeft = track.scrollWidth - track.clientWidth;
    track.dispatchEvent(new Event('scroll'));
    expect(
      track.hasAttribute(SCROLL_START_ATTRIBUTE),
      'a detached controller must not react to a scroll event on a track it no longer owns',
    ).to.be.false;
  });

  it('re-measures descendants added via observeExtra when their own box grows without the tracked element resizing', async () => {
    // Reproduces the defect this lift fixes: a fixed-width track whose *content* grows (a
    // slotted/child element's own border box, not the track's) must still flip the overflow
    // attributes once that descendant is registered via observeExtra -- the plain ResizeObserver
    // on the track alone cannot see this, because the track's own border box never changes.
    const track = (await fixture(html`
      <div style="inline-size: 100px; overflow-x: auto; white-space: nowrap;">
        <span style="display: inline-block; inline-size: 40px; block-size: 10px;"></span>
      </div>
    `)) as HTMLElement;
    const child = track.firstElementChild as HTMLElement;
    const host = makeHost();
    const controller = new ScrollOverflowController(host, () => track);
    host.update();
    expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.be.false;

    controller.observeExtra([child]);
    child.style.inlineSize = '400px';
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.be.true;
  });

  it('syncs immediately only when a custom resize scheduler sees child-count changes and defers steady-state updates', async () => {
    const track = (await fixture(html`
      <div style="inline-size: 100px; overflow-x: auto; white-space: nowrap;"></div>
    `)) as HTMLElement;
    let layoutReads = 0;
    const origScrollWidth = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth')!.get!;
    const origClientWidth = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')!.get!;
    Object.defineProperties(track, {
      scrollWidth: { configurable: true, get: () => { layoutReads += 1; return origScrollWidth.call(track); } },
      clientWidth: { configurable: true, get: () => { layoutReads += 1; return origClientWidth.call(track); } },
    });
    const host = makeHost();
    new ScrollOverflowController(host, () => track, undefined, (measure) => measure());
    try {
      // Empty track defers initial measurement.
      host.update();
      expect(layoutReads, 'empty track must defer even with a custom resize scheduler').to.equal(0);

      // Populating children measures synchronously so multi-pass reveal sees overflow immediately.
      const wide = document.createElement('div');
      wide.style.inlineSize = '400px';
      wide.style.blockSize = '10px';
      track.append(wide);
      host.update();
      expect(layoutReads, 'child-count transition measures synchronously').to.be.greaterThan(0);
      expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.be.true;

      // Subsequent updates with the same child count defer to the next animation frame.
      const afterPopulated = layoutReads;
      host.update();
      host.update();
      expect(layoutReads, 'steady-state updates must defer to rAF').to.equal(afterPopulated);
      await nextFrame();
      expect(layoutReads - afterPopulated).to.equal(2);
    } finally {
      host.disconnect();
      delete (track as { scrollWidth?: unknown }).scrollWidth;
      delete (track as { clientWidth?: unknown }).clientWidth;
    }
  });

  it('measures synchronously when requestAnimationFrame is unavailable and ignores stale scheduled frames', async () => {
    const track = await makeTrack('400px');
    const originalRaf = window.requestAnimationFrame;
    const originalCancelRaf = window.cancelAnimationFrame;
    let resizeCalls = 0;
    const host = makeHost();
    new ScrollOverflowController(host, () => track, () => {
      resizeCalls += 1;
    });
    try {
      (window as unknown as { requestAnimationFrame?: typeof window.requestAnimationFrame }).requestAnimationFrame = undefined;
      host.update();
      expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.equal(true);
      expect(resizeCalls).to.equal(1);

      // Capture a scheduled rAF callback, disconnect the track before it runs, and verify the
      // callback exits cleanly without re-measuring or firing onResize.
      host.disconnect();
      track.removeAttribute(SCROLL_OVERFLOW_ATTRIBUTE);
      let captured: FrameRequestCallback | undefined;
      window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
        captured = cb;
        return 1;
      }) as typeof window.requestAnimationFrame;
      window.cancelAnimationFrame = () => {};
      host.update();
      expect(captured).to.be.a('function');
      track.remove();
      captured!(performance.now());
      expect(track.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)).to.equal(false);
      expect(resizeCalls).to.equal(1);
    } finally {
      host.disconnect();
      window.requestAnimationFrame = originalRaf;
      window.cancelAnimationFrame = originalCancelRaf;
    }
  });
});

class ScrollFadeProbe extends LyraElement {
  static override styles = [LyraElement.styles, scrollOverflowFadeStyles];

  override render() {
    return litHtml`<div id="track"></div>`;
  }
}
defineElement('scroll-fade-probe', ScrollFadeProbe);

describe('scrollOverflowFadeStyles', () => {
  const maskOf = (element: Element): string => {
    const style = getComputedStyle(element) as CSSStyleDeclaration & { webkitMaskImage?: string };
    return style.maskImage || style.webkitMaskImage || 'none';
  };
  const fadeFor = async (dir: 'ltr' | 'rtl', attributes: readonly string[]): Promise<string> => {
    const probe = await fixture<ScrollFadeProbe>(html`<lr-scroll-fade-probe dir=${dir}></lr-scroll-fade-probe>`);
    const track = probe.shadowRoot!.querySelector('#track')!;
    for (const attribute of attributes) track.setAttribute(attribute, '');
    return maskOf(track);
  };

  it('fades only while the track overflows, and only toward the edges with more to reach', async () => {
    expect(await fadeFor('ltr', [SCROLL_START_ATTRIBUTE, SCROLL_END_ATTRIBUTE]), 'no overflow, no fade').to.equal('none');
    const both = await fadeFor('ltr', [SCROLL_OVERFLOW_ATTRIBUTE, SCROLL_START_ATTRIBUTE, SCROLL_END_ATTRIBUTE]);
    const endOnly = await fadeFor('ltr', [SCROLL_OVERFLOW_ATTRIBUTE, SCROLL_END_ATTRIBUTE]);
    const startOnly = await fadeFor('ltr', [SCROLL_OVERFLOW_ATTRIBUTE, SCROLL_START_ATTRIBUTE]);
    for (const mask of [both, endOnly, startOnly]) expect(mask).to.contain('linear-gradient');
    expect(new Set([both, endOnly, startOnly]).size, 'three distinct edge shapes').to.equal(3);
  });

  it('mirrors the one-sided fades under RTL', async () => {
    const ltrEnd = await fadeFor('ltr', [SCROLL_OVERFLOW_ATTRIBUTE, SCROLL_END_ATTRIBUTE]);
    const ltrStart = await fadeFor('ltr', [SCROLL_OVERFLOW_ATTRIBUTE, SCROLL_START_ATTRIBUTE]);
    expect(await fadeFor('rtl', [SCROLL_OVERFLOW_ATTRIBUTE, SCROLL_END_ATTRIBUTE])).to.equal(ltrStart);
    expect(await fadeFor('rtl', [SCROLL_OVERFLOW_ATTRIBUTE, SCROLL_START_ATTRIBUTE])).to.equal(ltrEnd);
  });
});

describe('scrollEdgePosition', () => {
  async function track(dir: 'ltr' | 'rtl') {
    const el = await fixture<HTMLElement>(html`
      <div dir=${dir} style="inline-size:100px;overflow:auto;white-space:nowrap">
        <div style="inline-size:400px;block-size:10px"></div>
      </div>`);
    return el;
  }

  it('reports logical edges for LTR scrolling', async () => {
    const el = await track('ltr');
    expect(scrollEdgePosition(el, true, false)).to.deep.equal({ atStart: true, atEnd: false });
    el.scrollLeft = 1000;
    expect(scrollEdgePosition(el, true, false)).to.deep.equal({ atStart: false, atEnd: true });
  });

  it('reports logical edges for RTL scrolling regardless of the scrollLeft sign convention', async () => {
    const el = await track('rtl');
    el.scrollLeft = 0;
    expect(scrollEdgePosition(el, true, true)).to.deep.equal({ atStart: true, atEnd: false });
    el.scrollLeft = -1000;
    expect(scrollEdgePosition(el, true, true)).to.deep.equal({ atStart: false, atEnd: true });
  });

  it('measures the vertical axis and treats a non-overflowing box as at both edges', async () => {
    const tall = await fixture<HTMLElement>(html`
      <div style="block-size:50px;overflow:auto"><div style="block-size:300px"></div></div>`);
    expect(scrollEdgePosition(tall, false, true)).to.deep.equal({ atStart: true, atEnd: false });
    tall.scrollTop = 1000;
    expect(scrollEdgePosition(tall, false, true)).to.deep.equal({ atStart: false, atEnd: true });
    const fits = await fixture<HTMLElement>(html`<div style="overflow:auto"><p>short</p></div>`);
    expect(scrollEdgePosition(fits, true, false)).to.deep.equal({ atStart: true, atEnd: true });
  });
});
