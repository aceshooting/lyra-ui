import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { ChromeControlMap, installMapTestEnv } from '../../../../test/map-test-harness.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { LyraMap, LYRA_MAP_EMPTY_STYLE, type LyraMapLegendPlacement } from '../../lr-map.js';
void LyraMap;

class ChromeMap extends ChromeControlMap {
  static override includeZoomOut = false;
}
let restoreEnv: (() => void) | undefined;

function query<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Missing fixture ${selector}`);
  return element;
}
async function mount(direction: 'ltr' | 'rtl' = 'ltr', configure: (element: LyraMap) => void = () => undefined) {
  const wrapper = await fixture<HTMLElement>(html`<section style="inline-size:480px"></section>`);
  const element = document.createElement('lr-map') as LyraMap;
  element.style.cssText = 'inline-size:100%;block-size:400px;--lr-transition-fast:0ms;--lr-transition-interactive:none';
  element.dataset['lrSurface'] = 'solid';
  element.dir = direction; element.locale = 'en'; element.engine = 'maplibre';
  element.initialization = 'eager'; element.mapStyle = LYRA_MAP_EMPTY_STYLE;
  element.controls = { attribution: false };
  element.legend = [{ color: '#ff0000', label: 'Alpha', pattern: 'solid' }, { color: '#0000ff', label: 'Beta', pattern: 'solid' }];
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({ Map: ChromeMap });
  configure(element);
  wrapper.append(element);
  await waitUntil(() => element.map !== undefined);
  await element.updateComplete;
  const root = element.shadowRoot!;
  await waitUntil(() => root.querySelector('[part~="zoom-in"]') !== null && root.querySelector('[part="legend"]') !== null);
  const base = query(root, '[part="base"]');
  await waitUntil(() => base.style.getPropertyValue('--_lr-map-controls-bottom') !== '', 'control rows measured');
  return { element, root, base };
}
const px = (value: string): number => Number.parseFloat(value);
/** Mixed fills compute as `color(srgb …)` in some engines; compare them as 8-bit rgb. */
const rgb = (value: string): string => {
  const match = /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)\)/.exec(value);
  return match ? `rgb(${match.slice(1, 4).map(channel => Math.round(Number(channel) * 255)).join(', ')})` : value;
};
const frame = (): Promise<void> => new Promise(resolve => requestAnimationFrame(() => { resolve(); }));

describe('lr-map layout tokens', () => {
  beforeEach(async () => {
    ChromeMap.initialReady = true;
    restoreEnv = installMapTestEnv();
    await resetMouse();
  });
  afterEach(async () => {
    await resetMouse();
    fixtureCleanup();
    restoreEnv?.();
    restoreEnv = undefined;
  });

  it('resolves size, colour and spacing overrides on individual controls and legend groups', async () => {
    const { element, root } = await mount('ltr', el => {
      el.legend = [{ color: '#ff0000', label: 'Alpha', group: 'One' }];
    });
    const style = document.createElement('style');
    style.textContent = `
      lr-map::part(zoom-in) { --lr-map-control-size: 24px; }
      lr-map::part(compass) { --lr-map-control-pressed-color: rgb(7, 8, 9); }
      lr-map::part(attribution-toggle) {
        --lr-map-attribution-toggle-size: 49px;
        --lr-map-attribution-toggle-icon-size: 21px;
        --lr-map-control-color: rgb(10, 11, 12);
      }
      lr-map::part(legend-group) { --lr-map-legend-gap: 13px; --lr-map-legend-row-gap: 17px; }
    `;
    element.before(style);
    const zoom = query(root, '[part~="zoom-in"]');
    const compass = query(root, '[part~="compass"]');
    const toggle = query(root, '[part~="attribution-toggle"]');
    compass.setAttribute('aria-pressed', 'true');
    expect(getComputedStyle(zoom).minInlineSize).to.equal('24px');
    expect(getComputedStyle(compass).color).to.equal('rgb(7, 8, 9)');
    expect(getComputedStyle(toggle).inlineSize).to.equal('49px');
    expect(getComputedStyle(toggle, '::before').inlineSize).to.equal('21px');
    expect(getComputedStyle(toggle).color).to.equal('rgb(10, 11, 12)');
    expect(getComputedStyle(query(root, '[part="legend-group"]')).rowGap).to.equal('13px');
    expect(getComputedStyle(query(root, '.legend-section-list')).rowGap).to.equal('17px');
  });

  it('restyles every native control from one host token set and restores the defaults when unset', async () => {
    const { element, root } = await mount();
    const zoomIn = query(root, '[part~="zoom-in"]'), compass = query(root, '[part~="compass"]'), geolocate = query(root, '.maplibregl-ctrl-geolocate');
    const group = query(root, '[part~="navigation"]'), toggle = query(root, '[part~="attribution-toggle"]'), attribution = query(root, '[part~="attribution"]');
    const snapshot = () => [zoomIn, compass, geolocate, toggle].map(node => getComputedStyle(node).blockSize)
      .concat([getComputedStyle(group).borderTopLeftRadius, getComputedStyle(group).boxShadow, getComputedStyle(group).backgroundColor,
        getComputedStyle(group).borderTopColor, getComputedStyle(group).color, getComputedStyle(toggle).borderTopLeftRadius,
        getComputedStyle(attribution).borderTopLeftRadius, getComputedStyle(attribution).borderTopStyle, getComputedStyle(group).marginTop]);
    const defaults = snapshot();
    const tokens: Record<string, string> = {
      '--lr-map-control-size': '44px', '--lr-map-control-radius': '22px', '--lr-map-control-border': '2px solid rgb(9, 8, 7)',
      '--lr-map-control-shadow': 'rgb(1, 1, 1) 0px 0px 3px 0px', '--lr-map-control-bg': 'rgb(10, 20, 30)', '--lr-map-control-color': 'rgb(40, 50, 60)',
      '--lr-map-control-gap': '7px', '--lr-map-attribution-radius': '3px', '--lr-map-attribution-border': '1px dashed rgb(2, 2, 2)',
    };
    for (const [name, value] of Object.entries(tokens)) element.style.setProperty(name, value);
    for (const node of [zoomIn, compass, geolocate, toggle]) expect(getComputedStyle(node).blockSize).to.equal('44px');
    expect(getComputedStyle(zoomIn).inlineSize).to.equal('44px');
    const painted = getComputedStyle(group);
    expect([painted.borderTopLeftRadius, painted.boxShadow, rgb(painted.backgroundColor), painted.borderTopColor, painted.borderTopWidth, painted.color, painted.marginTop])
      .to.deep.equal(['22px', 'rgb(1, 1, 1) 0px 0px 3px 0px', 'rgb(10, 20, 30)', 'rgb(9, 8, 7)', '2px', 'rgb(40, 50, 60)', '7px']);
    expect(getComputedStyle(toggle).borderTopLeftRadius).to.equal('22px');
    expect([getComputedStyle(attribution).borderTopLeftRadius, getComputedStyle(attribution).borderTopStyle]).to.deep.equal(['3px', 'dashed']);
    for (const name of Object.keys(tokens)) element.style.removeProperty(name);
    expect(snapshot()).to.deep.equal(defaults);
  });

  it('applies the control size, shape and color tokens to initialization outlines', async () => {
    const host = await fixture<LyraMap>(html`<lr-map engine="maplibre" initialization="interaction" data-lr-surface="solid" .mapStyle=${LYRA_MAP_EMPTY_STYLE}
      .controls=${{ navigation: true, geolocate: true, attribution: false }} style="inline-size:480px;block-size:300px"></lr-map>`);
    await waitUntil(() => host.shadowRoot!.querySelector('[part~="initialization-geolocate"]') !== null);
    const navOutline = query(host.shadowRoot!, '[part~="initialization-navigation"]');
    const geoOutline = query(host.shadowRoot!, '[part~="initialization-geolocate"]');
    const beforeNav = getComputedStyle(navOutline).blockSize;
    const beforeGeo = getComputedStyle(geoOutline).blockSize;
    for (const [name, value] of [['--lr-map-control-size', '50px'], ['--lr-map-control-radius', '6px'], ['--lr-map-control-border', '3px solid rgb(5, 5, 5)'],
      ['--lr-map-control-bg', 'rgb(11, 22, 33)'], ['--lr-map-control-shadow', 'rgb(2, 2, 2) 0px 0px 1px 0px'], ['--lr-map-control-color', 'rgb(1, 2, 3)'],
      ['--lr-map-controls-inset-inline-start', '30px']]) host.style.setProperty(name!, value!);
    const navStyle = getComputedStyle(navOutline);
    const geoStyle = getComputedStyle(geoOutline);
    expect([navStyle.blockSize, navStyle.inlineSize, navStyle.borderTopLeftRadius, navStyle.borderTopWidth, rgb(navStyle.backgroundColor), navStyle.boxShadow, navStyle.color])
      .to.deep.equal(['150px', '50px', '6px', '3px', 'rgb(11, 22, 33)', 'rgb(2, 2, 2) 0px 0px 1px 0px', 'rgb(1, 2, 3)']);
    expect([geoStyle.blockSize, geoStyle.inlineSize]).to.deep.equal(['50px', '50px']);
    expect(getComputedStyle(query(host.shadowRoot!, '[part~="initialization-controls"]')).paddingInlineStart).to.equal('30px');
    host.style.removeProperty('--lr-map-control-size');
    expect(getComputedStyle(navOutline).blockSize).to.equal(beforeNav);
    expect(getComputedStyle(geoOutline).blockSize).to.equal(beforeGeo);
  });

  it('paints hover and pressed fills from the control pointer tokens in every state', async () => {
    const { element, root } = await mount();
    element.style.setProperty('--lr-map-control-hover-bg', 'rgb(1, 2, 3)');
    element.style.setProperty('--lr-map-control-active-bg', 'rgb(4, 5, 6)');
    const zoomIn = query(root, '[part~="zoom-in"]'), compass = query(root, '[part~="compass"]');
    compass.setAttribute('aria-pressed', 'true');
    for (const button of [zoomIn, compass]) {
      await hoverUntilMatched(button, 'control never hovered');
      await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(1, 2, 3)', 'the hover token paints');
      await sendMouse({ type: 'down' });
      try {
        await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(4, 5, 6)', 'the pressed token paints');
      } finally { await sendMouse({ type: 'up' }); }
    }
    const toggle = query(root, '[part~="attribution-toggle"]');
    await hoverUntilMatched(toggle, 'attribution toggle never hovered');
    await waitUntil(() => getComputedStyle(toggle).backgroundColor === 'rgb(1, 2, 3)', 'the attribution toggle takes the hover token');
  });

  for (const direction of ['ltr', 'rtl'] as const) {
    it(`reserves authored control insets on the logical edges in ${direction}`, async () => {
      const { element, root, base } = await mount(direction, el => {
        el.legend = Array.from({ length: 40 }, (_, index) => ({ color: '#ff0000', label: `Row ${index}`, pattern: 'solid' as const }));
      });
      const scaleCorner = query(root, '.maplibregl-ctrl-bottom-left'), legend = query(root, '[part="legend"]');
      const hostBox = element.getBoundingClientRect();
      const startGap = (box: DOMRect) => direction === 'ltr' ? box.left - hostBox.left : hostBox.right - box.right;
      const before = { scale: startGap(scaleCorner.getBoundingClientRect()), legend: startGap(legend.getBoundingClientRect()), legendBottom: legend.getBoundingClientRect().bottom,
        legendHeight: legend.getBoundingClientRect().height };
      element.style.setProperty('--lr-map-controls-inset-inline-start', '30px');
      element.style.setProperty('--lr-map-controls-inset-block-end', '24px');
      element.style.setProperty('--lr-map-controls-inset-block-start', '10px');
      expect(startGap(scaleCorner.getBoundingClientRect()) - before.scale).to.be.closeTo(30, 0.5);
      expect(startGap(legend.getBoundingClientRect()) - before.legend).to.be.closeTo(30, 0.5);
      expect(before.legendBottom - legend.getBoundingClientRect().bottom).to.be.closeTo(24, 0.5);
      expect(before.legendHeight - legend.getBoundingClientRect().height, 'a full legend loses both block insets').to.be.closeTo(34, 0.5);
      expect(base.style.getPropertyValue('--_lr-map-controls-bottom')).not.to.equal('');
    });
  }

  for (const direction of ['ltr', 'rtl'] as const) {
    it(`anchors each legend placement to its logical edge in ${direction}`, async () => {
      const { element, root, base } = await mount(direction);
      element.style.setProperty('--lr-map-legend-inset-block', '20px');
      element.style.setProperty('--lr-map-legend-inset-inline', '16px');
      const legend = query(root, '[part="legend"]');
      const bottomRow = px(base.style.getPropertyValue('--_lr-map-controls-bottom'));
      const offsets = (): { start: number; end: number; top: number; bottom: number } => {
        const outer = base.getBoundingClientRect(), box = legend.getBoundingClientRect();
        const left = box.left - outer.left, right = outer.right - box.right;
        return { start: direction === 'ltr' ? left : right, end: direction === 'ltr' ? right : left, top: box.top - outer.top, bottom: outer.bottom - box.bottom };
      };
      const cases: [LyraMapLegendPlacement, (o: ReturnType<typeof offsets>) => void][] = [
        ['bottom-start', o => { expect([o.start, o.bottom - bottomRow]).to.deep.equal([16, 20]); }],
        ['bottom-end', o => { expect([o.end, o.bottom - bottomRow]).to.deep.equal([16, 20]); }],
        ['top-start', o => { expect([o.start, o.top]).to.deep.equal([16, 20]); }],
        ['top-end', o => { expect([o.end, o.top]).to.deep.equal([16, 20]); }],
        ['top', o => { expect(o.top).to.equal(20); expect(Math.abs(o.start - o.end)).to.be.below(1); }],
        ['bottom', o => { expect(o.bottom - bottomRow).to.equal(20); expect(Math.abs(o.start - o.end)).to.be.below(1); }],
        ['start', o => { expect(o.start).to.equal(16); expect(Math.abs(o.top - 20 - (o.bottom - 20 - bottomRow))).to.be.below(1); }],
        ['end', o => { expect(o.end).to.equal(16); expect(Math.abs(o.top - 20 - (o.bottom - 20 - bottomRow))).to.be.below(1); }],
      ];
      for (const [placement, check] of cases) {
        element.legendPlacement = placement;
        await element.updateComplete;
        expect(legend.dataset['placement']).to.equal(placement);
        expect(element.getAttribute('legend-placement'), 'reflects').to.equal(placement);
        const o = offsets();
        check({ start: Math.round(o.start), end: Math.round(o.end), top: Math.round(o.top), bottom: Math.round(o.bottom) });
      }
      element.legendPlacement = 'middle' as LyraMapLegendPlacement;
      await element.updateComplete;
      expect(legend.dataset['placement']).to.equal('bottom-start');
      expect([element.legendPlacement, element.getAttribute('legend-placement')]).to.deep.equal(['bottom-start', 'bottom-start']);
    });
  }

  it('aligns the legend in the reserved grid while pick controls are shown', async () => {
    const { element, root, base } = await mount('ltr', el => { el.pickMode = true; el.legendPlacement = 'top-end'; });
    await waitUntil(() => root.querySelector('[part="pick-controls"]') !== null);
    const legend = query(root, '[part="legend"]');
    const outer = base.getBoundingClientRect(), box = legend.getBoundingClientRect();
    expect(getComputedStyle(legend).position).to.equal('relative');
    expect([getComputedStyle(legend).alignSelf, getComputedStyle(legend).justifySelf]).to.deep.equal(['start', 'end']);
    expect(outer.right - box.right).to.be.below(outer.width / 4);
    for (const [placement, align, justify] of [['start', 'center', 'start'], ['bottom', 'end', 'center']] as const) {
      element.legendPlacement = placement; await element.updateComplete;
      expect([getComputedStyle(legend).alignSelf, getComputedStyle(legend).justifySelf]).to.deep.equal([align, justify]);
    }
  });

  it('reflects the legend typography and surface tokens and stacks slotted cards in the panel', async () => {
    const { element, root } = await mount('ltr', el => {
      for (const [slot, text] of [['legend', 'Second key'], ['legend', 'Third key'], ['legend-start', 'Header key']]) {
        const card = document.createElement('div'); card.slot = slot!; card.textContent = text!; card.style.blockSize = '30px'; el.append(card);
      }
    });
    const tokens: Record<string, string> = {
      '--lr-map-legend-font-size': '17px', '--lr-map-legend-gap': '9px', '--lr-map-legend-padding': '5px 6px', '--lr-map-legend-radius': '4px',
      '--lr-map-legend-bg': 'rgb(3, 4, 5)', '--lr-map-legend-shadow': 'rgb(0, 0, 0) 0px 1px 2px 0px', '--lr-map-legend-color': 'rgb(200, 201, 202)',
      '--lr-map-legend-swatch-size': '15px', '--lr-map-legend-columns': '2', '--lr-map-legend-max-inline-size': '300px', '--lr-map-legend-max-block-size': '250px',
    };
    for (const [name, value] of Object.entries(tokens)) element.style.setProperty(name, value);
    const legend = query(root, '[part="legend"]'), list = query(root, '.legend-list'), swatch = query(root, '[part="legend-swatch"]');
    const style = getComputedStyle(legend);
    expect([style.fontSize, style.rowGap, style.paddingTop, style.paddingLeft, style.borderTopLeftRadius, rgb(style.backgroundColor), style.boxShadow, style.color, style.maxInlineSize, style.maxBlockSize])
      .to.deep.equal(['17px', '9px', '5px', '6px', '4px', 'rgb(3, 4, 5)', 'rgb(0, 0, 0) 0px 1px 2px 0px', 'rgb(200, 201, 202)', '300px', '250px']);
    expect([getComputedStyle(swatch).inlineSize, getComputedStyle(list).rowGap]).to.deep.equal(['15px', '9px']);
    expect(getComputedStyle(list).gridTemplateColumns.split(' ').length).to.equal(2);
    await frame();
    const outer = legend.getBoundingClientRect();
    const cards = [...element.querySelectorAll<HTMLElement>('[slot]')].map(card => card.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    for (const [index, card] of cards.entries()) {
      expect(card.left >= outer.left && card.right <= outer.right, `card ${index} inside the panel`).to.equal(true);
      if (index) expect(card.top - cards[index - 1]!.bottom, `card ${index} stacks below the previous one`).to.be.at.least(9 - 0.5);
    }
  });

  for (const direction of ['ltr', 'rtl'] as const) {
    it(`scrolls a tall slotted anchor card inside anchor-body with the close action visible in ${direction}`, async () => {
      const { element, root } = await mount(direction, el => {
        const card = document.createElement('div'); card.slot = 'anchor';
        card.innerHTML = '<h3 style="margin:0">Header</h3><div style="block-size:900px">Details</div>';
        el.append(card); el.anchorClosable = true; el.anchorLngLat = [0, 0];
      });
      const panel = query(root, '[part="anchor"]'), body = query(root, '[part="anchor-body"]');
      await waitUntil(() => !panel.hidden && panel.style.left !== '' && getComputedStyle(panel).visibility !== 'hidden', 'anchor placed', { timeout: 4000 });
      const close = query(root, '[part="anchor-close"]');
      expect(body.scrollHeight > body.clientHeight, 'the body scrolls').to.equal(true);
      const panelBox = panel.getBoundingClientRect(), closeBox = close.getBoundingClientRect();
      expect(closeBox.bottom <= panelBox.bottom + 0.5 && closeBox.top >= panelBox.top, 'close action stays inside the panel').to.equal(true);
      body.scrollTop = body.scrollHeight;
      expect(close.getBoundingClientRect().top).to.be.closeTo(closeBox.top, 0.5);
      element.style.setProperty('--lr-map-anchor-close-reservation', '40px');
      expect(getComputedStyle(body).paddingInlineEnd).to.equal('40px');
      const header = query(element, 'h3').getBoundingClientRect(), bodyBox = body.getBoundingClientRect();
      const reserved = direction === 'ltr' ? bodyBox.right - header.right : header.left - bodyBox.left;
      expect(reserved).to.be.closeTo(40, 0.5);
    });
  }
  it('shapes a grouped control as one pill from the group radius, border and divider tokens', async () => {
    const { element, root } = await mount();
    const group = query(root, '[part~="navigation"]'), zoomIn = query(root, '[part~="zoom-in"]'), compass = query(root, '[part~="compass"]');
    const geolocate = query(root, '.maplibregl-ctrl-geolocate');
    const snapshot = () => [group, zoomIn, compass, geolocate].flatMap(node => {
      const style = getComputedStyle(node);
      return [style.borderTopLeftRadius, style.borderBottomRightRadius, style.borderTopWidth, style.borderTopStyle, style.borderTopColor];
    });
    const defaults = snapshot();
    expect(getComputedStyle(zoomIn).borderBottomLeftRadius, 'buttons follow the group radius by default').to.equal(getComputedStyle(group).borderTopLeftRadius);
    const tokens: Record<string, string> = {
      '--lr-map-control-group-radius': '20px', '--lr-map-control-group-border': '3px solid rgb(7, 7, 7)',
      '--lr-map-control-button-radius': '0px', '--lr-map-control-divider': '2px dashed rgb(1, 2, 3)',
    };
    for (const [name, value] of Object.entries(tokens)) element.style.setProperty(name, value);
    const groupStyle = getComputedStyle(group), first = getComputedStyle(zoomIn), last = getComputedStyle(compass);
    expect([groupStyle.borderTopLeftRadius, groupStyle.borderTopWidth, groupStyle.borderTopColor]).to.deep.equal(['20px', '3px', 'rgb(7, 7, 7)']);
    expect([first.borderTopLeftRadius, first.borderTopRightRadius, first.borderBottomLeftRadius, first.borderBottomRightRadius], 'outer corners only')
      .to.deep.equal(['20px', '20px', '0px', '0px']);
    expect([last.borderTopLeftRadius, last.borderBottomLeftRadius, last.borderBottomRightRadius]).to.deep.equal(['0px', '20px', '20px']);
    expect([last.borderTopWidth, last.borderTopStyle, last.borderTopColor], 'divider between buttons').to.deep.equal(['2px', 'dashed', 'rgb(1, 2, 3)']);
    expect(first.borderTopWidth, 'no divider above the first button').to.equal('0px');
    expect(getComputedStyle(geolocate).borderBottomRightRadius, 'a single-button group keeps all four corners').to.equal('20px');
    element.style.setProperty('--lr-map-control-radius', '6px');
    expect(getComputedStyle(group).borderTopLeftRadius, 'the group token wins over the shared radius').to.equal('20px');
    for (const name of [...Object.keys(tokens), '--lr-map-control-radius']) element.style.removeProperty(name);
    expect(snapshot()).to.deep.equal(defaults);
  });

  it('sets the preferred legend width in corner and centered placements while preserving its cap', async () => {
    const { element, root } = await mount();
    const legend = query(root, '[part="legend"]');
    element.style.setProperty('--lr-map-legend-inline-size', '160px');
    element.style.setProperty('--lr-map-legend-font-family', 'monospace');
    expect(getComputedStyle(legend).inlineSize).to.equal('160px');
    expect(getComputedStyle(legend).fontFamily).to.equal('monospace');
    element.legendPlacement = 'top';
    await element.updateComplete;
    expect(getComputedStyle(legend).inlineSize).to.equal('160px');
    element.style.setProperty('--lr-map-legend-max-inline-size', '120px');
    expect(getComputedStyle(legend).inlineSize).to.equal('120px');
  });

  it('themes the scale height, font and shadow', async () => {
    const { element, root } = await mount();
    element.style.setProperty('--lr-map-scale-block-size', '46px');
    element.style.setProperty('--lr-map-scale-font-family', 'monospace');
    element.style.setProperty('--lr-map-scale-shadow', '0 1px 2px rgb(1, 2, 3)');
    const style = getComputedStyle(query(root, '[part~="scale"]'));
    expect(style.blockSize).to.equal('46px');
    expect(style.fontFamily).to.equal('monospace');
    expect(style.boxShadow).to.equal('rgb(1, 2, 3) 0px 1px 2px 0px');
  });

  it('styles the scale pill from its own tokens and restores the defaults when unset', async () => {
    const { element, root } = await mount();
    const scale = query(root, '.maplibregl-ctrl-scale');
    const snapshot = () => {
      const style = getComputedStyle(scale);
      return [rgb(style.backgroundColor), style.borderTopLeftRadius, style.borderTopStyle, style.paddingTop, style.paddingBottom, style.paddingLeft, style.fontSize, style.color];
    };
    const defaults = snapshot();
    expect(defaults.slice(1, 3), 'square and borderless by default').to.deep.equal(['0px', 'none']);
    const tokens: Record<string, string> = {
      '--lr-map-scale-bg': 'rgb(10, 20, 30)', '--lr-map-scale-radius': '999px', '--lr-map-scale-border': '1px solid rgb(4, 4, 4)',
      '--lr-map-scale-padding-block': '3px', '--lr-map-scale-padding-inline': '9px', '--lr-map-scale-font-size': '15px', '--lr-map-scale-color': 'rgb(40, 50, 60)',
    };
    for (const [name, value] of Object.entries(tokens)) element.style.setProperty(name, value);
    const style = getComputedStyle(scale), bar = px(getComputedStyle(scale, '::after').blockSize);
    expect([rgb(style.backgroundColor), style.borderTopLeftRadius, style.borderTopStyle, style.borderTopColor, style.paddingTop, style.paddingLeft, style.fontSize, style.color])
      .to.deep.equal(['rgb(10, 20, 30)', '999px', 'solid', 'rgb(4, 4, 4)', '3px', '9px', '15px', 'rgb(40, 50, 60)']);
    // The ruler sits in flow below the label, so it adds exactly its own height to the pill
    // whatever the padding token, and hiding it gives that room back.
    const withBar = scale.getBoundingClientRect().height;
    element.style.setProperty('--lr-map-scale-bar-display', 'none');
    expect(withBar - scale.getBoundingClientRect().height, 'the block end still reserves the bar').to.be.closeTo(bar, 0.5);
    element.style.removeProperty('--lr-map-scale-bar-display');
    element.style.setProperty('--lr-map-control-bg', 'rgb(1, 1, 1)');
    expect(rgb(getComputedStyle(scale).backgroundColor), 'the scale token wins over the shared control fill').to.equal('rgb(10, 20, 30)');
    for (const name of [...Object.keys(tokens), '--lr-map-control-bg']) element.style.removeProperty(name);
    expect(snapshot()).to.deep.equal(defaults);
  });

  it('spaces legend rows from the row-gap token without moving sections or slotted cards', async () => {
    const { element, root } = await mount('ltr', el => {
      el.legend = [{ color: '#ff0000', label: 'Alpha', pattern: 'solid', group: 'One' }, { color: '#0000ff', label: 'Beta', pattern: 'solid', group: 'One' },
        { color: '#00ff00', label: 'Gamma', pattern: 'solid', group: 'Two' }];
    });
    const legend = query(root, '[part="legend"]'), group = query(root, '[part="legend-group"]'), list = query(root, '.legend-section-list');
    const before = [getComputedStyle(list).rowGap, getComputedStyle(group).rowGap, getComputedStyle(legend).rowGap];
    expect(before).to.deep.equal(['4px', '4px', '4px']);
    element.style.setProperty('--lr-map-legend-row-gap', '1px');
    await frame();
    const rows = [...list.querySelectorAll<HTMLElement>('.legend-row')].map(row => row.getBoundingClientRect());
    expect(rows[1]!.top - rows[0]!.bottom).to.be.closeTo(1, 0.5);
    expect([getComputedStyle(group).rowGap, getComputedStyle(legend).rowGap], 'heading and panel gaps keep --lr-map-legend-gap').to.deep.equal(['4px', '4px']);
    element.style.setProperty('--lr-map-legend-gap', '9px');
    expect(getComputedStyle(list).rowGap, 'the row gap token wins').to.equal('1px');
    element.style.removeProperty('--lr-map-legend-row-gap');
    expect(getComputedStyle(list).rowGap, 'unset, rows follow --lr-map-legend-gap').to.equal('9px');
  });

  for (const direction of ['ltr', 'rtl'] as const) {
    it(`lets a filled anchor card own its scrolling and reserve the close room on its header in ${direction}`, async () => {
      const { element, root } = await mount(direction, el => {
        const card = document.createElement('div'); card.slot = 'anchor';
        card.style.cssText = 'display:flex;flex-direction:column;min-block-size:0';
        card.innerHTML = '<h3 style="margin:0;padding-inline-end:var(--lr-map-anchor-close-reservation)">Header</h3><div class="details" style="flex:1 1 auto;min-block-size:0;overflow:auto"><div style="block-size:900px">Details</div></div>';
        el.append(card); el.anchorClosable = true; el.anchorFill = true; el.anchorLngLat = [0, 0];
        el.style.setProperty('--lr-map-anchor-close-reservation', '40px');
      });
      expect(element.hasAttribute('anchor-fill'), 'reflects').to.equal(true);
      const panel = query(root, '[part="anchor"]'), body = query(root, '[part="anchor-body"]');
      await waitUntil(() => !panel.hidden && panel.style.left !== '' && getComputedStyle(panel).visibility !== 'hidden', 'anchor placed', { timeout: 4000 });
      const details = query(element, '.details'), header = query(element, 'h3');
      expect(body.scrollHeight - body.clientHeight, 'the body does not scroll').to.be.at.most(1);
      expect(details.scrollHeight > details.clientHeight, 'the card details scroll').to.equal(true);
      expect(getComputedStyle(body).paddingInlineEnd, 'the body edge carries no reservation').to.equal('0px');
      const bodyBox = body.getBoundingClientRect(), detailsBox = details.getBoundingClientRect(), headerBox = header.getBoundingClientRect();
      expect(detailsBox.bottom).to.be.at.most(bodyBox.bottom + 0.5);
      const detailsEnd = direction === 'ltr' ? bodyBox.right - detailsBox.right : detailsBox.left - bodyBox.left;
      expect(detailsEnd, 'details reach the body edge').to.be.closeTo(0, 0.5);
      expect(getComputedStyle(header).paddingInlineEnd, 'the header reads the reservation').to.equal('40px');
      expect(headerBox.height).to.be.above(0);
      element.anchorFill = false; await element.updateComplete;
      expect([getComputedStyle(body).overflowY, getComputedStyle(body).paddingInlineEnd], 'unset restores the scrolling body').to.deep.equal(['auto', '40px']);
    });
  }
  for (const direction of ['ltr', 'rtl'] as const) {
    it(`clears only its own column's control corners with legend-clearance="corner" in ${direction}`, async () => {
      const { element, root, base } = await mount(direction);
      const legend = query(root, '[part="legend"]');
      const fromBottom = () => Math.round(base.getBoundingClientRect().bottom - legend.getBoundingClientRect().bottom);
      // Both corners of the row stretch to the taller one, so measure what each corner renders.
      const span = (selector: string) => {
        const boxes = [...query(root, selector).children].map(child => {
          const box = child.getBoundingClientRect(), style = getComputedStyle(child);
          return [box.top - px(style.marginTop), box.bottom + px(style.marginBottom)] as const;
        });
        return Math.round(Math.max(...boxes.map(b => b[1])) - Math.min(...boxes.map(b => b[0])));
      };
      const startSpan = span('.maplibregl-ctrl-bottom-left'), endSpan = span('.maplibregl-ctrl-bottom-right');
      expect(endSpan, 'the fixture end column is the taller one').to.be.above(startSpan + 20);
      const row = fromBottom();
      expect(row, 'the default clears the tallest corner').to.be.closeTo(8 + endSpan, 1);
      element.legendClearance = 'corner'; await element.updateComplete;
      expect(element.getAttribute('legend-clearance')).to.equal('corner');
      expect(fromBottom(), 'bottom-start clears only the start corner').to.be.closeTo(8 + startSpan, 1);
      element.legendPlacement = 'bottom-end'; await element.updateComplete;
      expect(fromBottom(), 'bottom-end still clears its own tall corner').to.equal(row);
      element.legendPlacement = 'bottom'; await element.updateComplete;
      expect(fromBottom(), 'a centred legend keeps clearing the row').to.equal(row);
      element.legendClearance = 'bogus' as 'row'; element.legendPlacement = 'bottom-start'; await element.updateComplete;
      expect([element.legendClearance, element.getAttribute('legend-clearance'), fromBottom()]).to.deep.equal(['row', 'row', row]);
    });
  }
  for (const direction of ['ltr', 'rtl'] as const) {
    it(`places the legend from the map edge alone with legend-clearance="none" in ${direction}`, async () => {
      const { element, root, base } = await mount(direction, el => { el.legendClearance = 'none'; });
      const legend = query(root, '[part="legend"]');
      expect(element.getAttribute('legend-clearance')).to.equal('none');
      const edges = () => {
        const box = legend.getBoundingClientRect(), map = base.getBoundingClientRect();
        return [Math.round(map.bottom - box.bottom), Math.round(direction === 'ltr' ? box.left - map.left : map.right - box.right)];
      };
      expect(edges(), 'the default insets measure from the edge').to.deep.equal([8, 8]);
      element.style.setProperty('--lr-map-controls-inset-block-end', '30px');
      element.style.setProperty('--lr-map-controls-inset-inline-start', '20px');
      element.style.setProperty('--lr-map-legend-inset-block', '48px');
      expect(edges(), 'a footer lane: no control rows or control insets stack on the inset').to.deep.equal([48, 8]);
      element.legendPlacement = 'top-end'; await element.updateComplete;
      const box = legend.getBoundingClientRect(), map = base.getBoundingClientRect();
      expect(Math.round(box.top - map.top), 'the top edge too').to.equal(48);
      element.legendClearance = 'row'; element.legendPlacement = 'bottom-start'; await element.updateComplete;
      expect(edges()[0], 'row clearance stacks the inset on the rows again').to.be.above(48 + 30);
    });
  }

  it('sizes the legend border, group columns and toggle and disclosure padding from tokens', async () => {
    const { element, root } = await mount('ltr', el => {
      el.legend = [{ color: '#ff0000', label: 'Alpha', pattern: 'solid', group: 'One', value: 'a' }, { color: '#0000ff', label: 'Beta', pattern: 'solid', group: 'One', value: 'b' },
        { color: '#00ff00', label: 'Gamma', pattern: 'solid', group: 'One', value: 'c' }];
      el.legendInteractive = true; el.legendCollapsible = true;
    });
    const legend = query(root, '[part="legend"]'), list = query(root, '.legend-section-list');
    const toggle = query(root, '[part~="legend-toggle"]'), disclosure = query(root, '[part="legend-disclosure"]');
    const rows = () => [...list.children].map(row => row.getBoundingClientRect());
    const snapshot = () => {
      const panel = getComputedStyle(legend), button = getComputedStyle(toggle), summary = getComputedStyle(disclosure);
      return [panel.borderTopWidth, panel.borderTopStyle, button.paddingTop, button.paddingInlineStart, summary.paddingTop, summary.paddingInlineStart];
    };
    const defaults = snapshot();
    const stacked = rows(), listBox = list.getBoundingClientRect();
    expect(stacked.every(row => Math.abs(row.width - listBox.width) < 0.5), 'rows span the group by default').to.equal(true);
    expect(stacked[1]!.top).to.be.above(stacked[0]!.bottom - 0.5);
    const floor = toggle.getBoundingClientRect().height;
    const tokens: Record<string, string> = {
      '--lr-map-legend-border': '3px dashed rgb(9, 9, 9)', '--lr-map-legend-group-columns': '2',
      '--lr-map-legend-toggle-padding': '6px 10px', '--lr-map-legend-disclosure-padding': '5px 11px',
    };
    for (const [name, value] of Object.entries(tokens)) element.style.setProperty(name, value);
    const panel = getComputedStyle(legend);
    expect([panel.borderTopWidth, panel.borderTopStyle, panel.borderTopColor]).to.deep.equal(['3px', 'dashed', 'rgb(9, 9, 9)']);
    expect(snapshot().slice(2)).to.deep.equal(['6px', '10px', '5px', '11px']);
    expect(toggle.getBoundingClientRect().height, 'the hit-area floor holds').to.be.at.least(floor - 0.5);
    const columns = rows();
    expect(Math.round(columns[0]!.top), 'two rows share the first line').to.equal(Math.round(columns[1]!.top));
    expect(columns[1]!.left).to.be.above(columns[0]!.right - 0.5);
    expect(columns[2]!.top, 'the third row wraps').to.be.above(columns[0]!.bottom - 0.5);
    for (const name of Object.keys(tokens)) element.style.removeProperty(name);
    expect(snapshot()).to.deep.equal(defaults);
  });

  it('sizes the toggle and disclosure floors and weights and styles group headings from tokens', async () => {
    const { element, root } = await mount('ltr', el => {
      el.legend = [{ color: '#ff0000', label: 'Alpha', pattern: 'solid', group: 'One', value: 'a' }, { color: '#0000ff', label: 'Beta', pattern: 'solid', group: 'One', value: 'b' }];
      el.legendInteractive = true; el.legendCollapsible = true;
    });
    const toggle = query(root, '[part~="legend-toggle"]'), disclosure = query(root, '[part="legend-disclosure"]');
    const heading = query(root, '[part="legend-group-heading"]');
    const iconButton = px(getComputedStyle(toggle).minInlineSize);
    const snapshot = () => [getComputedStyle(toggle).minBlockSize, getComputedStyle(disclosure).minBlockSize,
      getComputedStyle(toggle).fontWeight, getComputedStyle(disclosure).fontWeight, getComputedStyle(heading).paddingTop];
    const defaults = snapshot();
    expect(defaults.slice(0, 2).map(px)).to.deep.equal([iconButton, iconButton]);
    expect(defaults[4]).to.equal('0px');
    const tokens: Record<string, string> = {
      '--lr-map-legend-toggle-min-height': '28px', '--lr-map-legend-disclosure-min-height': '12px',
      '--lr-map-legend-toggle-font-weight': '700', '--lr-map-legend-disclosure-font-weight': '400',
      '--lr-map-legend-group-heading-color': 'rgb(1, 2, 3)', '--lr-map-legend-group-heading-padding': '5px 7px',
    };
    for (const [name, value] of Object.entries(tokens)) element.style.setProperty(name, value);
    expect(snapshot()).to.deep.equal(['28px', '24px', '700', '400', '5px']);
    expect([getComputedStyle(heading).color, getComputedStyle(heading).paddingInlineStart]).to.deep.equal(['rgb(1, 2, 3)', '7px']);
    for (const name of Object.keys(tokens)) element.style.removeProperty(name);
    expect(snapshot()).to.deep.equal(defaults);
  });

  it('legendFlow="column" fills each column top to bottom under a heading spanning the columns', async () => {
    const { element, root } = await mount('ltr', el => {
      el.legend = ['A', 'B', 'C', 'D'].map((label) => ({ color: '#ff0000', label, pattern: 'solid' as const, group: 'G' }));
      el.style.setProperty('--lr-map-legend-columns', '2');
      el.style.setProperty('--lr-map-legend-max-inline-size', '320px');
    });
    expect(element.legendFlow).to.equal('row');
    const rows = () => [...root.querySelectorAll('.legend-row')].map(row => row.getBoundingClientRect());
    const heading = query(root, '[part="legend-group-heading"]');
    element.legendFlow = 'column';
    await element.updateComplete;
    expect(element.getAttribute('legend-flow')).to.equal('column');
    const [a, b, c, d] = rows();
    expect(Math.abs(a!.left - b!.left), 'A and B share the first column').to.be.below(1);
    expect(b!.top).to.be.above(a!.top);
    expect(c!.left, 'C starts the second column').to.be.above(a!.right - 1);
    expect(Math.abs(c!.top - a!.top), 'C tops the second column').to.be.below(1);
    expect(Math.abs(d!.left - c!.left)).to.be.below(1);
    const head = heading.getBoundingClientRect();
    expect(head.width, 'the heading spans both columns').to.be.at.least(c!.right - a!.left - 1);
    expect(head.bottom).to.be.at.most(a!.top + 0.5);
    element.legendCollapsible = true;
    element.legendOpen = false;
    await element.updateComplete;
    expect(getComputedStyle(query(root, '.legend-list')).display, 'a collapsed column list stays hidden').to.equal('none');
    element.setAttribute('legend-flow', 'diagonal');
    await element.updateComplete;
    expect(element.legendFlow).to.equal('row');
  });

  for (const direction of ['ltr', 'rtl'] as const) {
    it(`keeps each grouped legend icon and label inside its checkbox in ${direction}`, async () => {
      const { element, root } = await mount(direction, el => {
        el.style.inlineSize = '700px';
        el.style.blockSize = '550px';
        el.style.setProperty('--lr-map-legend-columns', '2');
        el.style.setProperty('--lr-map-legend-group-columns', '2');
        el.legendFlow = 'column';
        el.legendInteractive = true;
        el.legendControlRole = 'checkbox';
        el.legend = Array.from({ length: 10 }, (_, index) => ({
          label: `Stop ${index}`, value: String(index), color: '#06c', pattern: 'solid',
          icon: { path: 'M2 2L22 12L2 22Z' }, group: 'Stops',
        }));
      });
      const buttons = [...root.querySelectorAll<HTMLButtonElement>('[role="checkbox"]')];
      expect(buttons.length).to.equal(10);
      for (const [width, flow] of [[700, 'column'], [320, 'column'], [320, 'row']] as const) {
        element.style.inlineSize = `${width}px`;
        element.legendFlow = flow;
        await element.updateComplete;
        const heading = query(root, '[part="legend-group-heading"]').getBoundingClientRect();
        const boxes = buttons.map(button => button.getBoundingClientRect());
        for (const [index, button] of buttons.entries()) {
          const box = boxes[index]!;
          expect(box.height, `checkbox ${index} at ${width}px in ${flow} flow`).to.be.at.least(parseFloat(getComputedStyle(button).minBlockSize));
          expect(box.top).to.be.at.least(heading.bottom - 1);
          expect(box.left).to.be.at.least(heading.left - 1);
          expect(box.right).to.be.at.most(heading.right + 1);
          for (const child of button.children) {
            const item = child.getBoundingClientRect();
            expect(item.left).to.be.at.least(box.left - 1);
            expect(item.right).to.be.at.most(box.right + 1);
            expect(item.top).to.be.at.least(box.top - 1);
            expect(item.bottom).to.be.at.most(box.bottom + 1);
          }
        }
        const secondColumn = flow === 'column' ? 5 : 1;
        expect(Math.abs(boxes[0]!.top - boxes[secondColumn]!.top)).to.be.below(1);
        expect((boxes[secondColumn]!.left - boxes[0]!.left) * (direction === 'rtl' ? -1 : 1)).to.be.above(0);
      }
      element.legendFlow = 'column';
      await element.updateComplete;
      for (const [index, button] of buttons.entries()) {
        button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const label = button.lastElementChild!.getBoundingClientRect();
        await sendMouse({ type: 'click', position: [Math.round(label.left + label.width / 2), Math.round(label.top + label.height / 2)] });
        expect(element.hiddenCategories).to.deep.equal([String(index)]);
        await focusByKeyboard(button);
        await sendKeys({ press: 'Space' });
        expect(element.hiddenCategories).to.deep.equal([]);
      }
    });
  }

  it('offsets the attribution control through --lr-map-attribution-margin', async () => {
    const { element, root } = await mount();
    const attribution = query(root, '[part~="attribution"]');
    const defaults = getComputedStyle(attribution).marginTop;
    element.style.setProperty('--lr-map-attribution-margin', '11px 13px');
    expect([getComputedStyle(attribution).marginTop, getComputedStyle(attribution).marginInlineEnd]).to.deep.equal(['11px', '13px']);
    const group = query(root, '[part~="navigation"]');
    expect(getComputedStyle(group).marginTop, 'other controls keep the shared gap').to.equal(defaults);
    element.style.removeProperty('--lr-map-attribution-margin');
    expect(getComputedStyle(attribution).marginTop).to.equal(defaults);
  });
});

