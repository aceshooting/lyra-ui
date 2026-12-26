import { expect, fixture, waitUntil } from '@open-wc/testing';
import { html } from 'lit';
import { captureDevWarnings } from '../../test/expected-dev-warnings.js';
import type { Engine3dHost, Engine3dInstance } from './engine-3d-loader.js';
import { LyraElement } from './lyra-element.js';
import { PANORAMA_DEFAULT_CAMERA, PanoramaController, panoramaEnvironment, panoramaLoader, type LyraPanoramaHotspot } from './media-panorama.js';
import { defineElement, tag } from './prefix.js';

class PanoramaBoundaryHost extends LyraElement {
  readonly fallbacks: string[] = [];
  readonly picks: string[] = [];
  readonly controller = new PanoramaController(this, {
    changed: () => this.requestUpdate(),
    updated: () => this.updateComplete,
    localize: key => key,
    direction: () => 'ltr',
    camera: () => {},
    pick: detail => { this.picks.push(detail.id); },
    fallback: detail => { this.fallbacks.push(detail.reason); },
  });
  override render() { return html`${this.controller.renderViewport('View', true)}${this.controller.renderHotspots(true)}`; }
}
defineElement('panorama-boundary-host', PanoramaBoundaryHost);

const spots: readonly LyraPanoramaHotspot[] = ['a', 'b', 'c'].map((id, yaw) => ({ id, yaw, pitch: 0 }));

