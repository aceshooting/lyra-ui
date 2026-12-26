import { fixture, expect, html } from '@open-wc/testing';
import { platform as floatingPlatform } from '@floating-ui/dom';
import { place, type VirtualAnchor } from './positioner.js';
import { virtualAnchorFromRect } from './positioner-geometry.js';

/** Polls `read()` until it satisfies `until`, or throws once `timeoutMs` elapses. */
async function waitFor<T>(read: () => T, until: (v: T) => boolean, timeoutMs = 2000): Promise<T> {
  const start = performance.now();
  for (;;) {
    const value = read();
    if (until(value)) return value;
    if (performance.now() - start > timeoutMs) {
      throw new Error(`waitFor timed out after ${timeoutMs}ms`);
    }
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  }
}

describe('virtualAnchorFromRect', () => {
  it('builds a VirtualAnchor whose getBoundingClientRect() reflects the given rect', () => {
    const anchor = virtualAnchorFromRect({ x: 10, y: 20, width: 30, height: 40 });
    const rect = anchor.getBoundingClientRect();
    expect(rect.x).to.equal(10);
    expect(rect.y).to.equal(20);
    expect(rect.width).to.equal(30);
    expect(rect.height).to.equal(40);
    expect(rect.left).to.equal(10);
    expect(rect.top).to.equal(20);
    expect(rect.right).to.equal(40);
    expect(rect.bottom).to.equal(60);
  });

  it('defaults width/height to 0, producing a zero-size point anchor', () => {
    const anchor = virtualAnchorFromRect({ x: 5, y: 6 });
    const rect = anchor.getBoundingClientRect();
    expect(rect.width).to.equal(0);
    expect(rect.height).to.equal(0);
    expect(rect.left).to.equal(5);
    expect(rect.top).to.equal(6);
  });

  it('forwards an optional contextElement onto the built VirtualAnchor', () => {
    const el = document.createElement('div');
    const anchor = virtualAnchorFromRect({ x: 0, y: 0, contextElement: el });
    expect(Object.hasOwn(anchor, 'contextElement')).to.equal(true);
    expect(anchor.contextElement === el).to.equal(true);
  });

  it('omits contextElement when missing or explicitly undefined', () => {
    for (const rect of [{ x: 0, y: 0 }, { x: 0, y: 0, contextElement: undefined }]) {
      expect('contextElement' in virtualAnchorFromRect(rect)).to.equal(false);
    }
  });

  it('rejects non-finite coordinates and negative or non-finite dimensions', () => {
    for (const rect of [
      { x: Number.NaN, y: 0 },
      { x: 0, y: Number.POSITIVE_INFINITY },
      { x: 0, y: 0, width: -1 },
      { x: 0, y: 0, width: Number.NaN },
      { x: 0, y: 0, height: -1 },
      { x: 0, y: 0, height: Number.NEGATIVE_INFINITY },
    ]) {
      expect(() => virtualAnchorFromRect(rect)).to.throw(RangeError);
    }
  });
});