describe('lr-map control corners, avoidance and attribution tokens', () => {
  beforeEach(async () => {
    ChromeMap.initialReady = true;
    restoreEnv = installMapTestEnv();
  });
  afterEach(() => {
    fixtureCleanup();
    restoreEnv?.();
    restoreEnv = undefined;
  });

  for (const direction of ['ltr', 'rtl'] as const) {
    it(`insets one control corner alone and keeps the legend clear of it in ${direction}`, async () => {
      const { element, root, base } = await mount(direction, el => { el.legendClearance = 'corner'; });
      const scale = query(root, '.maplibregl-ctrl-scale'), group = query(root, '[part~="navigation"]'), legend = query(root, '[part="legend"]');
      const map = () => base.getBoundingClientRect();
      const startGap = (box: DOMRect) => direction === 'ltr' ? box.left - map().left : map().right - box.right;
      const before = { scaleBottom: scale.getBoundingClientRect().bottom, scaleStart: startGap(scale.getBoundingClientRect()),
        group: group.getBoundingClientRect().toJSON() as DOMRect, legend: legend.getBoundingClientRect().bottom };
      element.style.setProperty('--lr-map-controls-bottom-left-inset-block', '12px');
      element.style.setProperty('--lr-map-controls-bottom-left-inset-inline', '14px');
      expect(before.scaleBottom - scale.getBoundingClientRect().bottom, 'the start corner rises').to.be.closeTo(12, 0.5);
      expect(startGap(scale.getBoundingClientRect()) - before.scaleStart, 'and moves in from its edge').to.be.closeTo(14, 0.5);
      const moved = group.getBoundingClientRect();
      expect([moved.top, moved.left], 'the other corner stays').to.deep.equal([before.group.top, before.group.left]);
      await waitUntil(() => Math.abs(before.legend - legend.getBoundingClientRect().bottom - 12) < 1, 'the corner legend clears the inset corner');
      for (const name of ['--lr-map-controls-bottom-left-inset-block', '--lr-map-controls-bottom-left-inset-inline']) element.style.removeProperty(name);
      await waitUntil(() => Math.abs(legend.getBoundingClientRect().bottom - before.legend) < 1, 'unset restores the legend');
    });
  }

  for (const direction of ['ltr', 'rtl'] as const) {
    it(`keeps the control corners clear of observed controlsAvoid chrome in ${direction}`, async () => {
      const { element, root } = await mount(direction);
      const scale = query(root, '.maplibregl-ctrl-scale'), group = query(root, '[part~="navigation"]'), legend = query(root, '[part="legend"]');
      const hostBox = element.getBoundingClientRect();
      const before = { scale: scale.getBoundingClientRect(), group: group.getBoundingClientRect(), legend: legend.getBoundingClientRect() };
      // A full-height side sheet over the physical left 60px: the inline start in LTR, the inline end in RTL.
      const sheet = document.createElement('div');
      sheet.style.cssText = `position:fixed;left:${hostBox.left}px;top:${hostBox.top}px;width:60px;height:${hostBox.height}px`;
      document.body.append(sheet);
      try {
        element.controlsAvoid = [sheet];
        if (direction === 'ltr') {
          await waitUntil(() => Math.abs(scale.getBoundingClientRect().left - before.scale.left - 60) < 1, 'the start corner clears the sheet');
          expect(legend.getBoundingClientRect().left - before.legend.left, 'the legend clears it too').to.be.closeTo(60, 1);
          expect(group.getBoundingClientRect().right).to.be.closeTo(before.group.right, 0.5);
        } else {
          await waitUntil(() => Math.abs(group.getBoundingClientRect().left - before.group.left - 60) < 1, 'the end corner clears the sheet');
          expect(scale.getBoundingClientRect().right).to.be.closeTo(before.scale.right, 0.5);
        }
        element.style.setProperty('--lr-map-controls-inset-inline-start', '10px');
        element.style.setProperty('--lr-map-controls-inset-inline-end', '10px');
        const shifted = direction === 'ltr' ? scale.getBoundingClientRect().left - before.scale.left : group.getBoundingClientRect().left - before.group.left;
        expect(shifted, 'the authored inset adds the gap beyond the sheet').to.be.closeTo(70, 1);
        sheet.style.width = '90px';
        await waitUntil(() => Math.abs((direction === 'ltr' ? scale.getBoundingClientRect().left - before.scale.left : group.getBoundingClientRect().left - before.group.left)
          - 100) < 1, 'a resize re-measures');
        element.style.removeProperty('--lr-map-controls-inset-inline-start'); element.style.removeProperty('--lr-map-controls-inset-inline-end');
        element.controlsAvoid = [];
        await element.updateComplete;
        expect(scale.getBoundingClientRect().left).to.be.closeTo(before.scale.left, 0.5);
        expect(group.getBoundingClientRect().left).to.be.closeTo(before.group.left, 0.5);
        expect(query(root, '[part="base"]').style.getPropertyValue('--_lr-map-controls-inset-inline-start'), 'no avoid, no private edge').to.equal('');
      } finally { sheet.remove(); }
    });
  }

  it('restyles the attribution control, its links and the compact toggle from tokens', async () => {
    const { element, root } = await mount();
    const attribution = query(root, '[part~="attribution"]'), toggle = query(root, '[part~="attribution-toggle"]'), link = query(root, '.maplibregl-ctrl-attrib a');
    const snapshot = () => {
      const box = getComputedStyle(attribution), button = getComputedStyle(toggle), anchor = getComputedStyle(link);
      return [box.paddingTop, box.paddingLeft, box.paddingRight, box.fontFamily, box.fontSize, box.lineHeight, anchor.paddingLeft, anchor.paddingTop,
        button.blockSize, button.inlineSize, button.borderTopLeftRadius, getComputedStyle(toggle, '::before').blockSize];
    };
    const defaults = snapshot();
    const tokens: Record<string, string> = {
      '--lr-map-attribution-padding': '3px 7px', '--lr-map-attribution-link-padding': '2px 5px', '--lr-map-attribution-font-family': 'monospace',
      '--lr-map-attribution-font-size': '15px', '--lr-map-attribution-line-height': '21px', '--lr-map-attribution-toggle-size': '30px',
      '--lr-map-attribution-toggle-radius': '4px', '--lr-map-attribution-toggle-icon-size': '12px', '--lr-map-attribution-max-inline-size': '120px',
    };
    for (const [name, value] of Object.entries(tokens)) element.style.setProperty(name, value);
    const box = getComputedStyle(attribution);
    expect([box.paddingTop, box.paddingLeft, box.fontFamily, box.fontSize, box.lineHeight]).to.deep.equal(['3px', '7px', 'monospace', '15px', '21px']);
    expect(box.paddingRight, 'the compact control reserves the toggle size').to.equal('30px');
    expect([getComputedStyle(link).paddingTop, getComputedStyle(link).paddingLeft]).to.deep.equal(['2px', '5px']);
    const button = getComputedStyle(toggle);
    expect([button.blockSize, button.inlineSize, button.borderTopLeftRadius, getComputedStyle(toggle, '::before').blockSize]).to.deep.equal(['30px', '30px', '4px', '12px']);
    attribution.setAttribute('open', ''); attribution.classList.add('maplibregl-compact-show');
    await frame();
    expect(attribution.getBoundingClientRect().width, 'the inline ceiling holds').to.be.at.most(120.5);
    element.style.setProperty('--lr-map-attribution-max-inline-size', '4000px');
    expect(attribution.getBoundingClientRect().width, 'never wider than the map').to.be.at.most(element.getBoundingClientRect().width);
    for (const name of Object.keys(tokens)) element.style.removeProperty(name);
    expect(snapshot()).to.deep.equal(defaults);
  });

  it('centers the scale pill via inline-flex with line-height and tabular-nums tokens, plus attribution popover/gap/shadow/backdrop and legend-toggle tokens', async () => {
    const { element, root } = await mount('ltr', el => {
      el.legend = [{ color: '#ff0000', label: 'Alpha', pattern: 'solid', value: 'a' }];
      el.legendInteractive = true;
    });
    const scale = query(root, '.maplibregl-ctrl-scale');
    expect([getComputedStyle(scale).display, getComputedStyle(scale).alignItems, getComputedStyle(scale).justifyContent, getComputedStyle(scale).fontVariantNumeric])
      .to.deep.equal(['flex', 'center', 'center', 'tabular-nums']);
    element.style.setProperty('--lr-map-scale-line-height', '18px');
    expect(getComputedStyle(scale).lineHeight).to.equal('18px');

    const attribution = query(root, '[part~="attribution"]');
    const content = query(root, '[part~="attribution-content"]');
    const corner = query(root, '.maplibregl-ctrl-bottom-right');
    const toggle = query(root, '[part~="legend-toggle"]');
    attribution.setAttribute('open', '');
    attribution.classList.add('maplibregl-compact-show');
    const tokens: Record<string, string> = {
      '--lr-map-attribution-link-gap': '8px',
      '--lr-map-attribution-shadow': '0 2px 6px rgb(1, 2, 3)',
      '--lr-map-attribution-popover-position': 'absolute',
      '--lr-map-attribution-popover-padding': '6px',
      '--lr-map-control-corner-direction': 'row',
      '--lr-map-legend-toggle-gap': '10px',
      '--lr-map-legend-toggle-radius': '9px',
      '--lr-map-legend-toggle-color': 'rgb(11, 22, 33)',
    };
    for (const [name, value] of Object.entries(tokens)) element.style.setProperty(name, value);
    expect([
      getComputedStyle(content).columnGap,
      getComputedStyle(content).position,
      getComputedStyle(content).paddingTop,
      getComputedStyle(attribution).boxShadow,
      getComputedStyle(corner).flexDirection,
      getComputedStyle(toggle).columnGap,
      getComputedStyle(toggle).borderTopLeftRadius,
      getComputedStyle(toggle).color,
    ]).to.deep.equal(['8px', 'absolute', '6px', 'rgb(1, 2, 3) 0px 2px 6px 0px', 'row', '10px', '9px', 'rgb(11, 22, 33)']);
    for (const name of [...Object.keys(tokens), '--lr-map-scale-line-height']) element.style.removeProperty(name);
    expect([getComputedStyle(content).position, getComputedStyle(corner).flexDirection]).to.deep.equal(['static', 'column']);
  });

  it('places the credits, spaces the bottom-right corner alone and hides the bottom-left corner beside open credits', async () => {
    const { element, root } = await mount();
    const credits = query(root, '[part~="attribution"]'), left = query(root, '[part~="controls-bottom-left"]'), right = query(root, '[part~="controls-bottom-right"]');
    const box = getComputedStyle(credits);
    const snapshot = () => [box.position, box.insetBlockEnd, box.insetInlineEnd, getComputedStyle(right).rowGap, getComputedStyle(left).rowGap, getComputedStyle(left).visibility];
    const toggleCredits = async (open: boolean) => {
      credits.toggleAttribute('open', open); credits.classList.toggle('maplibregl-compact-show', open);
      await waitUntil(() => left.part.contains('controls-attribution-expanded') === open, 'the expanded part follows the credits');
    };
    await toggleCredits(true);
    expect(snapshot()).to.deep.equal(['relative', '0px', '0px', '0px', '0px', 'visible']);
    element.style.visibility = 'hidden';
    expect(getComputedStyle(left).visibility, 'unset, a hidden map hides its corners').to.equal('hidden');
    element.style.visibility = '';
    element.style.setProperty('--lr-map-control-corner-gap', '4px');
    expect(snapshot().slice(3, 5)).to.deep.equal(['4px', '4px']);
    for (const [name, value] of Object.entries({ '--lr-map-attribution-position': 'absolute', '--lr-map-attribution-inset-block': 'auto 9px',
      '--lr-map-attribution-inset-inline': 'auto 7px', '--lr-map-controls-bottom-right-gap': '6px',
      '--lr-map-controls-bottom-left-attribution-expanded-visibility': 'hidden' })) element.style.setProperty(name, value);
    expect(snapshot()).to.deep.equal(['absolute', '9px', '7px', '6px', '4px', 'hidden']);
    await toggleCredits(false);
    expect(getComputedStyle(left).visibility).to.equal('visible');
    left.append(credits);
    await toggleCredits(true);
    expect(getComputedStyle(left).visibility, 'the corner that holds the credits stays').to.equal('visible');
  });
});
