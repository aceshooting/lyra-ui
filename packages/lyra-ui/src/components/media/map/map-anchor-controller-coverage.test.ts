import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { activateNonmodalOverlay } from '../../../internal/nonmodal-overlay-manager.js';
import {
  createChildAnchors,
  MapAnchorChildren,
  MapAnchorController,
  type MapAnchorHost,
} from './map-anchor-controller.js';
import { MAP_ANCHOR_SEAM, type MapAnchorChild } from './map-anchor-seam.js';
import type { MapLibreMapCapability } from './map-loader.js';
import type { MapHost, MapServices } from './map-session-context.js';

function createAnchorHarness(doc: Document, options: {
  child?: boolean;
  closable?: boolean;
  withSlot?: boolean;
  slotText?: string;
  autofocusNested?: boolean;
  hasFallback?: boolean;
  onWrapperFocus?: () => void;
} = {}) {
  const element = doc.createElement('div') as unknown as HTMLElement & {
    anchorBoundary?: undefined;
    anchorSafeArea?: undefined;
    readonly isUpdatePending: boolean;
    requestUpdate(): void;
    project(lngLat: readonly [number, number]): readonly [number, number] | undefined;
  };
  element.style.cssText = 'position:relative;width:400px;height:300px';
  Object.defineProperty(element, 'isUpdatePending', { configurable: true, get: () => false });
  element.requestUpdate = () => {};
  element.project = () => [200, 150] as const;

  const container = doc.createElement('div');
  container.style.cssText = 'position:relative;width:400px;height:300px';
  const fence = doc.createElement('div');
  fence.style.cssText = 'position:absolute;inset:0';
  const wrapper = doc.createElement('div');
  wrapper.hidden = true;
  wrapper.style.cssText = 'position:absolute;width:120px;height:60px';

  const shadowHost = doc.createElement('div');
  const shadow = shadowHost.attachShadow({ mode: 'open' });
  const slot = doc.createElement('slot');
  shadow.append(slot);
  if (options.withSlot !== false) {
    if (options.autofocusNested) {
      const box = doc.createElement('div');
      box.setAttribute('autofocus', '');
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Nested Autofocus Button';
      box.append(btn);
      shadowHost.append(box);
    } else if (options.slotText !== undefined) {
      shadowHost.append(doc.createTextNode(options.slotText));
    } else {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Anchor Action';
      shadowHost.append(btn);
    }
  }
  wrapper.append(shadowHost);
  fence.append(wrapper);
  container.append(fence);
  element.append(container);
  doc.body.append(element);

  const fallbackBtn = doc.createElement('button');
  fallbackBtn.type = 'button';
  fallbackBtn.textContent = 'Fallback';
  doc.body.append(fallbackBtn);

  const fakeMap = {} as MapLibreMapCapability;
  let coords: readonly [number, number] | null = [10, 20];
  let closable = options.closable ?? true;
  let wrapperOverride: HTMLElement | undefined = wrapper;
  let contentOverride: HTMLSlotElement | null | undefined = options.withSlot === false ? null : slot;
  let lostEl: Element | undefined;
  let autofocusReady = Boolean(options.autofocusNested);
  let placedCount = 0;
  const closedDetails: unknown[] = [];

  const host: MapAnchorHost = {
    element,
    key: `test-anchor-${Math.random()}`,
    overlayHost: element,
    child: options.child,
    container: () => container,
    map: () => fakeMap,
    generations: () => [1, 1] as const,
    updateActive: () => false,
    afterUpdate: (cb) => { cb(); },
    interactionBlocked: () => false,
    direction: () => 'ltr',
    mapSafeArea: () => undefined,
    wrapper: () => wrapperOverride,
    fence: () => fence,
    content: () => contentOverride,
    styleLoaded: () => true,
    request: () => coords,
    boundary: () => undefined,
    safeArea: () => undefined,
    closable: () => closable,
    pending: () => false,
    retire: () => { coords = null; },
    emitClose: (detail) => { closedDetails.push(detail); },
    fallback: options.hasFallback ? () => fallbackBtn : undefined,
    lost: () => lostEl,
    placed: (placed) => { if (placed) placedCount += 1; },
    autofocus: () => {
      const was = autofocusReady;
      autofocusReady = false;
      return was;
    },
  };

  return {
    element,
    container,
    fence,
    wrapper,
    slot,
    shadowHost,
    fallbackBtn,
    host,
    closedDetails,
    placedCount: () => placedCount,
    setCoords(next: readonly [number, number] | null) { coords = next; },
    setClosable(next: boolean) { closable = next; },
    setWrapper(next: HTMLElement | undefined) { wrapperOverride = next; },
    setContent(next: HTMLSlotElement | null | undefined) { contentOverride = next; },
    setLost(next: Element | undefined) { lostEl = next; },
    cleanup() {
      element.remove();
      fallbackBtn.remove();
    },
  };
}