describe('panorama boundaries', () => {
  const available = panoramaEnvironment.available;
  let host: Engine3dHost | undefined;
  let onResize: (() => void) | undefined;
  let onCamera: (() => void) | undefined;
  let disposed: number;
  const engine = (): Engine3dInstance => ({
    contract: 1,
    async mount(_container, callbacks) { host = callbacks; },
    setData() {}, setStyle() {}, setState() {},
    setCamera() { onCamera?.(); },
    resize() { onResize?.(); },
    dispose() { disposed++; },
  });

  beforeEach(() => {
    host = onResize = onCamera = undefined;
    disposed = 0;
    panoramaEnvironment.available = () => true;
    panoramaLoader.override(async () => ({ createEngine: engine }));
  });
  afterEach(() => { panoramaEnvironment.available = available; panoramaLoader.override(undefined); });

  async function mounted(): Promise<PanoramaBoundaryHost> {
    const el = await fixture<PanoramaBoundaryHost>(document.createElement(tag('panorama-boundary-host')));
    start(el, 1);
    return el;
  }
  function start(el: PanoramaBoundaryHost, revision: number): void {
    const container = el.shadowRoot!.querySelector<HTMLElement>('[part="panorama-engine"]')!;
    container.style.cssText = 'display:block;inline-size:120px;block-size:80px';
    el.controller.update(true, document.createElement('video'), revision, spots, PANORAMA_DEFAULT_CAMERA, container);
  }
  const hotspot = (el: PanoramaBoundaryHost, index: number): HTMLButtonElement =>
    el.shadowRoot!.querySelector<HTMLButtonElement>(`[data-panorama-index="${index}"]`)!;
  const press = (target: HTMLElement, init: KeyboardEventInit): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  };

  it('loads the companion on request and reports a missing one once', async () => {
    const module = { createEngine: engine };
    panoramaLoader.override(async () => module);
    expect(await panoramaLoader.get() === module).to.equal(true);
    expect(await panoramaLoader.load() === module).to.equal(true);
    const warnings = await captureDevWarnings(async () => {
      panoramaLoader.override(async () => { throw new Error('missing companion'); });
      expect(await panoramaLoader.get()).to.equal(null);
      expect(await panoramaLoader.get()).to.equal(null);
    });
    expect(warnings).to.have.length(1);
    expect(warnings[0]).to.contain('@aceshooting/lyra-3d/panorama');
    expect(warnings[0]).to.contain('`pnpm add @aceshooting/lyra-3d three`');
  });

  it('rejects a companion whose factory throws, and accepts a working replacement', async () => {
    const warnings = await captureDevWarnings(async () => {
      panoramaLoader.override(async () => ({ createEngine: () => { throw new Error('no context'); } }));
      expect(await panoramaLoader.create(tag('video'))).to.equal(null);
    });
    expect(warnings).to.have.length(1);
    expect(warnings[0]).to.contain(`<${tag('video')}>`);
    panoramaLoader.override(async () => ({ createEngine: engine }));
    expect((await panoramaLoader.create())?.contract).to.equal(1);
  });

  it('moves between hotspots with plain arrow, Home and End keys and leaves modified keys alone', async () => {
    const el = await mounted();
    await waitUntil(() => el.controller.ready);
    await el.updateComplete;
    expect(press(hotspot(el, 0), { key: 'ArrowRight', ctrlKey: true }).defaultPrevented).to.equal(false);
    expect(press(hotspot(el, 0), { key: 'x' }).defaultPrevented).to.equal(false);
    const visited: string[] = [];
    for (const [from, key] of [[0, 'ArrowRight'], [1, 'End'], [2, 'ArrowLeft'], [1, 'Home']] as const) {
      expect(press(hotspot(el, from), { key }).defaultPrevented).to.equal(true);
      await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('data-panorama-index') !== String(from));
      visited.push(el.shadowRoot!.activeElement!.textContent!);
    }
    expect(visited).to.deep.equal(['b', 'c', 'b', 'a']);
  });

  it('ignores hotspot input from a retired panorama', async () => {
    const el = await mounted();
    await waitUntil(() => el.controller.ready);
    await el.updateComplete;
    const stale = hotspot(el, 1);
    el.remove();
    el.controller.disconnect();
    stale.dispatchEvent(new FocusEvent('focus'));
    stale.click();
    press(stale, { key: 'ArrowRight' });
    expect(el.picks).to.deep.equal([]);
    expect(el.controller.ready).to.equal(false);
    expect(disposed).to.equal(1);
  });

  it('stays in the fallback when the context is lost again while it is being restored', async () => {
    const el = await mounted();
    await waitUntil(() => el.controller.ready);
    host!.lost('context-lost');
    onResize = () => host!.lost('context-lost');
    el.shadowRoot!.querySelector<HTMLElement>('[part="panorama"]')!.hidden = false;
    await el.updateComplete;
    onCamera = () => { onCamera = undefined; host!.lost('context-lost'); };
    host!.restored!();
    expect(el.controller.ready).to.equal(false);
    onResize = undefined;
    host!.restored!();
    expect(el.controller.ready).to.equal(true);
    expect(el.fallbacks).to.include('context-lost');
  });

  it('keeps the replacement when a retired engine throws from its first resize', async () => {
    const el = await mounted();
    let calls = 0;
    onResize = () => {
      if (calls++ > 0) return;
      start(el, 2);
      throw new Error('retired engine');
    };
    await waitUntil(() => calls > 0);
    await waitUntil(() => el.controller.ready, 'the replacement engine starts');
    expect(el.fallbacks).to.deep.equal([]);
    expect(disposed).to.equal(1);
  });

  it('reports an engine that throws while handling a command', async () => {
    const el = await mounted();
    await waitUntil(() => el.controller.ready);
    onCamera = () => { throw new Error('lost device'); };
    const container = el.shadowRoot!.querySelector<HTMLElement>('[part="panorama"]')!;
    press(container, { key: 'ArrowUp' });
    expect(el.fallbacks).to.deep.equal(['error']);
    expect(el.controller.ready).to.equal(false);
  });

  it('stays in the fallback when the camera of a restored context loses it again', async () => {
    const el = await mounted();
    await waitUntil(() => el.controller.ready);
    host!.lost('context-lost');
    onCamera = () => { onCamera = undefined; host!.lost('context-lost'); };
    host!.restored?.();
    expect(el.controller.ready).to.equal(false);
    host!.restored?.();
    expect(el.controller.ready).to.equal(true);
  });

  it('reports nothing when the companion fails after the panorama left the page', async () => {
    let fail!: (error: Error) => void;
    panoramaLoader.override(() => new Promise((_resolve, reject) => { fail = reject; }));
    const warnings = await captureDevWarnings(async () => {
      const el = await mounted();
      await waitUntil(() => fail !== undefined);
      el.remove();
      el.controller.disconnect();
      fail(new Error('late'));
      await new Promise(resolve => { setTimeout(resolve); });
      expect(el.fallbacks).to.deep.equal([]);
    });
    expect(warnings.length).to.be.at.most(1);
  });
});
