import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { ControlMapEngine } from '../../../../test/map-control-engine.js';
import { loadAnchoredOverlayRuntime } from '../../../internal/anchored-overlay-runtime.js';
import { loadMapAnchorRuntime } from './map-feature-loader.js';
import '../../lr-map.js';
import '../../lr-map-anchor.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap } from '../../lr-map.js';
import type { LyraMapAnchor } from '../../lr-map-anchor.js';

class AnchorTokenMap extends ControlMapEngine {
  static override initialReady = true;
  private readonly hostContainer: HTMLElement;
  constructor(options: Record<string, unknown>) {
    super(options);
    this.hostContainer = options['container'] as HTMLElement;
    this.hostContainer.append(this.canvas);
  }
  override project(): { x: number; y: number } {
    const rect = this.hostContainer.getBoundingClientRect();
    return { x: rect.width / 2, y: rect.height * 0.75 };
  }
}

const originalContext = HTMLCanvasElement.prototype.getContext;
const originalObserver = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');

describe('lr-map-anchor sizing and backdrop-filter tokens', () => {
  before(() => Promise.all([loadMapAnchorRuntime(), loadAnchoredOverlayRuntime()]));

  beforeEach(() => {
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
      return id === 'webgl2' ? {} : originalContext.call(this, id as never, ...(rest as []));
    } as typeof originalContext;
  });

  afterEach(() => {
    fixtureCleanup();
    HTMLCanvasElement.prototype.getContext = originalContext;
    if (originalObserver) Object.defineProperty(window, 'IntersectionObserver', originalObserver);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
  });

  async function mountAnchor(width = 480, height = 360) {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    wrapper.style.inlineSize = `${width}px`;
    wrapper.style.blockSize = `${height}px`;
    const map = document.createElement('lr-map') as LyraMap;
    map.style.cssText = 'inline-size:100%;block-size:100%';
    map.engine = 'maplibre';
    map.initialization = 'eager';
    map.mapStyle = LYRA_MAP_EMPTY_STYLE;
    map.controls = { attribution: false };
    (map as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({ Map: AnchorTokenMap });

    const anchor = document.createElement('lr-map-anchor') as LyraMapAnchor;
    anchor.open = true;
    anchor.lngLat = [6.13, 49.61];
    anchor.innerHTML = '<div id="card">Short note</div>';
    map.append(anchor);
    wrapper.append(map);
    await waitUntil(() => map.map !== undefined);
    await map.updateComplete;
    const peer = map.map as unknown as AnchorTokenMap;
    peer.fire('load');
    await map.whenStyleReady();
    await waitUntil(() => !anchor.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.hidden);
    const base = anchor.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    return { wrapper, map, anchor, base, peer };
  }

  it('applies inline-size, min/max sizing, and backdrop-filter tokens while clamping to available space', async () => {
    const { wrapper, anchor, base, peer } = await mountAnchor(480, 360);

    // Defaults remain max-content width with no backdrop-filter.
    expect(getComputedStyle(base).backdropFilter).to.equal('none');
    const naturalWidth = base.getBoundingClientRect().width;
    expect(naturalWidth).to.be.below(200);

    // min-inline-size expands compact content without exceeding the available space.
    anchor.style.setProperty('--lr-map-anchor-min-inline-size', '240px');
    await waitUntil(() => base.getBoundingClientRect().width >= 239.5);
    expect(base.getBoundingClientRect().width).to.be.closeTo(240, 1);

    // inline-size and max-inline-size govern wider content; max-block-size caps tall content.
    anchor.innerHTML = `<div style="width:420px;height:280px">Tall wide card content</div>`;
    anchor.style.setProperty('--lr-map-anchor-inline-size', '300px');
    anchor.style.setProperty('--lr-map-anchor-max-inline-size', '260px');
    anchor.style.setProperty('--lr-map-anchor-max-block-size', '120px');
    anchor.style.setProperty('--lr-map-anchor-backdrop-filter', 'blur(10px)');
    await waitUntil(() => Math.abs(base.getBoundingClientRect().width - 260) < 1);
    expect(base.getBoundingClientRect().width).to.be.closeTo(260, 1);
    expect(base.getBoundingClientRect().height).to.be.at.most(121);
    expect(getComputedStyle(base).backdropFilter).to.contain('blur(10px)');

    // Narrow viewport clamping: min-inline-size and max-inline-size never overflow the map allocation.
    wrapper.style.inlineSize = '200px';
    anchor.style.setProperty('--lr-map-anchor-min-inline-size', '320px');
    anchor.style.setProperty('--lr-map-anchor-max-inline-size', '320px');
    peer.fire('move');
    await waitUntil(() => base.getBoundingClientRect().width <= 200);
    const mapRect = wrapper.getBoundingClientRect();
    const baseRect = base.getBoundingClientRect();
    expect(baseRect.left).to.be.at.least(mapRect.left - 0.5);
    expect(baseRect.right).to.be.at.most(mapRect.right + 0.5);
  });
});