describe('numeric input validation', () => {
  it('rejects every non-finite numeric option before mutating or observing the popup', () => {
    const anchor = document.createElement('button');
    const popup = document.createElement('div');
    popup.style.position = 'sticky';
    popup.style.margin = '3px';
    let placed = 0;

    for (const name of [
      'offset',
      'skidding',
      'flipPadding',
      'shiftPadding',
      'padding',
      'autoSizePadding',
      'arrowPadding',
    ] as const) {
      let cleanup: (() => void) | undefined;
      let error: unknown;
      try {
        cleanup = place(anchor, popup, {
          [name]: Number.NaN,
          onPlaced: () => placed++,
        });
      } catch (caught) {
        error = caught;
      } finally {
        cleanup?.();
      }
      expect(error instanceof RangeError, `${name} must reject synchronously`).to.equal(true);
      expect(popup.style.position, `${name} must not partially restyle position`).to.equal('sticky');
      expect(popup.style.margin, `${name} must not partially restyle margin`).to.equal('3px');
    }
    expect(placed).to.equal(0);
  });

  it('allows signed finite offsets but rejects negative padding before setup', () => {
    const anchor = document.createElement('button');
    const popup = document.createElement('div');
    const signedCleanup = place(anchor, popup, { offset: -4, skidding: -2 });
    signedCleanup();

    for (const name of [
      'flipPadding',
      'shiftPadding',
      'padding',
      'autoSizePadding',
      'arrowPadding',
    ] as const) {
      let cleanup: (() => void) | undefined;
      let error: unknown;
      try {
        cleanup = place(anchor, popup, { [name]: -1 });
      } catch (caught) {
        error = caught;
      } finally {
        cleanup?.();
      }
      expect(error instanceof RangeError, `${name} must reject negative values`).to.equal(true);
    }
  });

  it('rejects invalid custom virtual-anchor geometry before popup writes or callbacks', () => {
    const popup = document.createElement('div');
    popup.style.position = 'sticky';
    popup.style.margin = '5px';
    let placed = 0;
    const anchor: VirtualAnchor = {
      getBoundingClientRect: () => ({
        x: Number.NaN,
        y: 0,
        width: 0,
        height: 0,
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        toJSON: () => ({}),
      }) as DOMRect,
    };

    expect(() => place(anchor, popup, { onPlaced: () => placed++ })).to.throw(RangeError);
    expect(popup.style.position).to.equal('sticky');
    expect(popup.style.margin).to.equal('5px');
    expect(placed).to.equal(0);
  });

  it('fails closed when platform geometry makes derived available space non-finite', async () => {
    const popup = await fixture<HTMLElement>(html`<div style="width: 20px; height: 20px;"></div>`);
    const mutablePlatform = floatingPlatform as unknown as {
      getClippingRect: (...args: unknown[]) => Promise<{
        x: number;
        y: number;
        width: number;
        height: number;
      }>;
    };
    const originalGetClippingRect = mutablePlatform.getClippingRect;
    mutablePlatform.getClippingRect = async () => ({
      x: 0,
      y: 0,
      width: Number.NaN,
      height: 100,
    });
    let placed = 0;
    let stop: (() => void) | undefined;

    try {
      stop = place(virtualAnchorFromRect({ x: 10, y: 10 }), popup, {
        flip: false,
        shift: false,
        onPlaced: () => placed++,
      });
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    } finally {
      stop?.();
      mutablePlatform.getClippingRect = originalGetClippingRect;
    }

    expect(placed).to.equal(0);
    expect(popup.style.left).to.equal('');
    expect(popup.style.top).to.equal('');
    expect(popup.style.getPropertyValue('--lr-positioner-available-inline-size')).to.equal('');
    expect(popup.style.getPropertyValue('--lr-positioner-available-block-size')).to.equal('');
  });
});

describe('shared overflow boundary', () => {
  async function boundaryFixture(): Promise<{
    box: HTMLElement;
    anchor: HTMLElement;
    popup: HTMLElement;
  }> {
    const box = await fixture<HTMLElement>(html`
      <div
        style="position: fixed; inset-block-start: 100px; inset-inline-start: 100px;
          inline-size: 240px; block-size: 140px; overflow: hidden;"
      >
        <button
          id="boundary-anchor"
          style="position: absolute; inset-block-end: 8px; inset-inline-start: 60px;
            inline-size: 80px; block-size: 24px;"
        >
          Anchor
        </button>
        <div id="boundary-popup" style="inline-size: 100px; block-size: 70px;">Popup</div>
      </div>
    `);
    return {
      box,
      anchor: box.querySelector('#boundary-anchor') as HTMLElement,
      popup: box.querySelector('#boundary-popup') as HTMLElement,
    };
  }

  it('uses an empty shared boundary as viewport-only clipping', async () => {
    const { anchor, popup } = await boundaryFixture();
    const stop = place(anchor, popup, { placement: 'bottom', boundary: [] });
    await waitFor(
      () => popup.style.top,
      (top) => top !== '',
    );
    expect(popup.getBoundingClientRect().top).to.be.at.least(anchor.getBoundingClientRect().bottom);
    stop();
  });

  it('uses an element shared boundary for flip, shift, and available-size measurement', async () => {
    const { box, anchor, popup } = await boundaryFixture();
    const stop = place(anchor, popup, { placement: 'bottom', boundary: box });
    await waitFor(
      () => popup.style.top,
      (top) => top !== '',
    );
    expect(popup.getBoundingClientRect().bottom).to.be.at.most(anchor.getBoundingClientRect().top + 1);
    expect(parseFloat(popup.style.getPropertyValue('--lr-positioner-available-inline-size'))).to.be.at.most(
      box.getBoundingClientRect().width,
    );
    stop();
  });

  it('lets a per-middleware boundary override the shared boundary', async () => {
    const { box, anchor, popup } = await boundaryFixture();
    const stop = place(anchor, popup, {
      placement: 'bottom',
      boundary: box,
      flipBoundary: [],
      shift: false,
    });
    await waitFor(
      () => popup.style.top,
      (top) => top !== '',
    );
    expect(popup.getBoundingClientRect().top).to.be.at.least(anchor.getBoundingClientRect().bottom);
    stop();
  });
});

