import { expect, fixture, html as fixtureHtml } from '@open-wc/testing';
import { LitElement, html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import {
  highlightHitAreasOverlap,
  RegionHitTargetsController,
  type RegionRect,
} from './region-hit-targets.js';

class RegionTargetsHost extends LitElement {
  rects: RegionRect[] = [];
  frameWidth = 400;
  frameHeight = 400;
  showFrame = true;
  readonly controller = new RegionHitTargetsController(this, () => this.rects);

  protected override render() {
    if (!this.showFrame) return html`<slot></slot>`;
    return html`<div
      data-frame
      ${ref(this.controller.bind)}
      style="inline-size: ${this.frameWidth}px; block-size: ${this.frameHeight}px; --lr-icon-button-size: 32px"
    ></div>`;
  }
}
if (!customElements.get('test-region-hit-targets-host')) {
  customElements.define('test-region-hit-targets-host', RegionTargetsHost);
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

const FAR_RECTS: RegionRect[] = [
  { x: 5, y: 5, width: 10, height: 10 },
  { x: 80, y: 80, width: 10, height: 10 },
];
const DENSE_RECTS: RegionRect[] = [
  { x: 10, y: 10, width: 5, height: 5 },
  { x: 11, y: 11, width: 5, height: 5 },
];

describe('highlightHitAreasOverlap', () => {
  it('detects overlapping minimum hit areas across distinct items and ignores same-item rects', () => {
    expect(highlightHitAreasOverlap([[FAR_RECTS[0]!], [FAR_RECTS[1]!]], { width: 400, height: 400 }, 32)).to.equal(false);
    expect(highlightHitAreasOverlap([[DENSE_RECTS[0]!], [DENSE_RECTS[1]!]], { width: 400, height: 400 }, 32)).to.equal(true);
    expect(highlightHitAreasOverlap([DENSE_RECTS], { width: 400, height: 400 }, 32)).to.equal(false);
  });
});

describe('RegionHitTargetsController', () => {
  it('resets overlapping to true when fewer than two rects remain or the frame unbinds', async () => {
    const host = await fixture<RegionTargetsHost>(fixtureHtml`<test-region-hit-targets-host></test-region-hit-targets-host>`);
    host.rects = FAR_RECTS;
    host.controller.sync();
    await nextFrame();
    await nextFrame();
    expect(host.controller.showActions(2)).to.equal(false);

    // Shrink below 2 rects, then supply dense rects: must start in action-list mode before RAF.
    host.rects = [FAR_RECTS[0]!];
    host.controller.sync();
    host.rects = DENSE_RECTS;
    expect(host.controller.showActions(2), 'resets overlapping when rects shrink below 2').to.equal(true);

    // Measure far rects again, then unbind the frame: must also reset overlapping to true.
    host.rects = FAR_RECTS;
    host.controller.sync();
    await nextFrame();
    await nextFrame();
    expect(host.controller.showActions(2)).to.equal(false);

    host.showFrame = false;
    host.requestUpdate();
    await host.updateComplete;
    expect(host.controller.showActions(2), 'resets overlapping when frame unbinds').to.equal(true);
  });

  it('syncs and measures on hostConnected() for an already-bound frame even without ResizeObserver', async () => {
    const resizeDescriptor = Object.getOwnPropertyDescriptor(window, 'ResizeObserver');
    Object.defineProperty(window, 'ResizeObserver', { configurable: true, writable: true, value: undefined });
    try {
      const container = await fixture<HTMLDivElement>(fixtureHtml`<div></div>`);
      const host = document.createElement('test-region-hit-targets-host') as RegionTargetsHost;
      host.showFrame = false;
      host.rects = FAR_RECTS;
      const frame = document.createElement('div');
      frame.style.inlineSize = '400px';
      frame.style.blockSize = '400px';
      frame.style.setProperty('--lr-icon-button-size', '32px');
      host.append(frame);
      // Bind while host is disconnected: sync() cannot observe or measure yet.
      host.controller.bind(frame);
      expect(host.controller.showActions(2)).to.equal(true);

      container.append(host);
      await nextFrame();
      await nextFrame();
      expect(host.controller.showActions(2), 'hostConnected() calls sync() to measure the bound frame').to.equal(false);

      host.remove();
      host.rects = DENSE_RECTS;
      container.append(host);
      await nextFrame();
      await nextFrame();
      expect(host.controller.showActions(2), 're-measures on reconnect without ResizeObserver').to.equal(true);
    } finally {
      if (resizeDescriptor) Object.defineProperty(window, 'ResizeObserver', resizeDescriptor);
      else delete (window as unknown as { ResizeObserver?: unknown }).ResizeObserver;
    }
  });

  it('does not tear down and re-observe ResizeObserver when sync() runs on the same frame', async () => {
    const resizeDescriptor = Object.getOwnPropertyDescriptor(window, 'ResizeObserver');
    const NativeRO = window.ResizeObserver;
    let observeCalls = 0;
    let disconnectCalls = 0;
    class CountingResizeObserver implements ResizeObserver {
      private readonly inner: ResizeObserver;
      constructor(callback: ResizeObserverCallback) {
        this.inner = new NativeRO(callback);
      }
      observe(target: Element, options?: ResizeObserverOptions): void {
        observeCalls += 1;
        this.inner.observe(target, options);
      }
      unobserve(target: Element): void {
        this.inner.unobserve(target);
      }
      disconnect(): void {
        disconnectCalls += 1;
        this.inner.disconnect();
      }
    }
    Object.defineProperty(window, 'ResizeObserver', {
      configurable: true,
      writable: true,
      value: CountingResizeObserver,
    });
    try {
      const host = await fixture<RegionTargetsHost>(fixtureHtml`<test-region-hit-targets-host></test-region-hit-targets-host>`);
      host.rects = FAR_RECTS;
      host.controller.sync();
      expect(observeCalls).to.equal(1);
      expect(disconnectCalls).to.equal(0);

      host.rects = DENSE_RECTS;
      host.controller.sync();
      host.rects = FAR_RECTS;
      host.controller.sync();
      expect(observeCalls, 'keeps existing observation for the same frame').to.equal(1);
      expect(disconnectCalls, 'does not clear existing observation for the same frame').to.equal(0);
    } finally {
      if (resizeDescriptor) Object.defineProperty(window, 'ResizeObserver', resizeDescriptor);
    }
  });

  it('guards a null ownerDocument.defaultView in measure()', async () => {
    const host = await fixture<RegionTargetsHost>(fixtureHtml`<test-region-hit-targets-host></test-region-hit-targets-host>`);
    host.rects = FAR_RECTS;
    const frame = host.shadowRoot!.querySelector('[data-frame]')!;
    const inertDoc = document.implementation.createHTMLDocument('inert');
    inertDoc.body.append(inertDoc.adoptNode(host));
    expect(host.ownerDocument.defaultView).to.equal(null);
    expect(() => (host.controller as unknown as { measure(target: Element): void }).measure(frame)).not.to.throw();
  });
});
