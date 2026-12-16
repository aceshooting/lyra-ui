import { LitElement } from 'lit';
import { defineCE, expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { Engine3dHost, Engine3dInstance } from '../../../internal/engine-3d-loader.js';
import type { Chart3dEngineData, LyraChart3dCamera } from './chart-3d-data.js';
import { Chart3dEngineController, chart3dEngineEnvironment, chart3dPointsLoader } from './chart-3d-engine.js';

const hostTag = defineCE(class extends LitElement {
  protected override render() { return html`<slot></slot>`; }
});

interface Renderer {
  callbacks?: Engine3dHost;
  data: unknown[];
  styles: unknown[];
  steps: string[];
  disposed: number;
  hook?: (step: string) => void;
}
const data = (value = 0): Chart3dEngineData => ({ positions: Float32Array.of(value, 0, 0), mode: '3d', axes: [] });
const camera: LyraChart3dCamera = { yaw: 0, pitch: 0, distance: 2, target: { x: 0, y: 0, z: 0 } };

describe('3D renderer capability and ownership boundaries', () => {
  const available = chart3dEngineEnvironment.available;
  const visible = chart3dEngineEnvironment.visible;
  let intersection: PropertyDescriptor | undefined;
  let controller: Chart3dEngineController;
  let container: HTMLElement;
  let renderers: Renderer[];
  let notices: string[];

  beforeEach(async () => {
    intersection = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
    chart3dEngineEnvironment.available = () => true;
    chart3dEngineEnvironment.visible = () => true;
    renderers = []; notices = [];
    const host = await fixture<LitElement>(`<${hostTag} style="display:block;color:rgb(12,34,56);inline-size:360px;block-size:180px"></${hostTag}>`);
    container = document.createElement('div'); host.append(container);
    controller = new Chart3dEngineController(host, { changed() {}, fallback(detail) { notices.push(detail.reason); }, pick() {}, camera() {} });
    chart3dPointsLoader.override(async () => ({ createEngine(): Engine3dInstance {
      const state: Renderer = { data: [], styles: [], steps: [], disposed: 0 }; renderers.push(state);
      const step = (name: string) => { state.steps.push(name); state.hook?.(name); };
      return {
        contract: 1,
        async mount(_target, callbacks) { state.callbacks = callbacks; step('mount'); },
        setData(value) { state.data.push(value); step('data'); },
        setStyle(value) { state.styles.push(value); step('style'); },
        setCamera() { step('camera'); },
        setState() { step('state'); },
        resize() { step('resize'); },
        dispose() { state.disposed++; step('dispose'); },
      };
    } }));
  });

  afterEach(() => {
    try { for (const renderer of renderers) renderer.hook = undefined; controller.disconnect(); }
    finally {
      chart3dPointsLoader.override(undefined);
      chart3dEngineEnvironment.available = available; chart3dEngineEnvironment.visible = visible;
      if (intersection) Object.defineProperty(window, 'IntersectionObserver', intersection);
      else Reflect.deleteProperty(window, 'IntersectionObserver');
    }
  });

  async function start(value = data()): Promise<Renderer> {
    controller.update(value, container, 'webgl', -1, -1, camera);
    await waitUntil(() => controller.ready);
    return renderers.at(-1)!;
  }

  for (const operation of ['update', 'disconnect'] as const) {
    it(`keeps the successor requested by peer disposal during ${operation}`, async () => {
      const previous = await start();
      const successor = data(9);
      previous.hook = step => {
        if (step !== 'dispose') return;
        previous.hook = undefined;
        controller.update(successor, container, 'webgl', 0, 0, camera);
      };
      if (operation === 'update') controller.update(data(3), container, 'builtin', -1, -1);
      else controller.disconnect();
      await waitUntil(() => renderers.length === 2 && controller.ready);
      expect(previous.disposed).to.equal(1);
      expect(renderers[1]!.data.length).to.equal(1);
      expect(renderers[1]!.data[0] === successor).to.equal(true);
      expect(controller.selection.renderer).to.equal('webgl');
      expect(notices).to.deep.equal([]);
    });
  }

  it('ignores a queued intersection from a retired admission and waits for the replacement target', async () => {
    if (!intersection?.value) throw new Error('The native observer is required for this fixture.');
    const Native = intersection.value as typeof IntersectionObserver;
    const deliveries: (() => void)[] = [];
    class QueuedIntersectionObserver extends Native {
      private readonly deliver: IntersectionObserverCallback;
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) { super(callback, options); this.deliver = callback; }
      override observe(target: Element): void {
        const rect = target.getBoundingClientRect();
        deliveries.push(() => this.deliver([{ target, time: performance.now(), rootBounds: null, boundingClientRect: rect,
          intersectionRect: rect, intersectionRatio: 1, isIntersecting: true }], this));
      }
    }
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: QueuedIntersectionObserver });
    controller.update(data(), container, 'webgl', -1, -1);
    const successor = data(4);
    controller.update(successor, container, 'webgl', -1, -1);
    expect(deliveries.length).to.equal(2);
    deliveries[0]!();
    expect(controller.loading).to.equal(false); expect(renderers.length).to.equal(0);
    deliveries[1]!();
    await waitUntil(() => controller.ready);
    expect(renderers.length).to.equal(1); expect(renderers[0]!.data[0] === successor).to.equal(true);
    deliveries[0]!();
    expect(controller.ready).to.equal(true); expect(notices).to.deep.equal([]);
  });

  it('re-applies the current size when a lost context is restored', async () => {
    container.style.blockSize = '120px';
    const peer = await start();
    peer.callbacks!.lost!('context-lost');
    peer.steps = [];
    peer.callbacks!.restored!();
    expect(controller.ready).to.equal(true);
    expect(peer.steps).to.include('resize');
  });

  it('keeps the engine size when the restored box is still hidden behind the fallback', async () => {
    container.style.blockSize = '120px';
    const peer = await start();
    peer.callbacks!.lost!('context-lost');
    container.hidden = true;
    peer.steps = [];
    peer.callbacks!.restored!();
    expect(controller.ready).to.equal(true);
    expect(peer.steps).to.not.include('resize');
    // Let the observer see the hidden 0x0 box first, then show it at a new size, so the resize the
    // test waits for is a real change in every engine.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    container.style.blockSize = '140px';
    container.hidden = false;
    await waitUntil(() => peer.steps.includes('resize'), 'the shown box was never measured');
  });

  for (const interruption of ['style', 'camera', 'context-loss'] as const) {
    it(`does not publish readiness when restoration is interrupted by ${interruption}`, async () => {
      const peer = await start();
      peer.callbacks!.lost!('context-lost');
      expect(controller.ready).to.equal(false);
      peer.steps = [];
      peer.hook = step => {
        if (step !== (interruption === 'style' ? 'style' : 'camera')) return;
        peer.hook = undefined;
        if (interruption === 'context-loss') peer.callbacks!.lost!('context-lost');
        else controller.disconnect();
      };
      peer.callbacks!.restored!();
      expect(controller.ready).to.equal(false);
      expect(peer.steps).to.deep.equal(interruption === 'style' ? ['style', 'dispose'] :
        interruption === 'camera' ? ['style', 'camera', 'dispose'] : ['style', 'camera']);
      expect(peer.disposed).to.equal(interruption === 'context-loss' ? 0 : 1);
      if (interruption === 'context-loss') {
        peer.callbacks!.restored!();
        expect(controller.ready).to.equal(true); expect(controller.notice).to.equal(null);
      } else {
        await start(data(2));
        expect(renderers.length).to.equal(2);
        peer.callbacks!.restored!();
        expect(controller.ready).to.equal(true);
      }
    });
  }

  it('passes resolved host colors and sizes to the peer without a style probe or canvas conversion', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')!;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, value: () => null });
    try {
      const peer = await start();
      const style = peer.styles[0] as { foreground: string; palette: string[]; pointSize: number; fontSize: number };
      expect(style.foreground).to.equal('rgb(12, 34, 56)');
      expect(style.palette).to.deep.equal(Array<string>(8).fill('rgb(12, 34, 56)'));
      expect(style.pointSize).to.equal(360);
      expect(Number.isFinite(style.fontSize)).to.equal(true);
      expect(controller.ready).to.equal(true); expect(notices).to.deep.equal([]);
    } finally { Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', descriptor); }
  });

  it('admits a hidden shadow descendant when its ancestor opens and refreshes inherited palette changes', async () => {
    const host = container.parentElement!;
    const ancestor = document.createElement('section'); ancestor.hidden = true;
    const root = ancestor.attachShadow({ mode: 'open' }); root.append(host); document.body.append(ancestor);
    chart3dEngineEnvironment.visible = visible;
    try {
      controller.update(data(), container, 'webgl', -1, -1, camera);
      expect(controller.loading).to.equal(false); expect(renderers.length).to.equal(0);
      ancestor.hidden = false;
      await waitUntil(() => controller.ready);
      expect(renderers.length).to.equal(1);
      const peer = renderers[0]!;
      ancestor.style.setProperty('--lr-color-text', 'rgb(93, 47, 11)');
      await waitUntil(() => (peer.styles.at(-1) as { foreground: string }).foreground === 'rgb(93, 47, 11)');
      expect(controller.ready).to.equal(true); expect(notices).to.deep.equal([]);
      expect(peer.disposed).to.equal(0);
    } finally { controller.disconnect(); ancestor.remove(); host.remove(); }
  });
  it('ignores unrelated ancestor attributes and coalesces theme changes', async () => {
    const peer = await start();
    await new Promise(resolve => setTimeout(resolve, 70));
    const count = peer.styles.length;
    const ancestor = container.parentElement!;
    ancestor.setAttribute('data-unrelated', '1');
    await new Promise(resolve => setTimeout(resolve, 70));
    expect(peer.styles.length).to.equal(count);
    ancestor.style.setProperty('--lr-color-text', 'rgb(3, 9, 5)');
    ancestor.style.setProperty('--lr-color-brand', 'rgb(7, 11, 13)');
    await waitUntil(() => peer.styles.length > count);
    expect(peer.styles.length).to.equal(count + 1);
  });

});