describe('fixed-position containing blocks', () => {
  // Mirrors the filed repro: an absolutely positioned panel near the top-end of the page,
  // filtered, containing an anchor/popup pair like an `lr-select hoist`'s trigger and listbox.
  // In WebKit, `backdrop-filter` (and `filter`) establish a containing block for a
  // `position: fixed` descendant -- a fact Floating UI's own containing-block detection misses
  // there (it explicitly excludes both properties under `!isWebKit()`). Chromium and Firefox
  // already detect the same ancestor correctly, so this fixture is expected to pass on those two
  // engines even before `positioner.ts`'s fix, and only fail on WebKit.
  async function filteredAncestorFixture(
    filterProperty: 'backdrop-filter' | 'filter',
  ): Promise<{ anchor: HTMLElement; popup: HTMLElement }> {
    const panel = await fixture<HTMLElement>(html`
      <div
        style="position: absolute; inset-block-start: 24px; inset-inline-end: 40px;
          inline-size: 260px; block-size: 200px; ${filterProperty}: blur(8px);"
      >
        <button
          id="fixed-cb-anchor"
          style="position: absolute; inset-block-start: 40px; inset-inline-start: 20px;
            inline-size: 120px; block-size: 32px;"
        >
          Trigger
        </button>
        <div id="fixed-cb-popup" style="inline-size: 160px; block-size: 80px;">Listbox</div>
      </div>
    `);
    return {
      anchor: panel.querySelector('#fixed-cb-anchor') as HTMLElement,
      popup: panel.querySelector('#fixed-cb-popup') as HTMLElement,
    };
  }

  it('positions a fixed-strategy popup directly under its anchor under a backdrop-filter ancestor', async () => {
    const { anchor, popup } = await filteredAncestorFixture('backdrop-filter');
    const stop = place(anchor, popup, { placement: 'bottom-start', strategy: 'fixed' });
    await waitFor(
      () => popup.style.left,
      (left) => left !== '',
    );

    const anchorRect = anchor.getBoundingClientRect();
    const popupRect = popup.getBoundingClientRect();

    expect(
      popupRect.left,
      'a backdrop-filter ancestor must not shift the popup away from its anchor',
    ).to.be.closeTo(anchorRect.left, 1.5);
    expect(popupRect.left, 'the popup must stay inside the viewport').to.be.at.least(-1);
    expect(popupRect.right, 'the popup must stay inside the viewport').to.be.at.most(
      window.innerWidth + 1,
    );

    stop();
  });

  async function trapFixture(
    trapStyle: string,
  ): Promise<{ trap: HTMLElement; anchor: HTMLElement; popup: HTMLElement }> {
    const trap = await fixture<HTMLElement>(html`
      <div
        style="position: relative; margin-block-start: 40px; margin-inline-start: 60px;
          inline-size: 260px; block-size: 200px; ${trapStyle}"
      >
        <button
          id="trap-anchor"
          style="position: absolute; inset-block-start: 40px; inset-inline-start: 20px;
            inline-size: 120px; block-size: 32px;"
        >
          Trigger
        </button>
        <div id="trap-popup" style="inline-size: 160px; block-size: 80px;">Listbox</div>
      </div>
    `);
    return {
      trap,
      anchor: trap.querySelector('#trap-anchor') as HTMLElement,
      popup: trap.querySelector('#trap-popup') as HTMLElement,
    };
  }

  async function expectUnderAnchor(anchor: HTMLElement, popup: HTMLElement, label: string) {
    const stop = place(anchor, popup, { placement: 'bottom-start', strategy: 'fixed', offset: 4 });
    try {
      await waitFor(
        () => popup.style.left,
        (left) => left !== '',
      );
      await waitFor(
        () => Math.abs(popup.getBoundingClientRect().left - anchor.getBoundingClientRect().left),
        (delta) => delta < 1.5,
      ).catch(() => undefined);
      const anchorRect = anchor.getBoundingClientRect();
      const popupRect = popup.getBoundingClientRect();
      expect(popupRect.left, `${label}: inline start`).to.be.closeTo(anchorRect.left, 1.5);
      expect(popupRect.top, `${label}: below the anchor`).to.be.closeTo(anchorRect.bottom + 4, 1.5);
    } finally {
      stop();
    }
  }

  it('positions a caller-promoted top-layer popup against the viewport, not its transformed ancestor', async () => {
    const { anchor, popup } = await trapFixture('transform: translateY(40px)');
    popup.setAttribute('popover', 'manual');
    popup.style.setProperty('inset', 'auto');
    popup.showPopover();
    try {
      await expectUnderAnchor(anchor, popup, 'caller-promoted popover');
    } finally {
      popup.hidePopover();
    }
  });

  for (const [label, style] of [
    ['content-visibility: auto', 'content-visibility: auto; contain-intrinsic-size: 260px 200px'],
    ['transform-style: preserve-3d', 'transform-style: preserve-3d'],
    ['offset-path', "offset-path: path('M200,150 L210,160'); offset-rotate: 0deg"],
    ['will-change: contain', 'will-change: contain'],
    ['will-change: offset-path', 'will-change: offset-path'],
  ] as const) {
    it(`positions a fixed-strategy popup under its anchor under a ${label} ancestor`, async () => {
      const { anchor, popup } = await trapFixture(style);
      await expectUnderAnchor(anchor, popup, label);
    });
  }

  it('keeps positioning a polyfill-shaped open popover against its containing block', async () => {
    const { anchor, popup } = await trapFixture('transform: translateY(40px)');
    const originalSupports = CSS.supports;
    const originalMatches = Element.prototype.matches;
    CSS.supports = function (this: typeof CSS, ...args: unknown[]) {
      if (args.length === 1 && args[0] === 'selector(:popover-open)') return false;
      return (originalSupports as (...a: unknown[]) => boolean).apply(this, args);
    } as typeof CSS.supports;
    Element.prototype.matches = function (this: Element, selector: string) {
      if (selector === ':popover-open' && this === popup) return true;
      return originalMatches.call(this, selector);
    } as typeof Element.prototype.matches;
    try {
      await expectUnderAnchor(anchor, popup, 'polyfill-shaped popover');
    } finally {
      CSS.supports = originalSupports;
      Element.prototype.matches = originalMatches;
    }
  });

  it('positions a fixed-strategy popup directly under its anchor under a filter ancestor', async () => {
    const { anchor, popup } = await filteredAncestorFixture('filter');
    const stop = place(anchor, popup, { placement: 'bottom-start', strategy: 'fixed' });
    await waitFor(
      () => popup.style.left,
      (left) => left !== '',
    );

    const anchorRect = anchor.getBoundingClientRect();
    const popupRect = popup.getBoundingClientRect();

    expect(
      popupRect.left,
      'a filter ancestor must not shift the popup away from its anchor',
    ).to.be.closeTo(anchorRect.left, 1.5);

    stop();
  });
});

