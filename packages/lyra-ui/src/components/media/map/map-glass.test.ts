import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { toRgba, contrastRatio, resolvedColorToken } from '../../../../test/color-contrast.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { mapScenePanelStyles } from './map-scene-panel.styles.js';
import { mapDrawingUiStyles } from './map-drawing-ui.styles.js';
import { mapActionBarsStyles } from './map-action-bars.styles.js';
import { mapEngineChromeStyles } from './map-engine-chrome.styles.js';
import { mapAnchorSurfaceStyles } from './map-anchor-controller.js';
import '../../lr-map.js';
import type { LyraMap } from '../../lr-map.js';

const composite = (paint: string, backdrop: string): string => {
  const foreground = toRgba(paint);
  const background = toRgba(backdrop);
  return `rgb(${foreground.slice(0, 3).map((channel, index) => channel * foreground[3] / 255 + background[index]! * (1 - foreground[3] / 255)).join(' ')})`;
};

/** Native peer nodes exercise the component's CSS even where WebGL2 is unavailable. */
async function chromeFixture(look = 'shadcn', mode = 'light', treatment = 'glass') {
  const host = await fixture<LyraMap>(html`<lr-map engine="maplibre" initialization="interaction" data-lr-look=${look} data-lr-mode=${mode}
    data-lr-surface=${treatment} .legend=${[{ label: 'Category', color: 'red', pattern: 'solid' }]}></lr-map>`);
  const base = host.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const controls = ['maplibregl-ctrl-group', 'maplibregl-ctrl-scale', 'maplibregl-ctrl-attrib'].map((name) => {
    const element = document.createElement('div');
    element.className = `maplibregl-ctrl ${name}`;
    element.textContent = 'Control';
    base.append(element);
    return element;
  });
  const legend = host.shadowRoot!.querySelector<HTMLElement>('[part="legend"]')!;
  adoptStyles(host.shadowRoot!, mapEngineChromeStyles.cssText);
  adoptStyles(host.shadowRoot!, mapActionBarsStyles.cssText);
  adoptStyles(host.shadowRoot!, mapAnchorSurfaceStyles.cssText);
  return { host, controls, legend, surfaces: [...controls, legend] };
}

