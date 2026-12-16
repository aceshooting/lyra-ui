import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-model-viewer.js';
import { modelEngineEnvironment, modelEngineLoader } from './model-viewer-loader.js';
import type { LyraModelViewer } from './model-viewer.class.js';
import type { Engine3dHost } from '../../../internal/engine-3d-loader.js';

const source = 'data:text/plain,v%200%200%200%0Av%201%200%200%0Av%200%201%200%0Af%201%202%203';
const camera = () => ({ yaw: 0, pitch: 0, distance: 10, target: { x: 0, y: 0, z: 0 } });
const available = modelEngineEnvironment.available;

beforeEach(() => {
  modelEngineEnvironment.available = () => true;
  modelEngineLoader.override(async () => ({
    createEngine: () => {
      let host: Engine3dHost | undefined;
      return {
        contract: 1,
        async mount(container: HTMLElement, engineHost: Engine3dHost) { host = engineHost; container.append(document.createElement('canvas')); },
        setData() { queueMicrotask(() => host?.progress?.(36, 36)); },
        setStyle() {}, setCamera() {}, fit: camera, resize() {}, dispose() {},
      };
    },
  }));
});
afterEach(() => { modelEngineLoader.override(undefined); modelEngineEnvironment.available = available; });

describe('lr-model-viewer hardening', () => {
  it('ignores keys while an ancestor across a shadow boundary is inert', async () => {
    const outer = await fixture<HTMLDivElement>(html`<div></div>`);
    const root = outer.attachShadow({ mode: 'open' });
    const viewer = document.createElement('lr-model-viewer') as LyraModelViewer;
    viewer.setAttribute('src', source);
    viewer.setAttribute('format', 'obj');
    root.append(viewer);
    const surface = (): HTMLElement => viewer.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    await waitUntil(() => surface()?.hasAttribute('data-ready') === true, 'model never became ready');
    await viewer.updateComplete;
    outer.setAttribute('inert', '');
    const blocked = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    surface().dispatchEvent(blocked);
    expect(blocked.defaultPrevented).to.equal(false);
    expect(viewer.camera!.yaw).to.equal(0);
    outer.removeAttribute('inert');
    const allowed = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    surface().dispatchEvent(allowed);
    expect(allowed.defaultPrevented).to.equal(true);
  });
});
