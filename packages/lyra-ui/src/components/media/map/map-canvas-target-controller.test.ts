import { expect, fixture, html } from '@open-wc/testing';
import { MapCanvasAllocationController, type MapCanvasAllocation } from './map-canvas-target.js';

describe('map canvas allocation controller', () => {
  it('moves its variables to a replaced base and drops them for a target that cannot be read', async () => {
    const stage = await fixture<HTMLElement>(html`<section style="position: relative; inline-size: 400px; block-size: 300px">
      <div id="host" style="position: absolute; inset: 50px 100px"><div class="base" style="block-size: 100%"></div></div>
    </section>`);
    const element = stage.querySelector<HTMLElement>('#host')!;
    let base = stage.querySelector<HTMLElement>('.base')!;
    let target: unknown = stage;
    const changes: Array<MapCanvasAllocation | undefined> = [];
    const controller = new MapCanvasAllocationController({
      element, base: () => base, target: () => target, changed: (allocation) => changes.push(allocation),
    });
    const width = (node: HTMLElement): string => node.style.getPropertyValue('--_lr-map-canvas-width');
    try {
      controller.refresh();
      expect(width(base)).to.equal('400px');
      const previous = base;
      base = previous.cloneNode(false) as HTMLElement;
      base.removeAttribute('style');
      base.style.blockSize = '100%';
      previous.replaceWith(base);
      controller.refresh();
      expect(width(previous)).to.equal('');
      expect(width(base)).to.equal('400px');
      const hostile = document.createElement('section');
      Object.defineProperty(hostile, 'isConnected', { get() { throw new Error('Unreadable'); } });
      target = hostile;
      controller.refresh();
      expect(width(base)).to.equal('');
      expect(changes.at(-1) === undefined).to.equal(true);
    } finally {
      controller.dispose();
    }
  });

  it('falls back to the document size for a viewport target without a visual viewport', async () => {
    const element = await fixture<HTMLElement>(html`<div style="position: fixed; inset: 0"><div class="base" style="block-size: 100%"></div></div>`);
    const base = element.querySelector<HTMLElement>('.base')!;
    const changes: Array<MapCanvasAllocation | undefined> = [];
    const controller = new MapCanvasAllocationController({
      element, base: () => base, target: () => 'viewport', changed: (allocation) => changes.push(allocation),
    });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: undefined });
    try {
      controller.refresh();
      const { clientWidth, clientHeight } = document.documentElement;
      const allocation = changes.at(-1)!;
      expect(allocation.width).to.be.closeTo(clientWidth, 1);
      expect(allocation.height).to.be.closeTo(clientHeight, 1);
    } finally {
      controller.dispose();
      Reflect.deleteProperty(window, 'visualViewport');
    }
  });
});
