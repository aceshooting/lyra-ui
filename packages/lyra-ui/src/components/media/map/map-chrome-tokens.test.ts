import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { toRgba } from '../../../../test/color-contrast.js';
import { ControlMapEngine, FakeAttributionControl, FakeGeolocateControl, FakeMapControl, type FakeMapControl as ControlLike } from '../../../../test/map-control-engine.js';
import { LyraMap, LYRA_MAP_EMPTY_STYLE, type LyraMapLayersControlOptions } from '../../lr-map.js';
void LyraMap;

type CornerControl = ControlLike & { onAdd?(): HTMLElement; onRemove?(): void };

class ChromeTokensMap extends ControlMapEngine {
  static override initialReady = true;
  private readonly chrome = document.createElement('div');

  constructor(options: Record<string, unknown>) {
    super(options);
    const container = options['container'] as HTMLElement;
    this.chrome.className = 'maplibregl-control-container';
    this.chrome.innerHTML = `
      <div class="maplibregl-ctrl-top-left"></div><div class="maplibregl-ctrl-top-right"></div>
      <div class="maplibregl-ctrl-bottom-left"><div class="maplibregl-ctrl maplibregl-ctrl-scale" style="width:51px">10 km</div></div>
      <div class="maplibregl-ctrl-bottom-right">
        <div class="maplibregl-ctrl maplibregl-ctrl-group">
          <button class="maplibregl-ctrl-zoom-in"><span class="maplibregl-ctrl-icon"></span></button>
          <button class="maplibregl-ctrl-zoom-out"><span class="maplibregl-ctrl-icon"></span></button>
          <button class="maplibregl-ctrl-compass"><span class="maplibregl-ctrl-icon"></span></button>
        </div>
        <div class="maplibregl-ctrl maplibregl-ctrl-group"><button class="maplibregl-ctrl-geolocate"><span class="maplibregl-ctrl-icon"></span></button></div>
        <details class="maplibregl-ctrl maplibregl-ctrl-attrib maplibregl-compact" >
          <summary class="maplibregl-ctrl-attrib-button"></summary>
          <div class="maplibregl-ctrl-attrib-inner"><a href="https://example.com/credits">Survey credits</a></div>
        </details>
      </div>`;
    container.append(this.canvas, this.chrome);
  }

  override addControl(control: CornerControl, position = 'bottom-right'): void {
    super.addControl(control);
    const item = control.onAdd?.();
    if (item) this.chrome.querySelector(`.maplibregl-ctrl-${position}`)?.append(item);
  }

  override removeControl(control: CornerControl): void {
    control.onRemove?.();
    super.removeControl(control);
  }
}

const LAYERS: LyraMapLayersControlOptions = {
  basemap: 'map',
  basemaps: [{ id: 'map', label: 'Map' }, { id: 'satellite', label: 'Satellite' }],
  groups: [{ id: 'g', label: 'Overlays', overlays: [{ id: 'trails', label: 'Trails', visible: true }] }],
};

const originalContext = HTMLCanvasElement.prototype.getContext;
const originalObserver = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');

function query<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error(`Missing node ${selector}`);
  return node;
}

async function mountChrome(width = 600, configure: (map: LyraMap) => void = () => undefined) {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  wrapper.style.inlineSize = `${width}px`;
  const map = document.createElement('lr-map') as LyraMap;
  map.style.cssText = 'inline-size:100%;block-size:400px;--lr-transition-fast:0ms';
  map.engine = 'maplibre';
  map.initialization = 'eager';
  map.mapStyle = LYRA_MAP_EMPTY_STYLE;
  map.controls = { attribution: false, layers: LAYERS };
  (map as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
    Map: ChromeTokensMap,
    NavigationControl: FakeMapControl,
    ScaleControl: FakeMapControl,
    GeolocateControl: FakeGeolocateControl,
    AttributionControl: FakeAttributionControl,
  });
  configure(map);
  wrapper.append(map);
  await waitUntil(() => map.map !== undefined);
  await map.updateComplete;
  await waitUntil(() => map.shadowRoot?.querySelector('[part~="navigation"]') !== null);
  return { map, wrapper, root: map.shadowRoot! };
}

