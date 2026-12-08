import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import {
  MapAnchorChildren,
  MapAnchorController,
  type MapAnchorHost,
} from './map-anchor-controller.js';
import { MAP_ANCHOR_SEAM, type MapAnchorChild } from './map-anchor-seam.js';
import type { MapLibreMapCapability } from './map-loader.js';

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
    project(lngLat: readonly [number, number]): readonly [number, number] | undefined;
  };
  element.style.cssText = 'position:relative;width:400px;height:300px';
  Object.defineProperty(element, 'isUpdatePending', { configurable: true, get: () => false });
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
      await waitUntil(() => !h.wrapper.hidden);
      // Inject a throwing updateRestoreFocusTo on the private overlay handle to hit lines 230 & 450.
      const seam = controller as unknown as {
        overlay?: { updateRestoreFocusTo(target: HTMLElement | null): void; deactivate(opts?: unknown): void; suspend(): void; resume(): void; isTopmost(): boolean };
      };
      const realOverlay = seam.overlay;
      if (realOverlay) {
        const origUpdate = realOverlay.updateRestoreFocusTo.bind(realOverlay);
        realOverlay.updateRestoreFocusTo = () => { throw new Error('restoreFocusTo failed'); };
        try {
          outsideBtn.focus();
          controller.focus();
          controller.focusIn(new FocusEvent('focusin', { relatedTarget: outsideBtn }));
        } finally {
          realOverlay.updateRestoreFocusTo = origUpdate;
        }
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
});