describe('containing blocks across shadow boundaries', () => {
  for (const [ancestorStyle, scaleX, scaleY] of [
    ['', 1, 1], ['transform: scale(1.25)', 1.25, 1.25],
    ['transform: scale(0.75, 1.25)', 0.75, 1.25], ['zoom: 1.2', 1.2, 1.2],
  ] as const) {
    for (const placement of ['bottom-start', 'top-end', 'right-end'] as const) {
      it(`preserves ${placement} geometry and offset under a filtered inline with ${ancestorStyle || 'no ancestor scale'}`, async () => {
        const container = await fixture<HTMLElement>(html`
          <div style="position: fixed; left: 20px; top: 20px; padding: 40px; width: 240px; height: 120px;
            transform-origin: 0 0; ${ancestorStyle}">
            <span style="filter: blur(0px)">
              <button id="scaled-inline-anchor" style="width: 80px; height: 24px">Anchor</button>
              <div id="scaled-inline-popup" style="width: 60px; height: 30px"></div>
            </span>
            <div id="scaled-inline-bridge"></div>
          </div>
        `);
        const anchor = container.querySelector<HTMLElement>('#scaled-inline-anchor')!;
        const popup = container.querySelector<HTMLElement>('#scaled-inline-popup')!;
        const bridge = container.querySelector<HTMLElement>('#scaled-inline-bridge')!;
        const childCount = popup.parentNode!.childNodes.length;
        let placed = false;
        const stop = place(anchor, popup, {
          strategy: 'fixed', placement, offset: 7, flip: false, shift: false, hoverBridge: bridge,
          onPlaced: () => placed = true,
        });
        try {
          await waitFor(() => placed, Boolean);
          expect(container.getBoundingClientRect().width / container.offsetWidth).to.be.closeTo(scaleX, 0.01);
          expect(container.getBoundingClientRect().height / container.offsetHeight).to.be.closeTo(scaleY, 0.01);
          const anchorRect = anchor.getBoundingClientRect();
          const popupRect = popup.getBoundingClientRect();
          if (placement === 'bottom-start') {
            expect(popupRect.left).to.be.closeTo(anchorRect.left, 1);
            expect(popupRect.top).to.be.closeTo(anchorRect.bottom + 7 * scaleY, 1);
          } else if (placement === 'top-end') {
            expect(popupRect.right).to.be.closeTo(anchorRect.right, 1);
            expect(popupRect.bottom).to.be.closeTo(anchorRect.top - 7 * scaleY, 1);
          } else {
            expect(popupRect.left).to.be.closeTo(anchorRect.right + 7 * scaleX, 1);
            expect(popupRect.bottom).to.be.closeTo(anchorRect.bottom, 1);
          }
          const expectedQuad: readonly [
            readonly [number, number], readonly [number, number],
            readonly [number, number], readonly [number, number],
          ] = placement === 'bottom-start' ? [
            [anchorRect.left, anchorRect.bottom], [anchorRect.right, anchorRect.bottom],
            [popupRect.right, popupRect.top], [popupRect.left, popupRect.top],
          ] : placement === 'top-end' ? [
            [popupRect.left, popupRect.bottom], [popupRect.right, popupRect.bottom],
            [anchorRect.right, anchorRect.top], [anchorRect.left, anchorRect.top],
          ] : [
            [anchorRect.right, anchorRect.top], [popupRect.left, popupRect.top],
            [popupRect.left, popupRect.bottom], [anchorRect.right, anchorRect.bottom],
          ];
          const corners = ['top-left', 'top-right', 'bottom-right', 'bottom-left'] as const;
          const axes = ['x', 'y'] as const;
          for (const index of [0, 1, 2, 3] as const) {
            const corner = corners[index];
            for (const axisIndex of [0, 1] as const) {
              const axis = axes[axisIndex];
              const coordinate = Number.parseFloat(bridge.style.getPropertyValue(
                `--lr-positioner-hover-bridge-${corner}-${axis}`,
              ));
              expect(coordinate, `${corner} ${axis}`).to.be.closeTo(expectedQuad[index][axisIndex], 1);
            }
          }
          expect(popup.parentNode!.childNodes.length).to.equal(childCount);
        } finally {
          stop();
        }
      });
    }
  }

  it('removes the inline scale probe without changing scroll extent near the viewport edge', async () => {
    const container = await fixture<HTMLElement>(html`
      <div style="position: fixed; right: 8px; bottom: 8px; width: 80px; height: 40px;">
        <span style="filter: blur(0px)">
          <button id="edge-anchor" style="width: 80px; height: 24px">Anchor</button>
          <div id="edge-popup" style="position: fixed; left: 0; top: 0; width: 40px; height: 20px;"></div>
        </span>
      </div>
    `);
    const anchor = container.querySelector<HTMLElement>('#edge-anchor')!;
    const popup = container.querySelector<HTMLElement>('#edge-popup')!;
    const scrollingElement = document.scrollingElement!;
    const scrollState = () => [
      scrollingElement.scrollWidth, scrollingElement.scrollHeight,
      scrollingElement.scrollLeft, scrollingElement.scrollTop,
      container.scrollWidth, container.scrollHeight, container.scrollLeft, container.scrollTop,
    ];
    const beforeScroll = scrollState();
    const childCount = popup.parentNode!.childNodes.length;
    let placed = false;
    const stop = place(anchor, popup, {
      strategy: 'fixed', placement: 'top-end', offset: 4, flip: false, shift: false,
      onPlaced: () => placed = true,
    });
    try {
      await waitFor(() => placed, Boolean);
      expect(popup.getBoundingClientRect().right).to.be.closeTo(anchor.getBoundingClientRect().right, 1);
      expect(popup.getBoundingClientRect().bottom).to.be.closeTo(anchor.getBoundingClientRect().top - 4, 1);
      expect(scrollState()).to.deep.equal(beforeScroll);
      expect(popup.parentNode!.childNodes.length).to.equal(childCount);
    } finally {
      stop();
    }
  });

  for (const authoredTransform of ['transform: translate(11px, 7px)', 'translate: 11px 7px']) {
    it(`preserves authored ${authoredTransform} under a filtered inline fixed containing block`, async () => {
      const container = await fixture<HTMLElement>(html`
        <div style="margin: 70px; padding: 40px;">
          <span style="filter: blur(0px);">
            <button id="anchor">Anchor</button>
            <div id="popup" style="width: 100px; height: 40px;"></div>
          </span>
        </div>
      `);
      const anchor = container.querySelector<HTMLElement>('#anchor')!;
      const popup = container.querySelector<HTMLElement>('#popup')!;
      popup.style.cssText += authoredTransform;
      const childCount = popup.parentNode!.childNodes.length;
      let placed = false;
      const stop = place(anchor, popup, {
        strategy: 'fixed', flip: false, shift: false, onPlaced: () => placed = true,
      });
      try {
        await waitFor(() => placed, Boolean);
        expect(popup.getBoundingClientRect().left).to.be.closeTo(anchor.getBoundingClientRect().left + 11, 1);
        expect(popup.getBoundingClientRect().top).to.be.closeTo(anchor.getBoundingClientRect().bottom + 11, 1);
        expect(popup.parentNode!.childNodes.length).to.equal(childCount);
      } finally {
        stop();
      }
    });
  }

  for (const inlineStyle of [
    'transform: translateX(30px)', 'will-change: transform', 'contain: layout', 'contain: paint',
    'content-visibility: auto', 'filter: blur(0px)', 'backdrop-filter: blur(0px)',
    'will-change: filter', 'will-change: backdrop-filter', 'position: relative; transform: translateX(30px)',
    'display: contents; transform: translateX(30px)',
    'display: inline list-item; contain: layout', 'display: ruby; contain: layout',
  ]) {
    for (const strategy of ['absolute', 'fixed'] as const) {
      for (const shadow of [false, true]) {
        it(`resolves ${strategy} positioning through ${shadow ? 'a shadow' : 'a light-DOM'} inline ancestor with ${inlineStyle} while scrolling`, async function () {
          const display = inlineStyle.match(/^display: ([^;]+)/)?.[1];
          if (display && !CSS.supports('display', display)) this.skip();
          const container = await fixture<HTMLElement>(html`
            <div style="position: relative; margin: 70px; padding: 40px; height: 200px; overflow: auto;">
              <span slot="inline" style=${shadow ? '' : inlineStyle}>
                <button id="anchor">Anchor</button>
                <div id="popup" style="position: absolute; width: 100px; height: 40px;"></div>
              </span>
              <div style="height: 500px;"></div>
            </div>
          `);
          let slotChanges = 0;
          if (shadow) {
            const root = container.attachShadow({ mode: 'open' });
            root.innerHTML = '<span><slot name="inline"></slot></span><slot></slot>';
            root.querySelector('span')!.style.cssText = inlineStyle;
            await Promise.resolve();
            root.querySelector('slot')!.addEventListener('slotchange', () => slotChanges++);
          }
          const anchor = container.querySelector<HTMLElement>('#anchor')!;
          const popup = container.querySelector<HTMLElement>('#popup')!;
          let updates = 0;
          const stop = place(anchor, popup, {
            strategy, flip: false, shift: false, onPlaced: () => updates++,
          });
          try {
            await waitFor(() => updates, (count) => count > 0);
            const assertAligned = () => {
              expect(popup.getBoundingClientRect().left).to.be.closeTo(anchor.getBoundingClientRect().left, 1);
              expect(popup.getBoundingClientRect().top).to.be.closeTo(anchor.getBoundingClientRect().bottom + 4, 1);
            };
            assertAligned();
            expect(slotChanges, 'positioning must not change slot assignment').to.equal(0);
            const before = updates;
            container.scrollTop = 20;
            await waitFor(() => updates, (count) => count > before);
            assertAligned();
          } finally {
            stop();
          }
        });
      }
    }
  }

  // An inline box as tall as its font makes `offsetHeight` round to another size than its client
  // rect. That difference is not a scale, whatever fonts the machine resolves.
  for (const inlineStyle of ['position: relative', 'filter: blur(0px)']) {
    for (const ancestorScale of [1, 1.5]) {
      it(`ignores a fractional font box in a ${inlineStyle} inline under scale(${ancestorScale})`, async () => {
        for (const padding of ['0.25px', '0.45px', '0.65px']) {
          const container = await fixture<HTMLElement>(html`
            <div style="position: relative; margin: 70px; padding: 40px; width: 300px; transform: scale(${ancestorScale}); transform-origin: 0 0;">
              <i><span style="font: 4px serif; padding-block-start: ${padding}; ${inlineStyle}">
                <button id="anchor" style="font: 16px serif; height: 40px;">Anchor</button>
                <div id="popup" style="position: absolute; width: 100px; height: 40px;"></div>
              </span></i>
            </div>
          `);
          const anchor = container.querySelector<HTMLElement>('#anchor')!;
          const popup = container.querySelector<HTMLElement>('#popup')!;
          let placed = false;
          const stop = place(anchor, popup, { strategy: 'absolute', flip: false, shift: false, onPlaced: () => placed = true });
          try {
            await waitFor(() => placed, Boolean);
            const target = anchor.getBoundingClientRect();
            const rect = popup.getBoundingClientRect();
            expect(rect.left, `left with ${padding}`).to.be.closeTo(target.left, 0.5);
            expect(rect.top, `top with ${padding}`).to.be.closeTo(target.bottom + 4 * ancestorScale, 0.5);
          } finally {
            stop();
          }
        }
      });
    }
  }

  for (const tablePosition of ['static', 'relative']) {
    it(`preserves a ${tablePosition} table inside a positioned scrolling ancestor`, async () => {
      const container = await fixture<HTMLElement>(html`
        <div style="position: relative; margin: 60px; padding: 30px; height: 200px; overflow: auto;">
          <table style="position: ${tablePosition}; margin: 20px; border-spacing: 10px;">
            <tbody><tr><td>
              <button id="anchor">Anchor</button>
              <div id="popup" style="width: 100px; height: 40px;"></div>
            </td></tr></tbody>
          </table>
          <div style="height: 500px;"></div>
        </div>
      `);
      const anchor = container.querySelector<HTMLElement>('#anchor')!;
      const popup = container.querySelector<HTMLElement>('#popup')!;
      let updates = 0;
      const stop = place(anchor, popup, {
        strategy: 'absolute', flip: false, shift: false, onPlaced: () => updates++,
      });
      try {
        await waitFor(() => updates, (count) => count > 0);
        const before = updates;
        container.scrollTop = 20;
        await waitFor(() => updates, (count) => count > before);
        expect(popup.getBoundingClientRect().left).to.be.closeTo(anchor.getBoundingClientRect().left, 1);
        expect(popup.getBoundingClientRect().top).to.be.closeTo(anchor.getBoundingClientRect().bottom + 4, 1);
      } finally {
        stop();
      }
    });
  }

  for (const rowStyle of [
    'contain: layout', 'contain: paint', 'will-change: contain', 'content-visibility: auto',
    'transform: translateX(20px)',
  ]) {
    for (const tableBox of ['row', 'cell']) {
      for (const strategy of ['absolute', 'fixed'] as const) {
        it(`resolves ${strategy} positioning under a table ${tableBox} with ${rowStyle}`, async () => {
          const container = await fixture<HTMLElement>(html`
            <div style="position: relative; margin: 60px; padding: 30px;">
              <table style="margin: 20px; border-spacing: 10px;">
                <tbody><tr style=${tableBox === 'row' ? rowStyle : ''}><td style=${tableBox === 'cell' ? rowStyle : ''}>
                  <button id="anchor">Anchor</button>
                  <div id="popup" style="width: 100px; height: 40px;"></div>
                </td></tr></tbody>
              </table>
            </div>
          `);
          const anchor = container.querySelector<HTMLElement>('#anchor')!;
          const popup = container.querySelector<HTMLElement>('#popup')!;
          let placed = false;
          const stop = place(anchor, popup, {
            strategy, flip: false, shift: false, onPlaced: () => placed = true,
          });
          try {
            await waitFor(() => placed, Boolean);
            expect(popup.getBoundingClientRect().left).to.be.closeTo(anchor.getBoundingClientRect().left, 1);
            expect(popup.getBoundingClientRect().top).to.be.closeTo(anchor.getBoundingClientRect().bottom + 4, 1);
          } finally {
            stop();
          }
        });
      }
    }
  }

  for (const positionedSlot of [false, true]) {
    it(`uses a shadow panel through ${positionedSlot ? 'a positioned contents slot' : 'a slot'} and follows scrolling`, async () => {
      const host = await fixture<HTMLElement>(html`<div style="margin: 80px;">
        <div id="content" style="height: 600px; padding: 60px;">
          <button id="anchor" style="width: 90px; height: 30px;">Anchor</button>
          <div id="popup" style="position: absolute; width: 120px; height: 40px;"></div>
        </div>
      </div>`);
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = `<div id="panel" style="position: relative; height: 250px; overflow: auto; border: 5px solid; padding: 12px;"><slot style="${positionedSlot ? 'position: relative;' : ''}"></slot></div>`;
      const panel = root.querySelector<HTMLElement>('#panel')!;
      const anchor = host.querySelector<HTMLElement>('#anchor')!;
      const popup = host.querySelector<HTMLElement>('#popup')!;
      let updates = 0;
      const stop = place(anchor, popup, {
        strategy: 'absolute', placement: 'bottom-start', flip: false, shift: false,
        onPlaced: () => updates++,
      });
      try {
        await waitFor(() => updates, (count) => count > 0);
        const assertAligned = () => {
          const reference = anchor.getBoundingClientRect();
          const floating = popup.getBoundingClientRect();
          expect(floating.left).to.be.closeTo(reference.left, 1);
          expect(floating.top).to.be.closeTo(reference.bottom + 4, 1);
        };
        assertAligned();
        const before = updates;
        panel.scrollTop = 35;
        await waitFor(() => updates, (count) => count > before);
        assertAligned();
      } finally {
        stop();
      }
    });
  }

  it('keeps an absolute popup itself in the native top layer viewport-relative', async function () {
    const host = await fixture<HTMLElement>(html`
      <div style="position: relative; margin: 90px;">
        <button id="anchor">Anchor</button>
        <div id="popup" popover="manual" style="position: absolute; inset: auto; width: 90px; height: 40px; padding: 0; border: 0;"></div>
      </div>
    `);
    const anchor = host.querySelector<HTMLElement>('#anchor')!;
    const popup = host.querySelector<HTMLElement>('#popup')!;
    if (typeof popup.showPopover !== 'function') this.skip();
    popup.showPopover();
    let placed = false;
    const stop = place(anchor, popup, { strategy: 'absolute', onPlaced: () => placed = true });
    try {
      await waitFor(() => placed, Boolean);
      expect(popup.getBoundingClientRect().left).to.be.closeTo(anchor.getBoundingClientRect().left, 1);
      expect(popup.getBoundingClientRect().top).to.be.closeTo(anchor.getBoundingClientRect().bottom + 4, 1);
    } finally {
      stop();
      popup.hidePopover();
    }
  });
});