describe('lr-map chrome, attribution, scale, and legend tokens', () => {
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

  it('applies Glass/Solid, trigger icon, narrow collapse, popover mode, and per-corner directions to layers control', async () => {
    const { map, wrapper, root } = await mountChrome(600, (el) => {
      el.setAttribute('data-lr-surface', 'glass');
    });
    const layersControl = query<HTMLElement>(root, '[part="layers-control"]');
    const trigger = query<HTMLElement>(root, '[part="layers-trigger"]');
    const icon = query<HTMLElement>(trigger, '.map-layers-trigger-icon');
    const label = query<HTMLElement>(trigger, '.map-layers-trigger-label');

    // Glass surface matches sibling controls; Solid restores opaque alpha.
    const hasGlass = CSS.supports('backdrop-filter', 'blur(1px)');
    expect(toRgba(getComputedStyle(layersControl).backgroundColor)[3]).to.be.within(hasGlass ? 152 : 255, hasGlass ? 154 : 255);
    map.setAttribute('data-lr-surface', 'solid');
    expect(toRgba(getComputedStyle(layersControl).backgroundColor)[3]).to.equal(255);

    // Decorative icon and visible label on wide maps; label collapses on narrow maps while preserving aria-label.
    expect(getComputedStyle(icon).maskImage).to.contain('data:image/svg+xml');
    expect(getComputedStyle(label).display).not.to.equal('none');
    expect(label.getBoundingClientRect().width).to.be.greaterThan(0);
    expect(trigger.getAttribute('aria-label')).to.equal('Layers');
    expect(trigger.textContent).to.equal('Layers');

    wrapper.style.inlineSize = '320px';
    await waitUntil(() => getComputedStyle(label).display === 'none', 'label collapses below 30rem');
    expect(label.getBoundingClientRect().width).to.equal(0);
    expect(trigger.getAttribute('aria-label')).to.equal('Layers');
    expect(trigger.textContent).to.equal('Layers');
    map.style.setProperty('--lr-map-layers-trigger-label-display', 'inline');
    expect(getComputedStyle(label).display).not.to.equal('none');
    expect(label.getBoundingClientRect().width).to.be.greaterThan(0);
    map.style.setProperty('--lr-map-layers-trigger-icon-display', 'none');
    expect(getComputedStyle(icon).display).to.equal('none');

    // Popover mode keeps control button-sized while floating layers-panel above bottom-right trigger.
    wrapper.style.inlineSize = '600px';
    map.style.removeProperty('--lr-map-layers-trigger-label-display');
    map.style.removeProperty('--lr-map-layers-trigger-icon-display');
    const closedHeight = layersControl.getBoundingClientRect().height;
    map.style.setProperty('--lr-map-layers-panel-position', 'absolute');
    map.style.setProperty('--lr-map-layers-panel-bg', 'rgb(10, 20, 30)');
    map.style.setProperty('--lr-map-layers-panel-border', '2px solid rgb(40, 50, 60)');
    map.style.setProperty('--lr-map-layers-panel-shadow', '0px 4px 12px rgba(0, 0, 0, 0.25)');
    map.style.setProperty('--lr-map-layers-panel-backdrop-filter', 'blur(4px)');
    trigger.click();
    const panel = query<HTMLElement>(root, '[part="layers-panel"]');
    expect(getComputedStyle(panel).position).to.equal('absolute');
    expect(getComputedStyle(panel).backgroundColor).to.equal('rgb(10, 20, 30)');
    expect(getComputedStyle(panel).borderTopWidth).to.equal('2px');
    expect(getComputedStyle(panel).backdropFilter).to.contain('blur(');
    expect(Math.abs(layersControl.getBoundingClientRect().height - closedHeight)).to.be.below(1);
    expect(panel.getBoundingClientRect().bottom).to.be.at.most(trigger.getBoundingClientRect().top);

    // Per-corner direction tokens orient corners independently.
    map.style.setProperty('--lr-map-controls-bottom-right-direction', 'row');
    map.style.setProperty('--lr-map-controls-top-left-direction', 'row-reverse');
    expect(getComputedStyle(query(root, '.maplibregl-ctrl-bottom-right')).flexDirection).to.equal('row');
    expect(getComputedStyle(query(root, '.maplibregl-ctrl-top-left')).flexDirection).to.equal('row-reverse');
    expect(getComputedStyle(query(root, '.maplibregl-ctrl-bottom-left')).flexDirection).to.equal('column');
  });

  it('defaults initialization-navigation placeholder height to 3 stacked buttons plus group gaps', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size:360px;block-size:280px"></div>`);
    const map = document.createElement('lr-map') as LyraMap;
    map.style.cssText = 'inline-size:100%;block-size:100%;--lr-map-control-size:40px';
    map.initialization = 'interaction';
    map.engine = 'maplibre';
    map.mapStyle = LYRA_MAP_EMPTY_STYLE;
    map.controls = { navigation: true, geolocate: true, scale: true, attribution: false };
    (map as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({ Map: ChromeTokensMap });
    wrapper.append(map);
    await map.updateComplete;
    await waitUntil(() => map.shadowRoot?.querySelector('[part~="initialization-navigation"]') !== null);

    const root = map.shadowRoot!;
    const navPlaceholder = query<HTMLElement>(root, '[part~="initialization-navigation"]');
    const geoPlaceholder = query<HTMLElement>(root, '[part~="initialization-geolocate"]');
    const scalePlaceholder = query<HTMLElement>(root, '[part~="initialization-scale"]');
    expect(navPlaceholder.getBoundingClientRect().height).to.be.closeTo(120, 0.5);
    expect(geoPlaceholder.getBoundingClientRect().height).to.be.closeTo(40, 0.5);

    map.style.setProperty('--lr-map-control-group-gap', '6px');
    expect(navPlaceholder.getBoundingClientRect().height).to.be.closeTo(132, 0.5);

    map.style.setProperty('--lr-map-navigation-margin', '10px');
    map.style.setProperty('--lr-map-geolocate-display', 'none');
    map.style.setProperty('--lr-map-scale-margin', '14px');
    expect(getComputedStyle(navPlaceholder).marginTop).to.equal('10px');
    expect(getComputedStyle(geoPlaceholder).display).to.equal('none');
    expect(getComputedStyle(scalePlaceholder).marginTop).to.equal('14px');
  });

  it('supports separated-pill navigation group tokens and per-control margin/visibility tokens', async () => {
    const { map, root } = await mountChrome();
    const nav = query<HTMLElement>(root, '[part~="navigation"]');
    const geo = query<HTMLElement>(root, '[part~="geolocate-control"]');
    const scale = query<HTMLElement>(root, '[part~="scale"]');
    const buttons = [...nav.querySelectorAll<HTMLButtonElement>('button')];

    map.style.setProperty('--lr-map-control-group-gap', '6px');
    map.style.setProperty('--lr-map-control-group-bg', 'transparent');
    map.style.setProperty('--lr-map-control-group-border', 'none');
    map.style.setProperty('--lr-map-control-group-shadow', 'none');
    map.style.setProperty('--lr-map-control-button-bg', 'rgb(240, 244, 248)');
    map.style.setProperty('--lr-map-control-button-border', '1px solid rgb(100, 110, 120)');
    map.style.setProperty('--lr-map-control-button-shadow', '0px 2px 4px rgba(0, 0, 0, 0.2)');
    map.style.setProperty('--lr-map-control-button-radius', '9999px');
    map.style.setProperty('--lr-map-control-button-first-radius', '9999px');
    map.style.setProperty('--lr-map-control-button-last-radius', '9999px');

    expect(getComputedStyle(nav).gap).to.equal('6px');
    expect(toRgba(getComputedStyle(nav).backgroundColor)[3]).to.equal(0);
    expect(getComputedStyle(nav).boxShadow).to.equal('none');
    for (const button of buttons) {
      expect(getComputedStyle(button).backgroundColor).to.equal('rgb(240, 244, 248)');
      expect(getComputedStyle(button).borderTopWidth).to.equal('1px');
      expect(getComputedStyle(button).borderTopColor).to.equal('rgb(100, 110, 120)');
      expect(getComputedStyle(button).boxShadow).not.to.equal('none');
      expect(getComputedStyle(button).borderTopLeftRadius).to.equal('9999px');
      expect(getComputedStyle(button).borderBottomRightRadius).to.equal('9999px');
    }

    // Per-control margin, visibility, and scale min-inline-size tokens.
    map.style.setProperty('--lr-map-navigation-margin', '12px');
    map.style.setProperty('--lr-map-geolocate-margin', '16px');
    map.style.setProperty('--lr-map-scale-margin', '18px');
    map.style.setProperty('--lr-map-scale-min-inline-size', '110px');
    expect(getComputedStyle(nav).marginTop).to.equal('12px');
    expect(getComputedStyle(geo).marginTop).to.equal('16px');
    expect(getComputedStyle(scale).marginTop).to.equal('18px');
    expect(scale.getBoundingClientRect().width).to.be.at.least(109.5);

    map.style.setProperty('--lr-map-geolocate-display', 'none');
    map.style.setProperty('--lr-map-scale-display', 'none');
    expect(getComputedStyle(geo).display).to.equal('none');
    expect(getComputedStyle(scale).display).to.equal('none');
  });

  it('themes attribution colors, popover max-inline-size, and inline-expanding compact attribution pill', async () => {
    const { map, root } = await mountChrome();
    const attrib = query<HTMLDetailsElement>(root, '.maplibregl-ctrl-attrib');
    const toggle = query<HTMLElement>(attrib, '.maplibregl-ctrl-attrib-button');
    const inner = query<HTMLElement>(attrib, '.maplibregl-ctrl-attrib-inner');
    const link = query<HTMLAnchorElement>(inner, 'a');

    map.style.setProperty('--lr-map-attribution-color', 'rgb(11, 22, 33)');
    map.style.setProperty('--lr-map-attribution-link-color', 'rgb(44, 55, 66)');
    map.style.setProperty('--lr-map-attribution-toggle-size', '32px');
    map.style.setProperty('--lr-map-attribution-compact-display', 'inline-flex');
    map.style.setProperty('--lr-map-attribution-compact-gap', '6px');
    map.style.setProperty('--lr-map-attribution-compact-padding', '0');
    map.style.setProperty('--lr-map-attribution-compact-padding-inline-end', '0');
    map.style.setProperty('--lr-map-attribution-expanded-padding', '0 4px 0 10px');
    map.style.setProperty('--lr-map-attribution-expanded-padding-inline-end', '4px');
    map.style.setProperty('--lr-map-attribution-toggle-position', 'static');
    map.style.setProperty('--lr-map-attribution-toggle-order', '1');
    map.style.setProperty('--lr-map-attribution-popover-max-inline-size', '180px');
    map.style.setProperty('--lr-map-attribution-content-white-space', 'nowrap');

    expect(getComputedStyle(attrib).color).to.equal('rgb(11, 22, 33)');
    expect(getComputedStyle(link).color).to.equal('rgb(44, 55, 66)');

    // Collapsed pill is square at toggle-size x toggle-size.
    const collapsedRect = attrib.getBoundingClientRect();
    expect(collapsedRect.width).to.be.closeTo(32, 0.5);
    expect(collapsedRect.height).to.be.closeTo(32, 0.5);

    // Expanding shows credits inline ahead of the toggle (and mirrors in RTL).
    attrib.open = true;
    attrib.classList.add('maplibregl-compact-show');
    expect(getComputedStyle(inner).maxInlineSize).to.equal('180px');
    expect(getComputedStyle(inner).whiteSpace).to.equal('nowrap');
    expect(attrib.getBoundingClientRect().width).to.be.greaterThan(collapsedRect.width + 20);
    expect(inner.getBoundingClientRect().right).to.be.at.most(toggle.getBoundingClientRect().left + 1);

    map.dir = 'rtl';
    await map.updateComplete;
    expect(inner.getBoundingClientRect().left).to.be.at.least(toggle.getBoundingClientRect().right - 1);
  });

  it('turns the credits into a round button that opens as a panel, and the scale into centred text, with tokens only', async () => {
    const { map, root } = await mountChrome();
    const attrib = query<HTMLDetailsElement>(root, '.maplibregl-ctrl-attrib');
    const toggle = query<HTMLElement>(attrib, '.maplibregl-ctrl-attrib-button');
    const inner = query<HTMLElement>(attrib, '.maplibregl-ctrl-attrib-inner');
    inner.textContent = 'Survey credits and a long list of data providers. '.repeat(4);
    const tokens = {
      '--lr-map-attribution-toggle-size': '36px', '--lr-map-attribution-radius': '18px', '--lr-map-attribution-compact-padding': '0',
      '--lr-map-attribution-expanded-padding': '4px 8px', '--lr-map-attribution-max-inline-size': '240px',
      '--lr-map-scale-bar-display': 'none', '--lr-map-scale-min-inline-size': '110px',
    };
    for (const [name, value] of Object.entries(tokens)) map.style.setProperty(name, value);

    for (const dir of ['ltr', 'rtl']) {
      map.dir = dir;
      attrib.open = false;
      attrib.classList.remove('maplibregl-compact-show');
      const closed = attrib.getBoundingClientRect();
      expect([closed.width, closed.height, getComputedStyle(attrib).borderTopLeftRadius], dir).to.deep.equal([36, 36, '18px']);

      attrib.open = true;
      attrib.classList.add('maplibregl-compact-show');
      const [panel, button, credits, frame] = [attrib, toggle, inner, map].map(el => el.getBoundingClientRect());
      expect(panel!.width).to.be.within(200, 240);
      expect(panel!.height).to.be.greaterThan(60);
      expect(Math.abs(panel!.bottom - closed.bottom), 'the panel grows from the corner').to.be.below(1);
      expect(Math.abs(dir === 'ltr' ? panel!.right - closed.right : panel!.left - closed.left)).to.be.below(1);
      expect(dir === 'ltr' ? credits!.right <= button!.left + 0.5 : credits!.left >= button!.right - 0.5, 'credits beside the button').to.equal(true);
      expect(panel!.left >= frame!.left && panel!.right <= frame!.right && panel!.top >= frame!.top).to.equal(true);
    }

    const scale = query<HTMLElement>(root, '[part~="scale"]');
    expect(getComputedStyle(scale, '::after').display).to.equal('none');
    const range = document.createRange();
    range.selectNodeContents(scale);
    const [label, pill] = [range, scale].map(item => item.getBoundingClientRect());
    expect((label!.left + label!.right) / 2).to.be.closeTo((pill!.left + pill!.right) / 2, 1);
    expect((label!.top + label!.bottom) / 2).to.be.closeTo((pill!.top + pill!.bottom) / 2, 1);
  });

  it('applies legendTitle, tabular-nums, legend-toggle-inline-size, multi-card legend-stack, and legendAvoidElements', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="position:relative;inline-size:480px;block-size:360px">
        <div id="external-rail" style="position:absolute;inset-block-end:0;inset-inline-start:0;inline-size:100%;block-size:64px"></div>
        <lr-map engine="maplibre" legend-collapsible legend-interactive legend-title="Air quality" style="inline-size:100%;block-size:100%"></lr-map>
      </div>
    `);
    const map = query<LyraMap>(wrapper, 'lr-map');
    const rail = query<HTMLElement>(wrapper, '#external-rail');
    map.legend = [
      { color: '#16a34a', label: '0–50 Good', value: 'good', pattern: 'solid' },
      { color: '#dc2626', label: '150+ Poor', pattern: 'diagonal' },
    ];
    await map.updateComplete;
    const root = map.shadowRoot!;

    // Without legend-before/legend-after, [part="legend"] stays directly inside [part="base"].
    expect(root.querySelector('[part="legend-stack"]') === null).to.equal(true);
    const legend = query<HTMLElement>(root, '[part="legend"]');
    const disclosure = query<HTMLButtonElement>(root, '[part="legend-disclosure"]');
    expect(legend.getAttribute('aria-label')).to.equal('Air quality');
    expect(disclosure.textContent!.trim()).to.equal('Air quality');

    // Whitespace-only legendTitle falls back to localized mapLegend (and strings override).
    map.legendTitle = '   ';
    map.strings = { mapLegend: 'Custom fallback' };
    await map.updateComplete;
    expect(legend.getAttribute('aria-label')).to.equal('Custom fallback');
    expect(disclosure.textContent!.trim()).to.equal('Custom fallback');

    // Discrete legend rows and legend-toggle buttons consume --lr-map-tabular-nums and inline-size token.
    const toggle = query<HTMLButtonElement>(root, 'button[part~="legend-toggle"]');
    const inertRow = [...root.querySelectorAll<HTMLElement>('.legend-row')][1]!;
    expect(getComputedStyle(inertRow).fontVariantNumeric).to.equal('tabular-nums');
    expect(getComputedStyle(toggle).fontVariantNumeric).to.equal('tabular-nums');
    map.style.setProperty('--lr-map-tabular-nums', 'lining-nums');
    map.style.setProperty('--lr-map-legend-toggle-inline-size', '180px');
    expect(getComputedStyle(inertRow).fontVariantNumeric).to.equal('lining-nums');
    expect(getComputedStyle(toggle).fontVariantNumeric).to.equal('lining-nums');
    expect(toggle.getBoundingClientRect().width).to.be.closeTo(180, 0.5);

    // Multi-card stacking via legend-before / legend-after slots renders [part="legend-stack"].
    const beforeCard = document.createElement('div');
    beforeCard.slot = 'legend-before';
    beforeCard.textContent = 'Summary card';
    beforeCard.style.cssText = 'block-size:28px;background:white';
    const afterCard = document.createElement('div');
    afterCard.slot = 'legend-after';
    afterCard.textContent = 'Notes card';
    afterCard.style.cssText = 'block-size:24px;background:white';
    map.append(beforeCard, afterCard);
    await waitUntil(() => root.querySelector('[part="legend-stack"]') !== null);
    await map.updateComplete;

    const stack = query<HTMLElement>(root, '[part="legend-stack"]');
    map.style.setProperty('--lr-map-legend-stack-gap', '10px');
    expect(getComputedStyle(stack).pointerEvents).to.equal('none');
    expect(getComputedStyle(query(root, '[part="legend"]')).pointerEvents).to.equal('auto');
    expect(beforeCard.getBoundingClientRect().bottom).to.be.at.most(query(root, '[part="legend"]').getBoundingClientRect().top + 0.5);
    expect(query(root, '[part="legend"]').getBoundingClientRect().bottom).to.be.at.most(afterCard.getBoundingClientRect().top + 0.5);

    // External obstacle clearance with both DOM Elements and plain viewport rects.
    const mapBox = map.getBoundingClientRect();
    const unblockedBottom = stack.getBoundingClientRect().bottom;
    map.legendAvoidElements = [rail];
    await map.updateComplete;
    await waitUntil(() => stack.getBoundingClientRect().bottom <= rail.getBoundingClientRect().top + 0.5,
      'legend stack clears external rail element');
    expect(unblockedBottom - stack.getBoundingClientRect().bottom).to.be.greaterThan(50);

    // Also accepts plain viewport rectangles (left/top/width/height or top/right/bottom/left) even
    // under legendClearance="none", while safely ignoring malformed or throwing rect entries.
    map.legendClearance = 'none';
    const throwingRect = {
      get top(): number { throw new Error('bad getter'); },
      left: 0,
      right: 100,
      bottom: 100,
    };
    map.legendAvoidElements = [
      null as unknown as Element,
      { width: 0, height: 0 } as unknown as Element,
      throwingRect as unknown as Element,
      { left: mapBox.left, top: mapBox.bottom - 90, width: mapBox.width, height: 90 },
    ];
    await map.updateComplete;
    await waitUntil(() => stack.getBoundingClientRect().bottom <= mapBox.bottom - 90 + 0.5,
      'legend clears plain rect obstacle');

    map.legendAvoidElements = [
      { left: mapBox.left, right: mapBox.right, top: mapBox.bottom - 110, bottom: mapBox.bottom },
    ];
    await map.updateComplete;
    await waitUntil(() => stack.getBoundingClientRect().bottom <= mapBox.bottom - 110 + 0.5,
      'legend clears top/right/bottom/left rect obstacle');

    // Clearing legendAvoidElements restores normal inset.
    map.legendAvoidElements = [];
    await map.updateComplete;
    await waitUntil(() => Math.abs(stack.getBoundingClientRect().bottom - unblockedBottom) < 2,
      'clearing legendAvoidElements restores baseline placement');

    // Removing stacked cards returns directly to [part="legend"] without wrapper.
    beforeCard.remove();
    afterCard.remove();
    await waitUntil(() => root.querySelector('[part="legend-stack"]') === null);
  });
});

it('stacks slotted sibling cards on their own while the map has no legend', async () => {
  const map = await fixture<LyraMap>(html`<lr-map style="inline-size:320px;block-size:240px"><div slot="legend-before">Summary card</div></lr-map>`);
  const root = map.shadowRoot!;
  await waitUntil(() => root.querySelector('[part="legend-stack"]') !== null, 'the sibling card is stacked');
  expect(root.querySelector('[part="legend"]') === null).to.equal(true);
  expect(query(root, '[part="legend-stack"]').contains(root.querySelector('slot[name="legend-before"]'))).to.equal(true);
});