describe('map floating chrome material', () => {
  let previous: CSSStyleSheet[];
  let sheets: CSSStyleSheet[];
  before(async () => {
    sheets = await Promise.all(['theme.css', 'surfaces/glass.css', 'preferences.css', 'looks/material.css', 'looks/data.css', 'looks/terminal.css', 'looks/high-contrast.css'].map(async path => {
      const response = await fetch(new URL(`../../../${path}`, import.meta.url));
      if (!response.ok) throw new Error(`Missing map chrome fixture ${path}`);
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(await response.text());
      return sheet;
    }));
  });
  beforeEach(() => {
    previous = document.adoptedStyleSheets;
    document.adoptedStyleSheets = [...previous, ...sheets];
  });
  afterEach(() => {
    fixtureCleanup();
    document.adoptedStyleSheets = previous;
  });

  for (const look of ['lyra', 'shadcn', 'material', 'data', 'terminal', 'high-contrast']) for (const mode of ['light', 'dark']) {
    it(`shares readable ${look}/${mode} material across navigation, scale, attribution and legend`, async function () {
      if (!CSS.supports('backdrop-filter', 'blur(1px)')) this.skip();
      const { host, controls, surfaces } = await chromeFixture(look, mode);
      host.style.setProperty('--lr-transition-interactive', 'none');
      const base = host.shadowRoot!.querySelector('[part="base"]')!;
      const actions = ['pick-center', 'drawing-cancel', 'anchor-close', 'scene-toggle', 'scene-item', 'drawing-status', 'drawing-summary', 'drawing-measurement'].map(name => {
        const button = document.createElement('button');
        button.part.add(name); base.append(button);
        return button;
      });
      surfaces.push(...actions);
      for (const surface of surfaces) {
        const paint = getComputedStyle(surface).backgroundColor;
        expect(toRgba(paint)[3]).to.be.within(152, 154);
        const layer = surface.querySelector<HTMLElement>(':scope > .glass-scroll-layer') ?? surface;
        expect(getComputedStyle(layer, '::before').backdropFilter).to.include('blur(');
        for (const backdrop of ['black', 'white']) {
          const background = composite(paint, backdrop);
          expect(contrastRatio(getComputedStyle(surface).color, background)).to.be.at.least(4.5);
          expect(contrastRatio(resolvedColorToken(surface, '--lr-color-text-quiet'), background)).to.be.at.least(4.5);
          if (surface === controls[0]) {
            const highlighted = composite('rgb(255 255 255 / 0.12)', background);
            expect(contrastRatio(getComputedStyle(surface).borderTopColor, highlighted)).to.be.at.least(3);
          }
        }
      }
      host.setAttribute('data-lr-surface', 'solid');
      expect(getComputedStyle(host.shadowRoot!.querySelector('[part="legend-swatch"]')!).backgroundColor).to.equal('rgb(255, 0, 0)');
      for (const surface of surfaces) {
        const layer = surface.querySelector<HTMLElement>(':scope > .glass-scroll-layer') ?? surface;
        expect(toRgba(getComputedStyle(surface).backgroundColor)[3]).to.equal(255);
        expect(getComputedStyle(layer, '::before').content).to.equal('none');
      }
      host.setAttribute('data-lr-surface', 'glass');
      host.setAttribute('data-lr-contrast', 'more');
      for (const surface of surfaces) expect(toRgba(getComputedStyle(surface).backgroundColor)[3]).to.equal(255);
    });
  }

  for (const look of ['lyra', 'shadcn']) for (const mode of ['light', 'dark']) for (const treatment of ['glass', 'solid']) {
    it(`paints ${look}/${mode}/${treatment} control outlines with the installed control material`, async function () {
      // The outline appears only on a map that can be built; engines without WebGL2 would show the failure state.
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
        return id === 'webgl2' ? {} : getContext.call(this, id as never, ...(rest as []));
      } as typeof getContext;
      try { await outlineMaterial(look, mode, treatment); } finally { HTMLCanvasElement.prototype.getContext = getContext; }
    });
  }
  async function outlineMaterial(look: string, mode: string, treatment: string) {
    const host = await fixture<LyraMap>(html`<lr-map engine="maplibre" initialization="interaction" data-lr-look=${look}
      data-lr-mode=${mode} data-lr-surface=${treatment} .mapStyle=${{ version: 8, sources: {}, layers: [] }}
      .controls=${{ navigation: true, attribution: false }} style="inline-size:1280px;block-size:300px"></lr-map>`);
    await waitUntil(() => host.shadowRoot!.querySelector('[part~="initialization-control"]') !== null);
    const outline = host.shadowRoot!.querySelector<HTMLElement>('[part~="initialization-control"]')!;
    adoptStyles(host.shadowRoot!, mapEngineChromeStyles.cssText);
    const control = document.createElement('div');
    control.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    host.shadowRoot!.querySelector('[part="base"]')!.append(control);
    const paint = getComputedStyle(outline).backgroundColor;
    expect(paint).to.equal(getComputedStyle(control).backgroundColor);
    expect(getComputedStyle(outline, '::before').backdropFilter).to.equal(getComputedStyle(control, '::before').backdropFilter);
    const glass = treatment === 'glass' && CSS.supports('backdrop-filter', 'blur(1px)');
    expect(toRgba(paint)[3] < 255).to.equal(glass);
    expect(getComputedStyle(outline, '::before').content === 'none').to.equal(!glass);
  }

  it('keeps legend content geometry unchanged when its decorative layer is inserted', async () => {
    const { host, legend } = await chromeFixture();
    const layer = legend.querySelector<HTMLElement>(':scope > .glass-scroll-layer')!;
    const list = legend.querySelector<HTMLElement>('.legend-list')!;
    const geometry = () => ({
      height: legend.getBoundingClientRect().height,
      contentTop: list.getBoundingClientRect().top,
      contentHeight: list.getBoundingClientRect().height,
    });
    for (const treatment of ['solid', 'glass']) {
      host.setAttribute('data-lr-surface', treatment);
      const next = layer.nextSibling;
      layer.remove();
      const before = geometry();
      legend.insertBefore(layer, next);
      expect(geometry()).to.deep.equal(before);
    }
  });

  it('uses the action hover and pressed tokens on pick and scene buttons', async () => {
    const { host } = await chromeFixture('shadcn', 'light', 'solid');
    host.style.setProperty('--lr-map-action-hover-bg', 'rgb(24, 48, 72)');
    host.style.setProperty('--lr-map-action-active-bg', 'rgb(72, 48, 24)');
    const base = host.shadowRoot!.querySelector('[part="base"]')!;
    for (const name of ['pick-center', 'scene-toggle']) {
      const button = document.createElement('button');
      button.part.add(name); button.textContent = name;
      button.style.position = 'relative';
      base.append(button);
      try {
        await hoverUntilMatched(button, name);
        await waitUntil(() => toRgba(getComputedStyle(button).backgroundColor).join() === '24,48,72,255', 'hover fill settles');
        expect(toRgba(getComputedStyle(button).backgroundColor)).to.deep.equal([24, 48, 72, 255]);
        await sendMouse({ type: 'down' });
        await waitUntil(() => button.matches(':active'));
        await waitUntil(() => toRgba(getComputedStyle(button).backgroundColor).join() === '72,48,24,255', 'pressed fill settles');
        expect(toRgba(getComputedStyle(button).backgroundColor)).to.deep.equal([72, 48, 24, 255]);
      } finally { await resetMouse(); button.remove(); }
    }
  });

  it('keeps the legend material stationary through scrolling, resizing and reconnecting in both directions', async () => {
    const { host, legend } = await chromeFixture();
    legend.style.maxBlockSize = '80px';
    legend.style.inlineSize = '180px';
    const content = document.createElement('div');
    content.style.cssText = 'height:600px;width:400px;flex:0 0 auto';
    legend.append(content);
    const layer = legend.querySelector<HTMLElement>(':scope > .glass-scroll-layer')!;
    for (const direction of ['ltr', 'rtl']) {
      host.dir = direction;
      await host.updateComplete;
      legend.scrollTop = 0;
      legend.scrollLeft = 0;
      await waitUntil(() => parseFloat(getComputedStyle(layer, '::before').height) === legend.clientHeight);
      await waitUntil(() => getComputedStyle(legend).direction === direction);
      // The layer follows the reset scroll position in the next scroll event or layout pass.
      await waitUntil(() => layer.style.getPropertyValue('--_lr-glass-scroll-offset') === `${legend.scrollLeft}px`);
      const initial = layer.getBoundingClientRect();
      legend.scrollTop = 120;
      legend.scrollLeft = direction === 'rtl' ? -50 : 50;
      await waitUntil(() => layer.style.getPropertyValue('--_lr-glass-scroll-offset') === `${legend.scrollLeft}px`);
      expect(legend.scrollTop).to.be.greaterThan(0);
      expect(layer.getBoundingClientRect().top).to.equal(initial.top);
      expect(layer.getBoundingClientRect().left).to.equal(initial.left);
    }
    legend.style.maxBlockSize = '100px';
    await waitUntil(() => parseFloat(getComputedStyle(layer, '::before').height) === legend.clientHeight);
    const parent = host.parentNode!;
    host.remove();
    parent.append(host);
    await waitUntil(() => parseFloat(getComputedStyle(layer, '::before').height) === legend.clientHeight);
    expect(getComputedStyle(layer, '::before').backdropFilter).to.include('blur(');
  });

  it('uses opaque system surfaces when forced colors is active', async () => {
    const { surfaces } = await chromeFixture();
    try {
      await setForcedColors('active');
      for (const surface of surfaces) {
        const layer = surface.querySelector<HTMLElement>(':scope > .glass-scroll-layer') ?? surface;
        expect(toRgba(getComputedStyle(surface).backgroundColor)[3]).to.equal(255);
        expect(getComputedStyle(layer, '::before').content).to.equal('none');
      }
    } finally {
      await setForcedColors('none');
    }
  });

  it('preserves glass material, hover/active fills and forced-colors Canvas after adopting scene-panel and drawing-ui sheets', async function () {
    const { host } = await chromeFixture('shadcn', 'light', 'glass');
    adoptStyles(host.shadowRoot!, mapScenePanelStyles.cssText);
    adoptStyles(host.shadowRoot!, mapDrawingUiStyles.cssText);
    host.style.setProperty('--lr-transition-interactive', 'none');
    host.style.setProperty('--lr-map-action-hover-bg', 'rgb(24, 48, 72)');
    host.style.setProperty('--lr-map-action-active-bg', 'rgb(72, 48, 24)');
    const base = host.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const sceneToggle = document.createElement('button');
    sceneToggle.part.add('scene-toggle'); sceneToggle.textContent = 'Scene';
    const sceneItem = document.createElement('button');
    sceneItem.part.add('scene-item'); sceneItem.textContent = 'Item';
    const drawingMeasurement = document.createElement('span');
    drawingMeasurement.part.add('drawing-measurement'); drawingMeasurement.textContent = '10 m';
    const drawingSummary = document.createElement('div');
    drawingSummary.part.add('drawing-summary'); drawingSummary.textContent = '10 m';
    const drawingStatus = document.createElement('div');
    drawingStatus.part.add('drawing-status'); drawingStatus.textContent = 'Ready';
    base.append(sceneToggle, sceneItem, drawingMeasurement, drawingSummary, drawingStatus);

    if (CSS.supports('backdrop-filter', 'blur(1px)')) {
      for (const el of [sceneToggle, sceneItem, drawingMeasurement, drawingSummary, drawingStatus]) {
        expect(toRgba(getComputedStyle(el).backgroundColor)[3], el.getAttribute('part')!).to.be.within(152, 154);
      }
    }

    host.setAttribute('data-lr-surface', 'solid');
    for (const button of [sceneToggle, sceneItem]) {
      try {
        await hoverUntilMatched(button, button.getAttribute('part')!);
        await waitUntil(() => toRgba(getComputedStyle(button).backgroundColor).join() === '24,48,72,255', 'adopted hover fill');
        expect(toRgba(getComputedStyle(button).backgroundColor)).to.deep.equal([24, 48, 72, 255]);
        await sendMouse({ type: 'down' });
        await waitUntil(() => button.matches(':active'));
        await waitUntil(() => toRgba(getComputedStyle(button).backgroundColor).join() === '72,48,24,255', 'adopted active fill');
        expect(toRgba(getComputedStyle(button).backgroundColor)).to.deep.equal([72, 48, 24, 255]);
      } finally { await resetMouse(); }
    }

    host.setAttribute('data-lr-surface', 'glass');
    const canvasProbe = document.createElement('div');
    canvasProbe.style.background = 'Canvas';
    base.append(canvasProbe);
    try {
      await setForcedColors('active');
      const expectedCanvas = getComputedStyle(canvasProbe).backgroundColor;
      for (const el of [sceneToggle, sceneItem, drawingMeasurement, drawingSummary, drawingStatus]) {
        expect(getComputedStyle(el).backgroundColor, `forced-colors ${el.getAttribute('part')!}`).to.equal(expectedCanvas);
      }
    } finally {
      await setForcedColors('none');
      canvasProbe.remove();
    }
  });
});