describe('map-anchor-controller coverage', () => {
  it('handles autofocus inside a non-focusable autofocus container, toggling closable off, close without returnTarget, and repair(null)', async () => {
    const h = createAnchorHarness(document, { child: true, closable: true, autofocusNested: true, hasFallback: true });
    const controller = new MapAnchorController(h.host);
    try {
      controller.sync();
      await waitUntil(() => !h.wrapper.hidden && h.shadowHost.querySelector('button')?.matches(':focus'),
        'nested autofocus button focused');

      // Flip closable to false and resync -> syncOverlay deactivates the overlay cleanly (line 407).
      const beforeNoClose = h.placedCount();
      h.setClosable(false);
      controller.sync();
      await waitUntil(() => h.placedCount() > beforeNoClose, 'placed without closable');

      // Re-enable closable, close without returnTarget -> exercises close() repair fallback (line 239).
      const beforeReClose = h.placedCount();
      h.setClosable(true);
      controller.sync();
      await waitUntil(() => h.placedCount() > beforeReClose, 'placed with closable');
      expect(controller.close('api')).to.equal(true);
      expect(h.closedDetails.length).to.equal(1);

      // capture() with missing wrapper returns null; repair(null) is a no-op.
      h.setWrapper(undefined);
      expect(controller.capture()).to.equal(null);
      controller.repair(null);
    } finally {
      controller.dispose();
      h.cleanup();
    }
  });

  it('handles missing slot content, whitespace-only text, detached realm view(), and reentrant sync/hide invalidations', async () => {
    const h = createAnchorHarness(document, { slotText: '   ' });
    const controller = new MapAnchorController(h.host);
    try {
      // Whitespace-only text node -> hasContent() returns false -> hides.
      controller.sync();
      expect(h.wrapper.hidden).to.equal(true);

      // Null content slot -> hasContent() returns false.
      h.setContent(null);
      controller.sync();
      expect(h.wrapper.hidden).to.equal(true);
    } finally {
      controller.dispose();
      h.cleanup();
    }

    // Reentrant invalidation inside container.clientWidth getter and getBoundingClientRect during sync().
    const h2 = createAnchorHarness(document, { slotText: 'Visible text', hasFallback: false });
    const ctrl2 = new MapAnchorController(h2.host);
    let invalidateOnWidth = true;
    const savedWidth = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth');
    Object.defineProperty(h2.container, 'clientWidth', {
      configurable: true,
      get() {
        if (invalidateOnWidth) {
          invalidateOnWidth = false;
          ctrl2.invalidate();
        }
        return savedWidth?.get?.call(this) ?? 400;
      },
    });
    try {
      ctrl2.sync();
      // Now invalidate inside getBoundingClientRect on container (line 533).
      const realRect = h2.container.getBoundingClientRect.bind(h2.container);
      let invalidateOnRect = true;
      h2.container.getBoundingClientRect = () => {
        if (invalidateOnRect) {
          invalidateOnRect = false;
          ctrl2.invalidate();
        }
        return realRect();
      };
      ctrl2.sync();

      // Reentrant invalidation inside host.lost() during hide() (line 258).
      h2.setLost(document.createElement('button'));
      const origLost = h2.host.lost;
      (h2.host as { lost?: () => Element | undefined }).lost = () => {
        ctrl2.invalidate();
        return origLost?.();
      };
      ctrl2.hide(true, false);

      // suspendAdmission when already unplaced.
      ctrl2.suspendAdmission();
    } finally {
      delete (h2.container as unknown as { clientWidth?: unknown }).clientWidth;
      ctrl2.dispose();
      h2.cleanup();
    }

    // Detached iframe realm -> view() returns null (line 162) and schedule() runs sync synchronously.
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe title="Anchor realm" style="width:400px;height:300px"></iframe>`);
    const doc = iframe.contentDocument!;
    const h3 = createAnchorHarness(doc, { slotText: 'Frame text' });
    const ctrl3 = new MapAnchorController(h3.host);
    iframe.remove();
    expect(iframe.contentWindow === null).to.equal(true);
    ctrl3.schedule();
    ctrl3.dispose();
    h3.cleanup();
  });

  it('handles throwing overlay restoreFocusTo updates in focusIn/captureReturnTarget and MapAnchorChildren unknown focus + focusout cleanup', async () => {
    const h = createAnchorHarness(document, { child: true, closable: true });
    const controller = new MapAnchorController(h.host);
    const outsideBtn = document.createElement('button');
    outsideBtn.textContent = 'Outside';
    document.body.append(outsideBtn);

    try {
      controller.sync();
      await waitUntil(() => h.placedCount() > 0);
      // Inject a throwing updateRestoreFocusTo on the private overlay handle to hit #keepReturnTarget catch.
      const seam = controller as unknown as {
        overlay?: { updateRestoreFocusTo(target: HTMLElement | null): void; deactivate(opts?: unknown): void; suspend(): void; resume(): void; isTopmost(): boolean };
      };
      const realOverlay = seam.overlay;
      expect(realOverlay).to.not.equal(undefined);
      const origUpdate = realOverlay!.updateRestoreFocusTo.bind(realOverlay);
      realOverlay!.updateRestoreFocusTo = () => { throw new Error('restoreFocusTo failed'); };
      try {
        outsideBtn.focus();
        controller.focus();
        controller.focusIn(new FocusEvent('focusin', { relatedTarget: outsideBtn }));
      } finally {
        realOverlay!.updateRestoreFocusTo = origUpdate;
      }

      // MapAnchorChildren: run(unknownAnchor, 'focus') returns false; focusout with null relatedTarget clears entry.focused.
      const children = new MapAnchorChildren(
        {
          element: h.element,
          container: () => h.container,
          map: () => h.host.map(),
          generations: () => [1, 1] as const,
          updateActive: () => false,
          afterUpdate: (cb) => { cb(); },
          interactionBlocked: () => false,
          direction: () => 'ltr',
          mapSafeArea: () => undefined,
          engineReady: () => true,
          canvas: () => outsideBtn,
        },
        [],
      );
      const fakeAnchor = document.createElement('div') as unknown as MapAnchorChild;
      expect(children.run(fakeAnchor, 'focus')).to.equal(false);

      // Attach a real-shaped child anchor, focus inside it, then dispatch focusout with relatedTarget: null while focus moves outside.
      const childHost = document.createElement('div');
      const childShadow = childHost.attachShadow({ mode: 'open' });
      const childFence = document.createElement('div');
      childFence.className = 'fence';
      const childBase = document.createElement('div');
      childBase.setAttribute('part', 'base');
      const childSlot = document.createElement('slot');
      childBase.append(childSlot);
      childFence.append(childBase);
      childShadow.append(childFence);
      const innerBtn = document.createElement('button');
      innerBtn.textContent = 'Child Inner';
      childHost.append(innerBtn);
      Object.assign(childHost, {
        open: true,
        lngLat: [0, 0],
        closable: true,
        isUpdatePending: false,
        [MAP_ANCHOR_SEAM]: () => undefined,
      });
      document.body.append(childHost);
      try {
        children.run(childHost as unknown as MapAnchorChild, 'attach');
        innerBtn.focus();
        childHost.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
        outsideBtn.focus();
        childHost.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true, relatedTarget: null }));
        await Promise.resolve();
        await Promise.resolve();
        children.run(childHost as unknown as MapAnchorChild, 'detach');
      } finally {
        childHost.remove();
        children.dispose();
      }
    } finally {
      outsideBtn.remove();
      controller.dispose();
      h.cleanup();
    }
  });

  it('covers stop(), rebase restoreFocusTo, nested overlay reRegister, createChildAnchors canvas fallback, and invalid coordinates', async () => {
    // 1) Rebase restoreFocusTo callback + panel() undefined + cross-document orderReservation + nested overlay reRegister.
    const opener = document.createElement('button');
    opener.textContent = 'Opener';
    document.body.append(opener);

    const h1 = createAnchorHarness(document, { child: true, closable: true });
    const h2 = createAnchorHarness(document, { child: true, closable: true });
    // Share the same parent map element so both anchors rank together.
    h2.element.remove();
    const sharedOverlayHost2 = document.createElement('div');
    h1.element.append(sharedOverlayHost2);
    sharedOverlayHost2.append(h2.fence);
    const host2: MapAnchorHost = {
      ...h2.host,
      element: h1.element,
      overlayHost: sharedOverlayHost2,
      container: () => h1.container,
      fence: () => h2.fence,
      wrapper: () => h2.wrapper,
    };

    const ctrl1 = new MapAnchorController(h1.host);
    const ctrl2 = new MapAnchorController(host2);
    try {
      opener.focus();
      ctrl1.sync();
      await waitUntil(() => h1.placedCount() > 0);
      ctrl2.sync();
      await waitUntil(() => h2.placedCount() > 0);

      // Open a nested nonmodal overlay anchored inside h2.wrapper so raising ctrl1 checks anchored(other) via composedContains.
      const nestedHost = document.createElement('div');
      const nestedBtn = document.createElement('button');
      nestedBtn.textContent = 'Nested';
      nestedHost.append(nestedBtn);
      h2.wrapper.append(nestedHost);
      const innerBtn2 = h2.shadowHost.querySelector('button')!;
      innerBtn2.focus();
      const nestedOverlay = activateNonmodalOverlay({
        host: nestedHost,
        panel: () => nestedHost,
        onEscape: () => undefined,
        restoreFocusTo: innerBtn2,
      });
      // Raising ctrl1 sees nestedHost inside sibling h2.wrapper (anchored() via composedContains).
      ctrl1.raise();
      nestedOverlay.deactivate({ restoreFocus: false });

      // Exercise overlay panel() returning null when wrapper becomes undefined (line 554),
      // and overlay-stack's suspend-on-disconnect calling restoreFocusTo() with #returnTarget set and unset (line 556).
      const seam1 = ctrl1 as unknown as { overlay?: { focusAutofocus(): boolean } };
      h1.setWrapper(undefined);
      expect(seam1.overlay?.focusAutofocus()).to.equal(false);
      h1.setWrapper(h1.wrapper);
      // Blur active element so activeElement is document.body -> overlay-stack suspend-on-disconnect
      // invokes restoreFocusTo() with #returnTarget (opener) populated.
      (document.activeElement as HTMLElement | null)?.blur?.();
      ctrl1.hide(false, false);
      h1.element.remove();
      await Promise.resolve();
      await Promise.resolve();

      // Open a fresh anchor while document.activeElement reports null so #returnTarget stays undefined,
      // then suspend and disconnect to hit `this.#returnTarget ?? null` null arm on line 556.
      const hNull = createAnchorHarness(document, { child: true, closable: true });
      const ctrlNull = new MapAnchorController(hNull.host);
      Object.defineProperty(document, 'activeElement', { configurable: true, get: () => null });
      try {
        ctrlNull.sync();
        await waitUntil(() => hNull.placedCount() > 0);
      } finally {
        Reflect.deleteProperty(document, 'activeElement');
      }
      try {
        ctrlNull.hide(false, false);
        hNull.element.remove();
        await Promise.resolve();
        await Promise.resolve();
      } finally {
        ctrlNull.dispose();
        hNull.cleanup();
      }

      // Exercise optional retire/emitClose when closing a controller whose host omits them.
      const hOpt = createAnchorHarness(document, { child: false, closable: true });
      const optHost: MapAnchorHost = { ...hOpt.host, retire: undefined, emitClose: undefined };
      const ctrlOpt = new MapAnchorController(optHost);
      try {
        ctrlOpt.sync();
        await waitUntil(() => hOpt.placedCount() > 0);
        expect(ctrlOpt.close('api')).to.equal(true);
      } finally {
        ctrlOpt.dispose();
        hOpt.cleanup();
      }

      expect(opener.isConnected).to.equal(true);
    } finally {
      ctrl1.dispose();
      ctrl2.dispose();
      h1.cleanup();
      h2.cleanup();
      opener.remove();
    }

    // 2) Invalid coordinates hit #point() guard branches.
    const hCoord = createAnchorHarness(document, { closable: false });
    const ctrlCoord = new MapAnchorController(hCoord.host);
    try {
      for (const bad of [
        [Number.NaN, 0],
        [0, Number.POSITIVE_INFINITY],
        [0, 95],
        ['x' as unknown as number, 0],
        [0, 'y' as unknown as number],
      ] as ReadonlyArray<readonly [number, number]>) {
        hCoord.setCoords(bad);
        ctrlCoord.sync();
        expect(hCoord.wrapper.hidden).to.equal(true);
      }
    } finally {
      ctrlCoord.dispose();
      hCoord.cleanup();
    }

    // 3) MapAnchorChildren.stop() + createChildAnchors canvas() undefined and throwing paths.
    const hChild = createAnchorHarness(document, { child: true });
    let canvasMode: 'undef' | 'throw' = 'undef';
    const fakeSession = {
      connection: 1,
      map: {
        getCanvas: () => {
          if (canvasMode === 'throw') throw new Error('canvas failed');
          return undefined;
        },
      } as unknown as MapLibreMapCapability,
      styleGeneration: 1,
      styleLoaded: true,
      engine: { mapLoadEmitted: true },
      updating: false,
      pointer: { blocked: () => false },
      view: {
        containerEl: hChild.container,
        effectiveDirection: 'ltr' as const,
        scheduleAfterUpdate: (cb: () => void) => { cb(); },
      },
    } as unknown as MapServices;
    const childEl = document.createElement('div');
    const childShadow = childEl.attachShadow({ mode: 'open' });
    const childFence = document.createElement('div');
    childFence.className = 'fence';
    const childBase = document.createElement('div');
    childBase.setAttribute('part', 'base');
    childBase.append(document.createElement('slot'));
    childFence.append(childBase);
    childShadow.append(childFence);
    const childBtn = document.createElement('button');
    childBtn.textContent = 'Go';
    childEl.append(childBtn);
    Object.assign(childEl, {
      open: true,
      lngLat: [0, 0],
      closable: true,
      isUpdatePending: false,
      [MAP_ANCHOR_SEAM]: () => undefined,
    });
    document.body.append(childEl);
    const children = createChildAnchors(
      { effectiveSafeArea: () => undefined, childSet: new Set([childEl as unknown as MapAnchorChild]) },
      fakeSession,
      hChild.element as unknown as MapHost,
    );
    try {
      children.stop();
      // Trigger repair with fallback invoking canvas() -> undefined and throwing.
      children.run(childEl as unknown as MapAnchorChild, 'repair', {
        activeElement: childBtn,
        candidate: null,
        document,
        owner: childBase,
      });
      canvasMode = 'throw';
      children.run(childEl as unknown as MapAnchorChild, 'repair', {
        activeElement: childBtn,
        candidate: null,
        document,
        owner: childBase,
      });
      // Child focusout with disconnected focused element hits false arm of microtask check.
      childBtn.focus();
      childEl.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
      childBtn.remove();
      childEl.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true, relatedTarget: null }));
      await Promise.resolve();
      expect(childBtn.isConnected).to.equal(false);
    } finally {
      childEl.remove();
      children.dispose();
      hChild.cleanup();
    }
  });

  it('covers applyFenceStyles, measureFenceClip, commitSync, focus, syncOverlay, suspendAdmission, and detached arrow guards', async () => {
    // 1) Stale & throwing applyFenceStyles, measureFenceClip, commitSync, and sync() when measureFenceClip fails.
    const h = createAnchorHarness(document, { child: true, closable: true, hasFallback: false });
    const ctrl = new MapAnchorController(h.host);
    try {
      const prepared = ctrl.prepareSync({ containerMetrics: new Map(), boundaryRects: new Map() })!;
      expect(prepared).to.not.equal(null);

      // Throwing fence.style setter during applyFenceStyles (while current() is true).
      const origStyle = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'style')!;
      Object.defineProperty(h.fence, 'style', {
        configurable: true,
        get() { throw new Error('style write blocked'); },
      });
      ctrl.applyFenceStyles(prepared);
      // Stale prepared skips applyFenceStyles / measureFenceClip / commitSync immediately.
      ctrl.invalidate();
      ctrl.applyFenceStyles(prepared);
      expect(ctrl.measureFenceClip(prepared)).to.equal(false);
      ctrl.commitSync(prepared);

      // Restore style, test throwing fence.getBoundingClientRect() in measureFenceClip + sync() early return.
      Object.defineProperty(h.fence, 'style', origStyle);
      const realFenceRect = h.fence.getBoundingClientRect.bind(h.fence);
      h.fence.getBoundingClientRect = () => { throw new Error('rect blocked'); };
      ctrl.sync();
      expect(h.wrapper.hidden).to.equal(true);
      h.fence.getBoundingClientRect = realFenceRect;

      // Throwing during commitSync (wrapper.hidden setter throws) hits catch block.
      const prepared2 = ctrl.prepareSync({ containerMetrics: new Map(), boundaryRects: new Map() })!;
      ctrl.applyFenceStyles(prepared2);
      expect(ctrl.measureFenceClip(prepared2)).to.equal(true);
      const origHidden = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'hidden')!;
      Object.defineProperty(h.wrapper, 'hidden', {
        configurable: true,
        get() { return origHidden.get!.call(this); },
        set(value: boolean) {
          if (value === false) throw new Error('hidden write blocked');
          origHidden.set!.call(this, value);
        },
      });
      ctrl.commitSync(prepared2);
      Object.defineProperty(h.wrapper, 'hidden', origHidden);
      expect(h.wrapper.hidden).to.equal(true);

      // Repair without returnTarget hits all #repairFrom candidate fallback arms (undefined, () => null, () => fallbackBtn).
      for (const fallback of [undefined, () => null, () => h.fallbackBtn]) {
        (h.host as { fallback?: () => HTMLElement | null }).fallback = fallback;
        ctrl.hide(false, true);
        Object.defineProperty(document, 'activeElement', { configurable: true, get: () => null });
        try {
          const beforeRepair = h.placedCount();
          ctrl.sync();
          await waitUntil(() => h.placedCount() > beforeRepair);
        } finally {
          Reflect.deleteProperty(document, 'activeElement');
        }
        const btn = h.shadowHost.querySelector('button')!;
        btn.focus();
        ctrl.hide(true, false);
        expect(h.wrapper.hidden).to.equal(true);
      }
      (h.host as { fallback?: () => HTMLElement | null }).fallback = undefined;
    } finally {
      ctrl.dispose();
      h.cleanup();
    }

    // 2) focus() invalidation during #captureReturnTarget, suspendAdmission() when hide() aborts early,
    //    #syncOverlay epoch/closable flip, and commitSync reentrancy/stale guards (lines 803, 806, 825, 834, 843-846).
    const h2 = createAnchorHarness(document, { child: true, closable: true });
    let dir: 'ltr' | 'rtl' = 'ltr';
    (h2.host as { direction: () => 'ltr' | 'rtl' }).direction = () => dir;
    const ctrl2 = new MapAnchorController(h2.host);
    try {
      const p0 = h2.placedCount();
      ctrl2.sync();
      await waitUntil(() => h2.placedCount() > p0);

      // suspendAdmission when host.lost() invalidates during hide() leaves #placement set -> hits line 571 return.
      const origLost = h2.host.lost;
      (h2.host as { lost?: () => Element | undefined }).lost = () => {
        ctrl2.invalidate();
        return origLost?.();
      };
      ctrl2.suspendAdmission();
      (h2.host as { lost?: () => Element | undefined }).lost = origLost;

      // Re-sync and wait for placement, then invalidate inside overlay.updateRestoreFocusTo during focus() -> hits line 372.
      const p1 = h2.placedCount();
      ctrl2.sync();
      await waitUntil(() => h2.placedCount() > p1);
      const outside = document.createElement('button');
      document.body.append(outside);
      outside.focus();
      const seam = ctrl2 as unknown as {
        overlay?: { updateRestoreFocusTo(target: HTMLElement | null): void };
      };
      expect(seam.overlay).to.not.equal(undefined);
      const realUpdate = seam.overlay!.updateRestoreFocusTo.bind(seam.overlay);
      seam.overlay!.updateRestoreFocusTo = () => { ctrl2.invalidate(); };
      expect(ctrl2.focus()).to.equal(false);
      seam.overlay!.updateRestoreFocusTo = realUpdate;
      outside.remove();

      // commitSync line 825: start a pending placement (still concealed via wrapper.style), then replace with dir='rtl'
      // so previous.handle() synchronously releases wrapper.style and our getter invalidates before line 825.
      ctrl2.hide(false, true);
      dir = 'ltr';
      ctrl2.sync();
      dir = 'rtl';
      const prepPrev = ctrl2.prepareSync({ containerMetrics: new Map(), boundaryRects: new Map() })!;
      ctrl2.applyFenceStyles(prepPrev);
      expect(ctrl2.measureFenceClip(prepPrev)).to.equal(true);
      const origWrapperStyle = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'style')!;
      let trippedPrevStyle = false;
      Object.defineProperty(h2.wrapper, 'style', {
        configurable: true,
        get() {
          const style = origWrapperStyle.get!.call(this);
          if (!trippedPrevStyle) {
            trippedPrevStyle = true;
            ctrl2.invalidate();
          }
          return style;
        },
      });
      try {
        ctrl2.commitSync(prepPrev);
      } finally {
        Object.defineProperty(h2.wrapper, 'style', origWrapperStyle);
      }
      expect(trippedPrevStyle).to.equal(true);

      // commitSync lines 843-846: clear previous placement first so place() is the first read of wrapper.style.
      ctrl2.hide(false, true);
      dir = 'ltr';
      const prepPlace = ctrl2.prepareSync({ containerMetrics: new Map(), boundaryRects: new Map() })!;
      ctrl2.applyFenceStyles(prepPlace);
      expect(ctrl2.measureFenceClip(prepPlace)).to.equal(true);
      let trippedPlaceStyle = false;
      Object.defineProperty(h2.wrapper, 'style', {
        configurable: true,
        get() {
          const style = origWrapperStyle.get!.call(this);
          if (!trippedPlaceStyle) {
            trippedPlaceStyle = true;
            ctrl2.invalidate();
          }
          return style;
        },
      });
      try {
        ctrl2.commitSync(prepPlace);
      } finally {
        Object.defineProperty(h2.wrapper, 'style', origWrapperStyle);
      }
      expect(trippedPlaceStyle).to.equal(true);

      // commitSync line 834: invalidate right after sync() before deferred onPlaced runs.
      ctrl2.sync();
      ctrl2.invalidate();
      await new Promise<void>((resolve) => { requestAnimationFrame(() => { requestAnimationFrame(() => { resolve(); }); }); });

      // commitSync line 803: clear slot content after sync() before deferred publish() runs.
      ctrl2.sync();
      h2.setContent(null);
      await new Promise<void>((resolve) => { requestAnimationFrame(() => { requestAnimationFrame(() => { resolve(); }); }); });
      h2.setContent(h2.slot);

      // commitSync line 806 and #syncOverlay line 584: invalidate via one-shot document.activeElement getter.
      const origActive = Object.getOwnPropertyDescriptor(Document.prototype, 'activeElement')!;
      for (const targetRead of [1, 2]) {
        ctrl2.hide(false, true);
        let reads = 0;
        Object.defineProperty(document, 'activeElement', {
          configurable: true,
          get() {
            reads += 1;
            const val = origActive.get!.call(this);
            if (reads === targetRead) ctrl2.invalidate();
            return val;
          },
        });
        try {
          ctrl2.sync();
          await waitUntil(() => reads >= targetRead);
        } finally {
          Reflect.deleteProperty(document, 'activeElement');
        }
      }

      // #syncOverlay when host.closable() flips false during #activate (hits overlay.deactivate on line 588).
      ctrl2.hide(false, true);
      let closableReads = 0;
      const origClosable = h2.host.closable;
      (h2.host as { closable: () => boolean }).closable = () => {
        closableReads += 1;
        return closableReads <= 1;
      };
      ctrl2.sync();
      await waitUntil(() => closableReads > 1);
      (h2.host as { closable: () => boolean }).closable = origClosable;
      expect(closableReads).to.be.greaterThan(1);
    } finally {
      ctrl2.dispose();
      h2.cleanup();
    }

    // 3) Child anchor with data-arrow in a detached document (defaultView === null) hits line 678 fallback.
    const docless = document.implementation.createHTMLDocument('detached-arrow');
    const hArrow = createAnchorHarness(docless, { child: true, closable: false });
    hArrow.wrapper.setAttribute('data-arrow', '');
    const arrow = docless.createElement('div');
    arrow.setAttribute('part', 'arrow');
    hArrow.wrapper.append(arrow);
    const ctrlArrow = new MapAnchorController(hArrow.host);
    try {
      const prep = ctrlArrow.prepareSync({ containerMetrics: new Map(), boundaryRects: new Map() });
      expect(prep === null || prep.arrow === arrow).to.equal(true);
    } finally {
      ctrlArrow.dispose();
      hArrow.cleanup();
    }
  });
});
