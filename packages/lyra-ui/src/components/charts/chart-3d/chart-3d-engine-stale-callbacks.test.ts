import { LitElement } from 'lit';
import { defineCE, expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { Engine3dHost, Engine3dInstance } from '../../../internal/engine-3d-loader.js';
import type { Chart3dEngineData } from './chart-3d-data.js';
import { Chart3dEngineController, chart3dEngineEnvironment, chart3dPointsLoader } from './chart-3d-engine.js';

const hostTag = defineCE(class extends LitElement {
  protected override render() { return html`<slot></slot>`; }
});

it('ignores a retired 3D renderer and stays in fallback when its context is lost again during a restore', async () => {
  const { available, visible } = chart3dEngineEnvironment;
  const intersection = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
  Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
  chart3dEngineEnvironment.available = chart3dEngineEnvironment.visible = () => true;
  const mounts: Engine3dHost[] = [];
  let onResize: (() => void) | undefined;
  let onChanged: (() => void) | undefined;
  chart3dPointsLoader.override(async () => ({ createEngine: (): Engine3dInstance => ({
    contract: 1,
    async mount(_target, callbacks) { mounts.push(callbacks); },
    setData() {}, setStyle() {}, setCamera() {}, setState() {}, resize() { onResize?.(); }, dispose() {},
  }) }));
  const host = await fixture<LitElement>(`<${hostTag} style="display:block;inline-size:200px;block-size:100px"></${hostTag}>`);
  const container = document.createElement('div');
  container.style.cssText = 'inline-size:200px;block-size:100px';
  host.append(container);
  const picks: number[] = [];
  const controller = new Chart3dEngineController(host, { changed() { onChanged?.(); }, fallback() {}, pick(index) { picks.push(index); }, camera() {} });
  const data: Chart3dEngineData = { positions: Float32Array.of(0, 0, 0), mode: '3d', axes: [] };
  const start = async (): Promise<Engine3dHost> => {
    controller.update(data, container, 'webgl', -1, -1);
    await waitUntil(() => controller.ready);
    return mounts.at(-1)!;
  };
  const pointer = { shift: false, ctrl: false, double: false };
  try {
    const renderer = await start();
    renderer.lost('context-lost');
    onResize = () => { onResize = undefined; renderer.lost('context-lost'); };
    renderer.restored!();
    expect(controller.ready).to.equal(false);
    renderer.restored!();
    expect(controller.ready).to.equal(true);
    renderer.pick(0, pointer);
    renderer.pick(5, pointer);
    expect(picks).to.deep.equal([0]);

    // A host that disconnects while it is told about a new renderer preference keeps nothing running.
    onChanged = () => { onChanged = undefined; controller.disconnect(); };
    controller.update(data, container, 'builtin', -1, -1);
    expect(controller.ready).to.equal(false);
    renderer.rendering?.({ software: true } as never);
    renderer.pick(0, pointer);
    expect(controller.software).to.equal(false);
    expect(picks).to.deep.equal([0]);
    expect(mounts.length).to.equal(1);
  } finally {
    onChanged = onResize = undefined;
    controller.disconnect();
    chart3dPointsLoader.override(undefined);
    Object.assign(chart3dEngineEnvironment, { available, visible });
    if (intersection) Object.defineProperty(window, 'IntersectionObserver', intersection);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
  }
});
