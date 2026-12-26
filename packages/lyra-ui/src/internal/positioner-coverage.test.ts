import { expect, fixture, html } from '@open-wc/testing';
import { platform as floatingPlatform } from '@floating-ui/dom';
import {
  place,
  placeAnchoredSurface,
  placeAnchoredSurfaceSession,
  placementConverter,
  releaseTopLayer,
} from './positioner.js';
import { isLibraryPromotedAndShowing } from './top-layer-escape.js';

const frames = async (count = 4): Promise<void> => {
  for (let index = 0; index < count; index += 1) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }
};

describe('positioner edge coverage', () => {
  it('caches placementConverter instances per fallback and normalizes placements', () => {
    const defaultConverter = placementConverter();
    const cachedDefault = placementConverter('bottom');
    const topStartConverter = placementConverter('top-start');
    expect(cachedDefault === defaultConverter).to.equal(true);
    expect(topStartConverter === defaultConverter).to.equal(false);
    expect(defaultConverter.fromAttribute?.('right-end')).to.equal('right-end');
    expect(defaultConverter.fromAttribute?.('not-a-placement')).to.equal('bottom');
    expect(topStartConverter.fromAttribute?.('invalid')).to.equal('top-start');
  });

  it('handles sync height, flip fallback strategies, vertical arrow y, and sibling subtrees', async () => {
    const wrap = await fixture<HTMLElement>(html`
      <div style="position:relative;width:300px;height:240px">
        <div style="overflow:auto;width:120px;height:120px">
          <button id="anchor" style="margin-top:40px;margin-left:20px;width:48px;height:34px">A</button>
        </div>
        <div style="overflow:auto;width:120px;height:120px">
          <div id="popup" style="width:60px;height:20px"><span id="arrow" style="width:8px;height:8px"></span></div>
        </div>
      </div>
    `);
    const anchor = wrap.querySelector<HTMLElement>('#anchor')!;
    const popup = wrap.querySelector<HTMLElement>('#popup')!;
    const arrow = wrap.querySelector<HTMLElement>('#arrow')!;

    for (const flipFallbackStrategy of ['initial-placement', 'best-fit'] as const) {
      let arrowY: number | undefined;
      const stop = place(anchor, popup, {
        placement: 'right',
        sync: 'height',
        flipFallbackStrategy,
        arrow,
        onPlaced: (result) => {
          arrowY = result.arrow?.y;
        },
      });
      try {
        await frames(4);
        expect(popup.style.height).to.equal('34px');
        expect(popup.style.width).to.equal('');
        expect(typeof arrowY).to.equal('number');
      } finally {
        stop();
      }
    }
  });

  it('handles non-HTML popups and viewless inert documents for place and placeAnchoredSurface', async () => {
    const wrap = await fixture<HTMLElement>(html`
      <div>
        <button style="position:fixed;left:40px;top:40px;width:40px;height:20px">A</button>
      </div>
    `);
    const anchor = wrap.querySelector('button')!;
    const svgPopup = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svgPopup.setAttribute('width', '40');
    svgPopup.setAttribute('height', '20');
    wrap.append(svgPopup);
    let svgPlaced = 0;
    const stopSvg = place(anchor, svgPopup as unknown as HTMLElement, {
      flip: false,
      shift: false,
      onPlaced: () => { svgPlaced += 1; },
    });
    try {
      await frames(3);
      expect(svgPlaced).to.be.greaterThan(0);
    } finally {
      stopSvg();
    }

    const inert = document.implementation.createHTMLDocument('inert-positioner');
    const inertAnchor = inert.createElement('button');
    const inertPopup = inert.createElement('div');
    inertAnchor.getBoundingClientRect = () => new DOMRect(20, 30, 40, 20);
    inertPopup.getBoundingClientRect = () => new DOMRect(0, 0, 50, 20);
    inert.body.append(inertAnchor, inertPopup);

    let inertPlaced = 0;
    const stopInert = place(inertAnchor, inertPopup, {
      flip: false,
      shift: false,
      onPlaced: () => { inertPlaced += 1; },
    });
    try {
      await frames(3);
      expect(inertPlaced).to.be.greaterThan(0);
    } finally {
      stopInert();
    }

    let inertAnchoredPlaced = 0;
    const stopInertAnchored = placeAnchoredSurface(inertAnchor, inertPopup, {
      flip: false,
      shift: false,
      onPlaced: () => { inertAnchoredPlaced += 1; },
    });
    try {
      await frames(3);
      expect(inertAnchoredPlaced).to.be.greaterThan(0);
    } finally {
      stopInertAnchored();
    }
  });

  it('handles absolute popups under unpositioned zoom, transformed document body, hidden inline probe, and zoomed inline popups', async () => {
    // 1. Absolute popup inside unpositioned zoom ancestor falls back to view.
    const zoomedWrap = await fixture<HTMLElement>(html`
      <div style="zoom:1.5">
        <button id="a" style="width:40px;height:20px">A</button>
        <div id="p" style="width:50px;height:20px"></div>
      </div>
    `);
    let zoomedPlaced = 0;
    const stopZoomed = place(
      zoomedWrap.querySelector('#a')!,
      zoomedWrap.querySelector<HTMLElement>('#p')!,
      { strategy: 'absolute', flip: false, shift: false, onPlaced: () => { zoomedPlaced += 1; } },
    );
    try {
      await frames(3);
      expect(zoomedPlaced).to.be.greaterThan(0);
    } finally {
      stopZoomed();
    }

    // 2. Fixed popup under transformed document.body retains platform fallback.
    const bodyFrame = document.createElement('iframe');
    document.body.append(bodyFrame);
    const mutableGetOffsetParent = floatingPlatform as unknown as {
      getOffsetParent: typeof floatingPlatform.getOffsetParent;
    };
    const originalGetOffsetParent = mutableGetOffsetParent.getOffsetParent;
    try {
      const doc = bodyFrame.contentDocument!;
      doc.body.style.transform = 'translateX(0px)';
      const frameAnchor = doc.createElement('button');
      frameAnchor.style.cssText = 'position:fixed;left:20px;top:20px;width:40px;height:20px';
      const framePopup = doc.createElement('div');
      framePopup.style.cssText = 'width:50px;height:20px';
      doc.body.append(frameAnchor, framePopup);
      mutableGetOffsetParent.getOffsetParent = async (element: Element, polyfill?: (el: HTMLElement) => Element | null) =>
        element === framePopup ? doc.body : originalGetOffsetParent.call(floatingPlatform, element, polyfill);
      let bodyPlaced = 0;
      const stopBody = place(frameAnchor, framePopup, {
        strategy: 'fixed',
        flip: false,
        shift: false,
        onPlaced: () => { bodyPlaced += 1; },
      });
      try {
        await frames(4);
        expect(bodyPlaced).to.be.greaterThan(0);
      } finally {
        stopBody();
      }
    } finally {
      mutableGetOffsetParent.getOffsetParent = originalGetOffsetParent;
      bodyFrame.remove();
    }

    // 3. Inline filtered containing block inside display:none makes fixedInlineCoordinates probe invisible.
    const hiddenWrap = await fixture<HTMLElement>(html`
      <div style="display:none">
        <span style="display:inline;filter:blur(0px)">
          <div id="hidden-popup" style="width:40px;height:20px"></div>
        </span>
      </div>
    `);
    const virtualAnchor = { getBoundingClientRect: () => new DOMRect(40, 40, 30, 20) };
    let hiddenPlaced = 0;
    const stopHidden = place(virtualAnchor, hiddenWrap.querySelector<HTMLElement>('#hidden-popup')!, {
      strategy: 'fixed',
      flip: false,
      shift: false,
      onPlaced: () => { hiddenPlaced += 1; },
    });
    try {
      await frames(3);
      expect(hiddenPlaced).to.be.greaterThan(0);
    } finally {
      stopHidden();
    }

    // 4. Popup with its own zoom inside an inline containing block skips inline calibration.
    const selfZoomWrap = await fixture<HTMLElement>(html`
      <div>
        <span style="position:relative;display:inline">
          <button id="a">A</button>
          <div id="p" style="zoom:1.5;width:40px;height:20px"></div>
        </span>
      </div>
    `);
    let selfZoomPlaced = 0;
    const stopSelfZoom = place(
      selfZoomWrap.querySelector('#a')!,
      selfZoomWrap.querySelector<HTMLElement>('#p')!,
      { strategy: 'absolute', flip: false, shift: false, onPlaced: () => { selfZoomPlaced += 1; } },
    );
    try {
      await frames(3);
      expect(selfZoomPlaced).to.be.greaterThan(0);
    } finally {
      stopSelfZoom();
    }
  });

  it('handles absoluteInlineCoordinates zero-scale, root-inline loop break, and non-HTML ancestor exit', async () => {
    // 1. platform.getScale returning zero scale triggers fallback to undefined.
    const zeroScaleWrap = await fixture<HTMLElement>(html`
      <div>
        <span style="position:relative;display:inline">
          <button id="a">A</button>
          <div id="p" style="width:40px;height:20px"></div>
        </span>
      </div>
    `);
    const mutablePlatform = floatingPlatform as unknown as {
      getScale: (element: HTMLElement) => Promise<{ x: number; y: number }>;
    };
    const originalGetScale = mutablePlatform.getScale;
    let zeroScalePlaced = 0;
    let zeroScaleReturned = false;
    mutablePlatform.getScale = async (element: HTMLElement) => {
      if (!zeroScaleReturned && element === zeroScaleWrap) {
        zeroScaleReturned = true;
        return { x: 0, y: 1 };
      }
      return originalGetScale.call(floatingPlatform, element);
    };
    const stopZeroScale = place(
      zeroScaleWrap.querySelector('#a')!,
      zeroScaleWrap.querySelector<HTMLElement>('#p')!,
      { strategy: 'absolute', flip: false, shift: false, onPlaced: () => { zeroScalePlaced += 1; } },
    );
    try {
      await frames(3);
      expect(zeroScaleReturned).to.equal(true);
      expect(zeroScalePlaced).to.be.greaterThan(0);
    } finally {
      stopZeroScale();
      mutablePlatform.getScale = originalGetScale;
    }

    // 2. Inline root cycle in an iframe reaches fixedContainingBlockParentNode(html) === html.
    const inlineRootFrame = document.createElement('iframe');
    document.body.append(inlineRootFrame);
    try {
      const doc = inlineRootFrame.contentDocument!;
      const view = inlineRootFrame.contentWindow!;
      doc.body.style.display = 'inline';
      const originalFrameGetComputedStyle = view.getComputedStyle.bind(view);
      view.getComputedStyle = ((element: Element, pseudo?: string | null) => {
        if (element === doc.documentElement) {
          return { display: 'contents', zoom: '1' } as unknown as CSSStyleDeclaration;
        }
        return originalFrameGetComputedStyle(element, pseudo);
      }) as typeof view.getComputedStyle;
      const span = doc.createElement('span');
      span.style.cssText = 'position:relative;display:inline';
      const anchor = doc.createElement('button');
      anchor.textContent = 'A';
      const popup = doc.createElement('div');
      popup.style.cssText = 'width:40px;height:20px';
      span.append(anchor, popup);
      doc.body.append(span);
      let inlineRootPlaced = 0;
      const stopInlineRoot = place(anchor, popup, {
        strategy: 'absolute',
        flip: false,
        shift: false,
        onPlaced: () => { inlineRootPlaced += 1; },
      });
      try {
        await frames(4);
        expect(inlineRootPlaced).to.be.greaterThan(0);
      } finally {
        stopInlineRoot();
        view.getComputedStyle = originalFrameGetComputedStyle;
      }
    } finally {
      inlineRootFrame.remove();
    }

    // 3. Inline containing block directly inside SVG <foreignObject> exits the HTMLElement loop.
    const svgWrap = await fixture<HTMLElement>(html`
      <svg width="200" height="200">
        <foreignObject x="0" y="0" width="200" height="200">
          <span xmlns="http://www.w3.org/1999/xhtml" style="position:relative;display:inline">
            <button id="a">A</button>
            <div id="p" style="width:40px;height:20px"></div>
          </span>
        </foreignObject>
      </svg>
    `);
    let svgInlinePlaced = 0;
    const stopSvgInline = place(
      svgWrap.querySelector('#a')!,
      svgWrap.querySelector<HTMLElement>('#p')!,
      { strategy: 'absolute', flip: false, shift: false, onPlaced: () => { svgInlinePlaced += 1; } },
    );
    try {
      await frames(3);
      expect(svgInlinePlaced).to.be.greaterThan(0);
    } finally {
      stopSvgInline();
    }
  });

  it('handles placeAnchoredSurface virtual anchors, top-layer release on absolute switch, invalidation during hooks, and afterResolve fallbacks', async () => {
    const wrap = await fixture<HTMLElement>(html`
      <div>
        <button id="anchor" style="position:fixed;left:40px;top:60px;width:40px;height:20px">A</button>
        <div id="popup" style="width:50px;height:20px"></div>
        <div id="bridge"></div>
      </div>
    `);
    const anchor = wrap.querySelector<HTMLElement>('#anchor')!;
    const popup = wrap.querySelector<HTMLElement>('#popup')!;
    const bridge = wrap.querySelector<HTMLElement>('#bridge')!;

    // 1. VirtualAnchor without contextElement and with contextElement.
    let noCtxPlaced = 0;
    const stopNoCtx = placeAnchoredSurface(
      { getBoundingClientRect: () => anchor.getBoundingClientRect() },
      popup,
      { flip: false, shift: false, onPlaced: () => { noCtxPlaced += 1; } },
    );
    try {
      await frames(3);
      expect(noCtxPlaced).to.be.greaterThan(0);
    } finally {
      stopNoCtx();
    }

    let withCtxPlaced = 0;
    const stopWithCtx = placeAnchoredSurface(
      { getBoundingClientRect: () => anchor.getBoundingClientRect(), contextElement: anchor },
      popup,
      { flip: false, shift: false, onPlaced: () => { withCtxPlaced += 1; } },
    );
    try {
      await frames(3);
      expect(withCtxPlaced).to.be.greaterThan(0);
    } finally {
      stopWithCtx();
    }

    // 2. Switching a promoted top-layer fixed popup to strategy: 'absolute' releases its top-layer lease.
    const stopPromoted = placeAnchoredSurface(anchor, popup, {
      strategy: 'fixed',
      topLayer: true,
      flip: false,
      shift: false,
    });
    await frames(2);
    const wasPromoted = isLibraryPromotedAndShowing(popup);
    stopPromoted();
    const stopAbsolute = placeAnchoredSurface(anchor, popup, {
      strategy: 'absolute',
      flip: false,
      shift: false,
    });
    try {
      await frames(2);
      if (wasPromoted) expect(isLibraryPromotedAndShowing(popup)).to.equal(false);
    } finally {
      stopAbsolute();
      releaseTopLayer(popup);
    }

    // 3. Invalidating the session inside beforeCompute() (via bridge beforetoggle) aborts before computePosition.
    let beforeComputePlaced = 0;
    let bridgeSession: ReturnType<typeof placeAnchoredSurfaceSession> | undefined;
    let invalidateNext = false;
    const onBridgeBeforeToggle = () => {
      if (invalidateNext) {
        invalidateNext = false;
        bridgeSession?.invalidate();
      }
    };
    bridge.addEventListener('beforetoggle', onBridgeBeforeToggle);
    try {
      bridgeSession = placeAnchoredSurfaceSession(anchor, popup, {
        strategy: 'fixed',
        hoverBridge: bridge,
        flip: false,
        shift: false,
        onPlaced: () => { beforeComputePlaced += 1; },
      });
      await frames(3);
      const settled = beforeComputePlaced;
      // Put bridge under a trap and trigger a fresh update so beforeCompute promotes bridge and fires beforetoggle.
      wrap.style.transform = 'translateX(0px)';
      invalidateNext = true;
      bridgeSession.update();
      await frames(3);
      expect(beforeComputePlaced).to.equal(settled);
    } finally {
      bridge.removeEventListener('beforetoggle', onBridgeBeforeToggle);
      bridgeSession?.();
      releaseTopLayer(popup);
      releaseTopLayer(bridge);
      wrap.style.transform = '';
    }

    // 4. Disposing during afterResolve (when popup becomes trapped mid-flight and beforetoggle cancels promotion)
    //    rolls back at the post-afterResolve isCurrent() check without committing coordinates.
    let afterResolveSession: ReturnType<typeof placeAnchoredSurfaceSession> | undefined;
    let stopOnPopupBeforeToggle = false;
    const onPopupBeforeToggle = (event: Event) => {
      if (stopOnPopupBeforeToggle) {
        stopOnPopupBeforeToggle = false;
        event.preventDefault();
        afterResolveSession?.();
      }
    };
    popup.addEventListener('beforetoggle', onPopupBeforeToggle);
    let afterResolvePlaced = 0;
    try {
      afterResolveSession = placeAnchoredSurfaceSession(anchor, popup, {
        strategy: 'fixed',
        flip: false,
        shift: false,
        onPlaced: () => { afterResolvePlaced += 1; },
      });
      await frames(3);
      const settled = afterResolvePlaced;
      wrap.style.transform = 'translateX(0px)';
      stopOnPopupBeforeToggle = true;
      afterResolveSession.update();
      await frames(3);
      expect(afterResolvePlaced).to.equal(settled);
      expect(afterResolveSession.isActive()).to.equal(false);
    } finally {
      popup.removeEventListener('beforetoggle', onPopupBeforeToggle);
      afterResolveSession?.();
      releaseTopLayer(popup);
      wrap.style.transform = '';
    }

    // 5. Exception thrown inside afterResolve (e.g. zoom compensation style write throws) is contained and placement commits.
    const zoomHost = await fixture<HTMLElement>(html`
      <div style="zoom:1.5">
        <button id="za" style="width:40px;height:20px">A</button>
        <div id="zp" style="width:50px;height:20px"></div>
      </div>
    `);
    const zp = zoomHost.querySelector<HTMLElement>('#zp')!;
    const originalSetProperty = zp.style.setProperty.bind(zp.style);
    zp.style.setProperty = (property: string, value: string | null, priority?: string) => {
      if (property === 'zoom') throw new Error('blocked zoom write');
      originalSetProperty(property, value, priority);
    };
    let afterResolveCatchPlaced = 0;
    const stopAfterResolveCatch = placeAnchoredSurface(zoomHost.querySelector('#za')!, zp, {
      strategy: 'absolute',
      flip: false,
      shift: false,
      onPlaced: () => { afterResolveCatchPlaced += 1; },
    });
    try {
      await frames(3);
      expect(afterResolveCatchPlaced).to.be.greaterThan(0);
      expect(zp.style.left).to.not.equal('');
    } finally {
      zp.style.setProperty = originalSetProperty;
      stopAfterResolveCatch();
    }

    // 6. Resolved placement falls back to view when platform bypasses getOffsetParent.
    const mutablePlatform = floatingPlatform as unknown as {
      getElementRects: (...args: unknown[]) => Promise<unknown>;
      detectOverflow?: (...args: unknown[]) => Promise<unknown>;
    };
    const originalGetElementRects = mutablePlatform.getElementRects;
    const originalDetectOverflow = mutablePlatform.detectOverflow;
    let fallbackViewPlaced = 0;
    mutablePlatform.getElementRects = async () => ({
      reference: { x: 40, y: 60, width: 40, height: 20 },
      floating: { x: 0, y: 0, width: 50, height: 20 },
    });
    mutablePlatform.detectOverflow = async () => ({ top: 0, right: 0, bottom: 0, left: 0 });
    const stopFallbackView = placeAnchoredSurface(anchor, popup, {
      strategy: 'fixed',
      flip: false,
      shift: false,
      onPlaced: () => { fallbackViewPlaced += 1; },
    });
    try {
      await frames(3);
      expect(fallbackViewPlaced).to.be.greaterThan(0);
    } finally {
      mutablePlatform.getElementRects = originalGetElementRects;
      if (originalDetectOverflow === undefined) delete mutablePlatform.detectOverflow;
      else mutablePlatform.detectOverflow = originalDetectOverflow;
      stopFallbackView();
      releaseTopLayer(popup);
    }
  });

  it('handles missing visualViewport and degenerate ResizeObserver entries safely', async () => {
    // 1. Owner window with visualViewport === null skips visualViewport scroll/resize target.
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const doc = frame.contentDocument!;
      const view = frame.contentWindow!;
      Object.defineProperty(view, 'visualViewport', { configurable: true, get: () => null });
      const anchor = doc.createElement('button');
      anchor.style.cssText = 'position:fixed;left:20px;top:20px;width:40px;height:20px';
      const popup = doc.createElement('div');
      popup.style.cssText = 'width:50px;height:20px';
      doc.body.append(anchor, popup);
      let placed = 0;
      const stop = place(anchor, popup, {
        flip: false,
        shift: false,
        onPlaced: () => { placed += 1; },
      });
      try {
        await frames(4);
        expect(placed).to.be.greaterThan(0);
      } finally {
        stop();
      }
    } finally {
      frame.remove();
    }

    // 2. ResizeObserver entry with empty borderBoxSize or viewless target triggers recomputation safely.
    const NativeObserver = window.ResizeObserver;
    const callbacks: ((entries: ResizeObserverEntry[], observer: ResizeObserver) => void)[] = [];
    const observers: ResizeObserver[] = [];
    window.ResizeObserver = class extends NativeObserver {
      constructor(callback: ResizeObserverCallback) {
        super(callback);
        callbacks.push(callback);
        observers.push(this);
      }
    };
    let stop: (() => void) | undefined;
    try {
      const wrap = await fixture<HTMLElement>(html`
        <div>
          <button id="a" style="position:fixed;left:20px;top:100px;width:80px;height:20px">A</button>
          <div id="p" style="width:50px;height:20px"></div>
        </div>
      `);
      const anchor = wrap.querySelector<HTMLElement>('#a')!;
      const popup = wrap.querySelector<HTMLElement>('#p')!;
      let updates = 0;
      stop = place(anchor, popup, { flip: false, shift: false, onPlaced: () => { updates += 1; } });
      await frames(4);
      const callback = callbacks.at(-1)!;
      const observer = observers.at(-1)!;

      const beforeEmptyBox = updates;
      callback(
        [{ target: popup, borderBoxSize: [] } as unknown as ResizeObserverEntry],
        observer,
      );
      await frames(3);
      expect(updates).to.be.greaterThan(beforeEmptyBox);

      const inertDoc = document.implementation.createHTMLDocument('ro-inert');
      const inertTarget = inertDoc.createElement('div');
      const beforeInertTarget = updates;
      callback(
        [{
          target: inertTarget,
          borderBoxSize: [{ inlineSize: 80, blockSize: 20 }],
        } as unknown as ResizeObserverEntry],
        observer,
      );
      await frames(3);
      expect(updates).to.equal(beforeInertTarget);
    } finally {
      stop?.();
      window.ResizeObserver = NativeObserver;
    }
  });
});
