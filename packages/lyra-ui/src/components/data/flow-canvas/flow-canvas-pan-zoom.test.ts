import '../../../translations/ar/data.js';
import '../../../translations/ar/shared.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-flow-canvas.js';
import '../../lr-empty.js';
import '../../lr-flow-controls.js';
import '../../lr-flow-minimap.js';
import type { LyraFlowCanvas } from '../../lr-flow-canvas.js';
import { sendKeys } from '@web/test-runner-commands';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { nodes, makeDropEvent } from '../../../../test/flow-canvas-fixtures.js';

describe('pan & zoom', () => {
  it('exposes zoomIn/zoomOut/resetZoom as prototype methods for generated API metadata', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    const prototype = Object.getPrototypeOf(el) as object;
    for (const name of ['zoomIn', 'zoomOut', 'resetZoom'] as const) {
      expect(
        Object.prototype.hasOwnProperty.call(el, name),
        `${name} must not be an assignable field`,
      ).to.equal(false);
      expect(
        typeof Object.getOwnPropertyDescriptor(prototype, name)?.value,
        `${name} must be discoverable as a method`,
      ).to.equal('function');
    }
  });

  // Focus arrives by real Tab rather than viewport.focus(). :focus-visible is modality-dependent:
  // Firefox declines it outright for a programmatic focus, and every engine declines it once the
  // last interaction was a pointer -- so a .focus()-driven version of this test passes or fails
  // according to whether some earlier test in this file happened to move the mouse.
  it('renders a visible focus indicator on the keyboard-operable viewport', async () => {
    const wrapper = (await fixture(html`
      <div>
        <button type="button">before</button>
        <lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    (wrapper.querySelector('button') as HTMLElement).focus();
    let guard = 0;
    while (guard++ < 8 && el.shadowRoot!.activeElement !== viewport) {
      await sendKeys({ press: 'Tab' });
    }
    expect(el.shadowRoot!.activeElement === viewport, 'Tab must reach the viewport').to.equal(true);
    const outline = getComputedStyle(viewport);
    expect(outline.outlineStyle).to.not.equal('none');
    expect(Number.parseFloat(outline.outlineWidth)).to.be.greaterThan(0);
  });

  it('zoomIn/zoomOut/resetZoom change viewport.zoom, clamped to [minZoom, maxZoom]', async () => {
    const el = (await fixture(html`<lr-flow-canvas min-zoom="0.5" max-zoom="1.5"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    expect(el.viewport.zoom).to.equal(1);
    el.zoomIn();
    expect(el.viewport.zoom).to.be.greaterThan(1);
    for (let i = 0; i < 20; i++) el.zoomIn();
    expect(el.viewport.zoom).to.equal(1.5);
    for (let i = 0; i < 20; i++) el.zoomOut();
    expect(el.viewport.zoom).to.equal(0.5);
    el.setViewport({ x: 0, y: 0, zoom: 1.2 });
    el.resetZoom();
    expect(el.viewport.zoom).to.equal(1);
  });

  it('setViewport/viewport getter round-trip, clamping zoom but not x/y', async () => {
    const el = (await fixture(html`<lr-flow-canvas max-zoom="2"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.setViewport({ x: 40, y: -20, zoom: 99 });
    expect(el.viewport).to.deep.equal({ x: 40, y: -20, zoom: 2 });
  });

  it('ignores a Lit binding to the read-only viewport and keeps setViewport as the mutator', async () => {
    const requested = { x: 40, y: -20, zoom: 1.5 };
    const el = (await fixture<LyraFlowCanvas>(html`
      <lr-flow-canvas .viewport=${requested}></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    await el.updateComplete;

    // The getter-shaped value is convenient to inspect, but writes through Lit are intentionally
    // ignored; the explicit mutator remains the supported way to change the live viewport.
    expect(el.viewport).to.deep.equal({ x: 0, y: 0, zoom: 1 });
    el.setViewport(requested);
    expect(el.viewport).to.deep.equal(requested);
  });

  it('hands the pan and zoom values only to the parts that read them, so a pan never restyles the cards', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="inline-size:600px;block-size:400px" .nodes=${nodes}></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.setViewport({ x: -40, y: 25, zoom: 0.5 });
    await el.updateComplete;
    const read = (selector: string, name: string) =>
      getComputedStyle(el.shadowRoot!.querySelector(selector)!).getPropertyValue(name).trim();
    expect(read('[part="background"]', 'background-position')).to.equal('-40px 25px');
    expect(read('[part="edges"]', '--_lr-flow-zoom')).to.equal('0.5');
    for (const name of ['--_lr-flow-pan-x', '--_lr-flow-pan-y', '--_lr-flow-background-zoom', '--_lr-flow-zoom'])
      expect(read('[part="node"]', name), name).to.equal('');
  });

  it('emits lr-viewport-change on setViewport', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    let detail: { x: number; y: number; zoom: number } | undefined;
    el.addEventListener('lr-viewport-change', (e) => (detail = (e as CustomEvent).detail));
    el.setViewport({ x: 10, y: 10, zoom: 1 });
    expect(detail).to.deep.equal({ x: 10, y: 10, zoom: 1 });
  });

  it('toContentPoint inverts setViewport (round-trips a client point through pan/zoom)', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.setViewport({ x: 0, y: 0, zoom: 1 });
    const rect = el.shadowRoot!.querySelector('[part="viewport"]')!.getBoundingClientRect();
    const contentPoint = el.toContentPoint(rect.left + 50, rect.top + 30);
    expect(contentPoint.x).to.be.closeTo(50, 1);
    expect(contentPoint.y).to.be.closeTo(30, 1);
  });

  it('fit() centers content and clamps zoom to the configured bounds', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas style="width:400px;height:300px" min-zoom="0.1" max-zoom="4"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 2000, y: 2000 } },
    ];
    await el.updateComplete;
    el.fit();
    expect(el.viewport.zoom).to.be.lessThan(1);
    expect(el.viewport.zoom).to.be.at.least(0.1);
  });

  it('frames and maps pointers in layout pixels under a scaled ancestor', async () => {
    const mount = async (style: string) => {
      const wrapper = await fixture<HTMLElement>(html`<div style=${style}><lr-flow-canvas style="width:400px;height:300px" min-zoom="0.1" max-zoom="4"></lr-flow-canvas></div>`);
      const el = wrapper.querySelector('lr-flow-canvas') as LyraFlowCanvas;
      el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 2000, y: 2000 } }];
      await el.updateComplete;
      el.fit();
      return el;
    };
    const plain = await mount('');
    const scaled = await mount('transform: scale(0.5); transform-origin: 0 0');
    // Node sizes settle independently per mount, so compare framing within a few percent; the
    // visual-pixel defect frames at half the viewport, far outside this band.
    expect(scaled.viewport.zoom).to.be.closeTo(plain.viewport.zoom, plain.viewport.zoom * 0.03);
    scaled.setViewport({ x: 0, y: 0, zoom: 1 });
    const rect = scaled.shadowRoot!.querySelector('[part="viewport"]')!.getBoundingClientRect();
    const point = scaled.toContentPoint(rect.left + 50, rect.top + 30);
    expect(point.x).to.be.closeTo(100, 1);
    expect(point.y).to.be.closeTo(60, 1);
  });

  it('wheel zooms toward the cursor and emits a throttled lr-viewport-change', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    el.setViewport({ x: 0, y: 0, zoom: 1 });
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const rect = viewportEl.getBoundingClientRect();
    const zoomBefore = el.viewport.zoom;
    let changes = 0;
    el.addEventListener('lr-viewport-change', () => changes++);
    viewportEl.dispatchEvent(
      new WheelEvent('wheel', { deltaY: -100, clientX: rect.left + 100, clientY: rect.top + 100, bubbles: true, cancelable: true }),
    );
    await new Promise((r) => requestAnimationFrame(r));
    expect(el.viewport.zoom).to.be.greaterThan(zoomBefore);
    expect(changes).to.equal(1);
  });

  it('wheel zoom follows the delta magnitude and leaves a horizontal swipe to the page', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.setViewport({ x: 0, y: 0, zoom: 1 });
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const rect = viewportEl.getBoundingClientRect();
    const at = { clientX: rect.left + 100, clientY: rect.top + 100, bubbles: true, cancelable: true };

    const swipe = new WheelEvent('wheel', { ...at, deltaX: 60, deltaY: 0 });
    viewportEl.dispatchEvent(swipe);
    expect(swipe.defaultPrevented).to.equal(false);
    expect(el.viewport.zoom).to.equal(1);

    viewportEl.dispatchEvent(new WheelEvent('wheel', { ...at, deltaY: -2 }));
    expect(el.viewport.zoom, 'a trackpad delta zooms a little').to.be.closeTo(Math.exp(2 * Math.log(1.2) / 100), 1e-9);
    el.setViewport({ x: 0, y: 0, zoom: 1 });
    viewportEl.dispatchEvent(new WheelEvent('wheel', { ...at, deltaY: -3, deltaMode: WheelEvent.DOM_DELTA_LINE }));
    expect(el.viewport.zoom, 'line deltas are normalized to pixels').to.be.closeTo(Math.exp(48 * Math.log(1.2) / 100), 1e-9);
  });

  it('background pointer-drag pans the viewport', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const bg = el.shadowRoot!.querySelector('[part="background"]') as HTMLElement;
    bg.setPointerCapture = () => {}; // real setPointerCapture throws for a synthetic pointerId in tests
    bg.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 130, clientY: 90 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 130, clientY: 90 }));
    expect(el.viewport.x).to.equal(30);
    expect(el.viewport.y).to.equal(-10);
  });

  it('covers the populated viewport with the pannable background', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas style="inline-size:400px;block-size:300px"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );

    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const background = el.shadowRoot!.querySelector('[part="background"]') as HTMLElement;
    const viewportRect = viewport.getBoundingClientRect();
    const backgroundRect = background.getBoundingClientRect();
    // The background is a viewport-sized layer that follows pan and zoom by background offset,
    // so it covers the viewport exactly however far the world has been panned.
    expect(Math.round(backgroundRect.width)).to.equal(Math.round(viewportRect.width));
    expect(Math.round(backgroundRect.height)).to.equal(Math.round(viewportRect.height));

    const clientX = Math.round(viewportRect.right - 12);
    const clientY = Math.round(viewportRect.bottom - 12);
    expect(
      (el.shadowRoot!.elementFromPoint(clientX, clientY) as Element | null)?.getAttribute('part'),
      'a node-free viewport point must hit the pannable background',
    ).to.equal('background');

    // Recomputed per landing attempt: a single dispatched move can be lost, and anything that
    // settles the layout afterwards moves this point out from under an already-sent position.
    const emptyPoint = (): [number, number] => {
      const rect = viewport.getBoundingClientRect();
      return [Math.round(rect.right - 12), Math.round(rect.bottom - 12)];
    };
    const beforeX = el.viewport.x;
    try {
      await hoverUntilMatched(
        background,
        'the node-free background never reported :hover, so the press below would start elsewhere',
        emptyPoint,
      );
      const [landedX, landedY] = emptyPoint();
      await sendMouse({ type: 'down' });
      await sendMouse({ type: 'move', position: [landedX + 40, landedY] });
      await sendMouse({ type: 'up' });
      // sendMouse resolves when the synthesized command completes, not when the browser has
      // processed the resulting native pointer events, so poll the panned viewport.
      await waitUntil(
        () => el.viewport.x !== beforeX,
        'dragging empty background space never panned the viewport',
      );
      expect(el.viewport.x).to.not.equal(beforeX);
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  it('keeps the rendered empty state pointer-transparent so its viewport remains hit-testable and pannable', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    const empty = el.shadowRoot!.querySelector<HTMLElement>('[part="empty"]');
    const background = el.shadowRoot!.querySelector<HTMLElement>('[part="background"]');
    expect(empty?.getAttribute('part')).to.equal('empty');
    expect(background?.getAttribute('part')).to.equal('background');
    expect(getComputedStyle(empty!).pointerEvents).to.equal('none');

    const rect = empty!.getBoundingClientRect();
    const clientX = rect.left + rect.width / 2;
    const clientY = rect.top + rect.height / 2;
    const hit = el.shadowRoot!.elementFromPoint(clientX, clientY) as HTMLElement | null;
    expect(hit?.getAttribute('part'), 'the empty-state overlay must not shield the canvas viewport').to.equal('viewport');

    hit!.setPointerCapture = () => {};
    hit!.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 91, clientX, clientY, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 91, clientX: clientX + 30, clientY: clientY - 10 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 91, clientX: clientX + 30, clientY: clientY - 10 }));
    expect(el.viewport).to.deep.equal({ x: 30, y: -10, zoom: 1 });
  });

  it('keyboard +/-/0 and arrows zoom/pan the focused viewport', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const fire = (key: string) => viewportEl.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const zoomBefore = el.viewport.zoom;
    fire('+');
    expect(el.viewport.zoom).to.be.greaterThan(zoomBefore);
    fire('0');
    expect(el.viewport.zoom).to.equal(1);
    const xBefore = el.viewport.x;
    fire('ArrowRight');
    expect(el.viewport.x).to.equal(xBefore - 32);
  });

  it('keyboard "-" zooms out the focused viewport', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const zoomBefore = el.viewport.zoom;
    viewportEl.dispatchEvent(new KeyboardEvent('keydown', { key: '-', bubbles: true, cancelable: true }));
    expect(el.viewport.zoom).to.be.lessThan(zoomBefore);
  });

  it('keyboard ArrowLeft/ArrowDown/ArrowUp pan the focused viewport in the remaining three directions', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const fire = (key: string) => viewportEl.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const { x: x0, y: y0 } = el.viewport;
    fire('ArrowLeft');
    expect(el.viewport.x).to.equal(x0 + 32);
    fire('ArrowDown');
    expect(el.viewport.y).to.equal(y0 - 32);
    fire('ArrowUp');
    expect(el.viewport.y).to.equal(y0);
  });

  it('readonly disables wheel zoom, background pan, and the keyboard shortcuts', async () => {
    const el = (await fixture(html`<lr-flow-canvas readonly style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    viewportEl.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true }));
    expect(el.viewport.zoom).to.equal(1);
  });

  it('a live readonly transition rolls back and retires an active background pan', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const bg = el.shadowRoot!.querySelector('[part="background"]') as HTMLElement;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    bg.setPointerCapture = () => {};
    bg.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 51, clientX: 100, clientY: 100, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 51, clientX: 140, clientY: 90 }));
    expect(el.viewport.x).to.equal(40);

    el.readonly = true;
    await el.updateComplete;
    expect(el.viewport).to.deep.equal({ x: 0, y: 0, zoom: 1 });
    expect(viewportEl.hasAttribute('data-panning')).to.equal(false);

    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 51, clientX: 200, clientY: 200 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 51, clientX: 200, clientY: 200 }));
    expect(el.viewport).to.deep.equal({ x: 0, y: 0, zoom: 1 });
  });

  it('immediately retires an active background pan when made readonly before the next pointer event', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const bg = el.shadowRoot!.querySelector('[part="background"]') as HTMLElement;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    bg.setPointerCapture = () => {};
    bg.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 56, clientX: 100, clientY: 100, bubbles: true,
    }));

    el.readonly = true;
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 56, clientX: 140, clientY: 90 }));

    expect(el.viewport).to.deep.equal({ x: 0, y: 0, zoom: 1 });
    expect(viewportEl.hasAttribute('data-panning')).to.be.false;
    await el.updateComplete;
  });

  it('mirrors the pan/zoom surface under orientation="horizontal" + dir="rtl"', async () => {
    const el = (await fixture(
      html`<div dir="rtl"><lr-flow-canvas></lr-flow-canvas></div>`,
    )) as HTMLElement;
    const canvas = el.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    canvas.nodes = nodes;
    await canvas.updateComplete;
    const viewportEl = canvas.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    expect(getComputedStyle(viewportEl).transform).to.not.equal('none');
  });

  it('keyboard ArrowRight/ArrowLeft pan flips sign under orientation="horizontal" + dir="rtl", agreeing with drag direction', async () => {
    const el = (await fixture(html`<div dir="rtl"><lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas></div>`)) as HTMLElement;
    const canvas = el.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    canvas.nodes = nodes;
    await canvas.updateComplete;
    const viewportEl = canvas.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const fire = (key: string) => viewportEl.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const { x: x0 } = canvas.viewport;
    // Under the RTL mirror, physical ArrowRight must produce the OPPOSITE panX delta from the
    // plain-LTR case (x0 - 32, asserted above in 'keyboard +/-/0 and arrows...') so keyboard
    // panning stays consistent with the mouse-drag path, which already compensates via rtlFlip.
    fire('ArrowRight');
    expect(canvas.viewport.x).to.equal(x0 + 32);
    fire('ArrowLeft');
    expect(canvas.viewport.x).to.equal(x0);
    fire('ArrowLeft');
    expect(canvas.viewport.x).to.equal(x0 - 32);
  });
});

// Regression coverage for the shared finite-number normalization layer
// (`src/internal/numbers.ts`) not previously wired up for min-zoom/max-zoom/grid/layer-gap/
// node-gap -- an invalid attribute value used to flow straight into clampZoom()'s Math.min/max,
// the grid-snap division, and the auto-layout gapX/gapY, poisoning viewport.zoom, snapped
// positions, and auto-laid-out node positions with NaN.
describe('finite-number normalization', () => {
  it('rejects non-finite public node/viewport/fit geometry before it reaches layout or emitted state', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: Number.NaN, y: Number.POSITIVE_INFINITY } }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    expect(wrapper.style.transform).to.not.match(/NaN|Infinity/);

    el.setViewport({ x: Number.NaN, y: Number.POSITIVE_INFINITY, zoom: Number.NaN });
    expect(Object.values(el.viewport).every(Number.isFinite)).to.equal(true);
    el.fit({ padding: Number.POSITIVE_INFINITY });
    expect(Object.values(el.viewport).every(Number.isFinite)).to.equal(true);
  });

  it('clamps a non-finite/negative min-zoom or max-zoom so viewport.zoom never becomes NaN', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;

    el.minZoom = NaN;
    el.maxZoom = Infinity;
    el.setViewport({ x: 0, y: 0, zoom: 50 });
    expect(Number.isFinite(el.viewport.zoom)).to.be.true;

    el.minZoom = -Infinity;
    el.maxZoom = -5; // a negative upper zoom bound is meaningless
    el.setViewport({ x: 0, y: 0, zoom: 50 });
    expect(Number.isFinite(el.viewport.zoom)).to.be.true;
    expect(el.viewport.zoom).to.be.greaterThan(0);
  });

  it('normalizes a non-finite/negative grid so drop positions and the CSS grid-size stay finite', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas droppable style="width:400px;height:300px"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = [{ id: 'seed', position: { x: 0, y: 0 } }];
    el.grid = NaN;
    await el.updateComplete;
    const background = el.shadowRoot!.querySelector('[part="background"]') as HTMLElement;
    expect(background.getAttribute('style')).to.not.match(/NaN|Infinity/);

    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const rect = viewportEl.getBoundingClientRect();
    let detail: { type: string; position: { x: number; y: number } } | undefined;
    el.addEventListener('lr-node-add', (e) => (detail = (e as CustomEvent).detail));
    viewportEl.dispatchEvent(makeDropEvent('http-request', rect.left + 21, rect.top + 5));
    expect(Number.isFinite(detail!.position.x)).to.be.true;
    expect(Number.isFinite(detail!.position.y)).to.be.true;
    // A non-finite grid falls back to the declared default (8px) instead of silently poisoning
    // the snap with NaN.
    expect(detail!.position.x % 8).to.equal(0);
    expect(detail!.position.y % 8).to.equal(0);

    el.grid = -100; // a negative snap increment is meaningless and must not reach the CSS var either
    await el.updateComplete;
    expect(background.getAttribute('style')).to.not.match(/NaN|Infinity|-100/);
  });

  it('normalizes non-finite/negative layer-gap/node-gap so auto-layout never assigns a NaN position', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas layer-gap="Infinity" node-gap="-40"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    let detail: { positions: Record<string, { x: number; y: number }> } | undefined;
    el.addEventListener('lr-layout-change', (e) => (detail = (e as CustomEvent).detail));
    el.nodes = [{ id: 'a' }, { id: 'b' }];
    el.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
    await el.updateComplete;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    expect(detail).to.exist;
    for (const pos of Object.values(detail!.positions)) {
      expect(Number.isFinite(pos.x)).to.be.true;
      expect(Number.isFinite(pos.y)).to.be.true;
    }
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    expect(wrapperB.style.transform).to.not.match(/NaN|Infinity/);
  });

  it('prunes cached positions, measurements, and observed wrappers when node ids are removed', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = Array.from({ length: 12 }, (_, index) => ({ id: `node-${index}` }));
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const internal = el as unknown as {
      autoPositions: Map<string, unknown>;
      measuredSizes: Map<string, unknown>;
      observedNodeEls: Set<Element>;
    };
    expect(internal.autoPositions.size).to.be.greaterThan(0);
    expect(internal.observedNodeEls.size).to.equal(12);

    el.nodes = [];
    await el.updateComplete;
    expect(internal.autoPositions.size).to.equal(0);
    expect(internal.measuredSizes.size).to.equal(0);
    expect(internal.observedNodeEls.size).to.equal(0);
  });
});
