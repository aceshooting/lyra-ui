import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { ChromeControlMap, installMapTestEnv } from '../../../../test/map-test-harness.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { syncMapControlRows } from './map-control-chrome.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { mapMarkerRuntimeStyles } from './map-marker-runtime.styles.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { LyraMap, LYRA_MAP_EMPTY_STYLE } from '../../lr-map.js';
void LyraMap;

class ChromeMap extends ChromeControlMap {
  static override attributionOpen = true;
  static override compassTransform = 'rotate(-37deg)';
  static override attributionInnerHtml =
    '<a href="https://example.com/credits">Survey contributors</a> | <a href="https://example.com/license">Map licence</a>';
}
let restoreEnv: (() => void) | undefined;

function query<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Missing fixture ${selector}`);
  return element;
}
async function mount(width = 390, direction: 'ltr' | 'rtl' = 'ltr') {
  const wrapper = await fixture<HTMLElement>(html`<section></section>`);
  wrapper.style.inlineSize = `${width}px`;
  const element = document.createElement('lr-map') as LyraMap;
  element.style.cssText = 'inline-size:100%;block-size:400px;--lr-transition-fast:0ms';
  element.dir = direction; element.locale = 'en'; element.engine = 'maplibre';
  element.initialization = 'eager'; element.mapStyle = LYRA_MAP_EMPTY_STYLE;
  element.controls = { attribution: false };
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({ Map: ChromeMap });
  wrapper.append(element);
  await waitUntil(() => element.map !== undefined);
  await element.updateComplete;
  await waitUntil(() => !!element.shadowRoot?.querySelector('[part~="navigation"]'));
  return { element, wrapper, root: element.shadowRoot! };
}
async function mutations(): Promise<void> { await new Promise<void>(resolve => setTimeout(resolve, 0)); }

describe('lr-map public native control chrome', () => {
  beforeEach(async () => {
    ChromeMap.initialReady = true;
    restoreEnv = installMapTestEnv();
    await resetMouse();
  });
  afterEach(() => {
    fixtureCleanup();
    restoreEnv?.();
    restoreEnv = undefined;
  });

  it('exposes every native corner and the actual rotating SVG-mask icon nodes', async () => {
    const { root } = await mount();
    expect(query(root, '.maplibregl-control-container').part.contains('controls')).to.equal(true);
    for (const position of ['top-left', 'top-right', 'bottom-left', 'bottom-right']) {
      expect(query(root, `.maplibregl-ctrl-${position}`).part.contains(`controls-${position}`)).to.equal(true);
    }
    for (const name of ['zoom-in', 'zoom-out', 'compass', 'geolocate']) {
      const icon = query(root, `.maplibregl-ctrl-${name} .maplibregl-ctrl-icon`);
      expect(icon.part.contains(`${name}-icon`), name).to.equal(true);
      expect(getComputedStyle(icon, '::before').maskImage, name).to.contain('data:image/svg+xml');
      expect(getComputedStyle(icon, '::before').content, 'no font-dependent glyph').to.equal('""');
      expect(icon.getAttribute('aria-hidden')).to.equal('true');
    }
    const compass = query(root, '.maplibregl-ctrl-compass .maplibregl-ctrl-icon');
    expect(compass.getAttribute('style')).to.contain('rotate(-37deg)');
    expect(getComputedStyle(compass).transform).not.to.equal('none');
    expect(getComputedStyle(compass, '::after').maskImage).to.contain('data:image/svg+xml');
    expect(getComputedStyle(compass, '::after').opacity).not.to.equal(getComputedStyle(compass, '::before').opacity);
  });

  it('projects live geolocation state tokens without discarding author parts', async () => {
    const { root } = await mount();
    const button = query(root, '.maplibregl-ctrl-geolocate');
    button.part.add('custom');
    for (const [classes, expected] of [
      ['waiting', ['waiting']], ['active', ['active']], ['background', ['background']],
      ['active-error waiting', ['error', 'waiting']], ['background-error', ['error']], ['', []],
    ] as const) {
      button.className = `maplibregl-ctrl-geolocate ${classes.split(' ').filter(Boolean).map(name => `maplibregl-ctrl-geolocate-${name}`).join(' ')}`;
      await mutations();
      expect([...button.part].filter(part => part.startsWith('geolocate-')).sort()).to.deep.equal(expected.map(name => `geolocate-${name}`).sort());
      expect(button.part.contains('geolocate') && button.part.contains('custom')).to.equal(true);
    }
  });

  it('projects disclosure state on its root, toggle and content, including replacement credits', async () => {
    const { root } = await mount();
    const attribution = query<HTMLDetailsElement>(root, '.maplibregl-ctrl-attrib');
    const toggle = query(attribution, '.maplibregl-ctrl-attrib-button');
    const content = query(attribution, '.maplibregl-ctrl-attrib-inner');
    for (const expanded of [true, false, true]) {
      attribution.open = expanded;
      attribution.classList.toggle('maplibregl-compact-show', expanded);
      await mutations();
      for (const node of [attribution, toggle, content]) expect(node.part.contains('attribution-expanded')).to.equal(expanded);
    }
    const replacement = document.createElement('a'); replacement.href = 'https://example.com/revised'; replacement.textContent = 'Revised credits';
    content.replaceChildren(replacement);
    await mutations();
    expect(replacement.part.contains('attribution-link')).to.equal(true);
    expect(replacement.getBoundingClientRect().width).to.be.at.least(24);
    expect(replacement.getBoundingClientRect().height).to.be.at.least(24);
  });

  it('lets consumer parts style corners, icons, credits and an open toggle without losing rotation', async () => {
    const { element, root, wrapper } = await mount();
    const style = document.createElement('style');
    style.textContent = `lr-map::part(controls-bottom-right){gap:11px} lr-map::part(compass-icon){color:rgb(70,80,90);inline-size:25px} lr-map::part(attribution-link){padding-inline:7px} lr-map::part(attribution-toggle){background:transparent}`;
    wrapper.prepend(style);
    const corner = query(root, '.maplibregl-ctrl-bottom-right');
    const icon = query(root, '.maplibregl-ctrl-compass .maplibregl-ctrl-icon');
    expect(getComputedStyle(corner).gap).to.equal('11px');
    expect(getComputedStyle(icon).color).to.equal('rgb(70, 80, 90)');
    expect(getComputedStyle(icon, '::before').backgroundColor).to.equal('rgb(70, 80, 90)');
    expect(getComputedStyle(icon).width).to.equal('25px');
    expect(getComputedStyle(icon).transform).not.to.equal('none');
    expect(getComputedStyle(query(root, '.maplibregl-ctrl-attrib a')).paddingInlineStart).to.equal('7px');
    await waitUntil(() => getComputedStyle(query(root, '.maplibregl-ctrl-attrib-button')).backgroundColor === 'rgba(0, 0, 0, 0)', 'the toggle fill settles after the transition');
    expect(getComputedStyle(query(root, '.maplibregl-ctrl-attrib-button')).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    const scale = query(root, '.maplibregl-ctrl-scale');
    expect(getComputedStyle(scale, '::after').display).not.to.equal('none');
    element.style.setProperty('--lr-map-scale-bar-display', 'none');
    expect(getComputedStyle(scale, '::after').display).to.equal('none');
    expect(scale.textContent).to.equal('10 km');
  });

  it('keeps no block-end ruler room while the scale ruler is hidden', async () => {
    const { element, root } = await mount();
    const scale = query(root, '.maplibregl-ctrl-scale');
    const withRuler = scale.getBoundingClientRect().height;
    const ruler = parseFloat(getComputedStyle(scale, '::after').height);
    expect(ruler).to.be.greaterThan(0);
    element.style.setProperty('--lr-map-scale-bar-display', 'none');
    const text = scale.getBoundingClientRect().height;
    expect(withRuler - text).to.be.closeTo(ruler, 1);
    const style = getComputedStyle(scale);
    expect(style.paddingBlockEnd).to.equal(style.paddingBlockStart);
  });

  it('exposes aggregate expanded-attribution state for container and corner CSS reflow', async () => {
    const { root, wrapper } = await mount();
    const controls = query(root, '.maplibregl-control-container');
    controls.part.add('custom-controls');
    const corners = [...controls.querySelectorAll('.maplibregl-ctrl-top-left, .maplibregl-ctrl-top-right, .maplibregl-ctrl-bottom-left, .maplibregl-ctrl-bottom-right')];
    const rows = [...controls.querySelectorAll('[part~="controls-top"], [part~="controls-bottom"]')];
    expect(rows.length).to.equal(2);
    const attribution = query<HTMLDetailsElement>(root, '.maplibregl-ctrl-attrib');
    const style = document.createElement('style');
    style.textContent = `lr-map::part(controls controls-attribution-expanded){display:flex} lr-map::part(controls-bottom-left controls-attribution-expanded){margin-block-end:73px} lr-map::part(controls-bottom controls-attribution-expanded){display:contents}`;
    wrapper.prepend(style);
    const assertExpanded = (expanded: boolean) => {
      for (const node of [controls, ...rows, ...corners]) expect(node.part.contains('controls-attribution-expanded')).to.equal(expanded);
      expect(getComputedStyle(controls).display).to.equal(expanded ? 'flex' : 'grid');
      expect(getComputedStyle(query(controls, '[part~="controls-bottom"]')).display).to.equal(expanded ? 'contents' : 'grid');
      expect(getComputedStyle(query(root, '.maplibregl-ctrl-bottom-left')).marginBlockEnd).to.equal(expanded ? '73px' : '0px');
      expect(controls.part.contains('custom-controls')).to.equal(true);
    };
    assertExpanded(true);
    const second = attribution.cloneNode(true) as HTMLDetailsElement;
    attribution.parentElement!.append(second);
    await mutations();
    attribution.open = false;
    attribution.classList.remove('maplibregl-compact-show');
    await mutations();
    assertExpanded(true);
    second.remove(); await mutations();
    assertExpanded(false);
    attribution.open = true; attribution.classList.add('maplibregl-compact-show');
    await mutations(); assertExpanded(true);
    attribution.remove(); await mutations(); assertExpanded(false);
    attribution.open = false; attribution.open = true;
    await mutations(); assertExpanded(false);
  });

  it('lets a corner part paint above a sibling overlay inside the map allocation', async () => {
    const { element, root, wrapper } = await mount();
    wrapper.style.position = 'relative';
    const target = query<HTMLButtonElement>(root, '[part~="geolocate"]');
    const corner = query(root, '[part~="controls-bottom-right"]');
    const bounds = target.getBoundingClientRect();
    const allocation = element.getBoundingClientRect();
    const origin = wrapper.getBoundingClientRect();
    const overlay = document.createElement('button');
    overlay.textContent = 'Application overlay';
    const overlayLevel = Number(getComputedStyle(corner).zIndex) + 1;
    overlay.style.cssText = `position:absolute;left:${bounds.left - origin.left}px;top:${bounds.top - origin.top}px;width:${bounds.width}px;height:${bounds.height}px;z-index:${overlayLevel}`;
    wrapper.append(overlay);
    const x = bounds.left + bounds.width / 2, y = bounds.top + bounds.height / 2;
    expect(bounds.left >= allocation.left && bounds.right <= allocation.right && bounds.top >= allocation.top && bounds.bottom <= allocation.bottom).to.equal(true);
    expect(document.elementFromPoint(x, y) === overlay, 'the sibling initially covers the native button').to.equal(true);
    const style = document.createElement('style');
    style.textContent = `lr-map::part(controls-bottom-right){z-index:${overlayLevel + 1}}`;
    wrapper.prepend(style);
    await waitUntil(() => document.elementFromPoint(x, y) === element, 'the raised corner is above the sibling');
    expect(target.contains(root.elementFromPoint(x, y)), 'native control remains the hit target').to.equal(true);
  });

  it('keeps navigation and geolocation on one default group surface recipe', async () => {
    const { root } = await mount();
    const navigation = getComputedStyle(query(root, '[part~="navigation"]'));
    const geolocate = getComputedStyle(query(root, '[part~="geolocate-control"]'));
    for (const property of ['background-color', 'border-top-color', 'border-top-width', 'border-radius', 'box-shadow']) {
      expect(geolocate.getPropertyValue(property), property).to.equal(navigation.getPropertyValue(property));
    }
  });

  for (const corner of ['top-left', 'bottom-right'] as const) {
    it(`never clamps a ${corner} group below its own buttons when consumer parts zero its margin`, async () => {
      const { root, wrapper } = await mount();
      const style = document.createElement('style');
      style.textContent = `lr-map { --lr-icon-button-size: 44px; }
        lr-map::part(navigation), lr-map::part(geolocate-control) { margin: 0; }
        lr-map::part(zoom-in), lr-map::part(zoom-out), lr-map::part(compass), lr-map::part(geolocate) { inline-size: 44px; min-inline-size: 44px; }`;
      wrapper.prepend(style);
      const target = query(root, `.maplibregl-ctrl-${corner}`);
      const groups = [query(root, '[part~="navigation"]'), query(root, '[part~="geolocate-control"]')];
      // No wide sibling widens the shrink-to-fit corner, as in a corner holding only these groups.
      query(root, '.maplibregl-ctrl-attrib').remove();
      for (const group of groups) target.append(group);
      await mutations();
      const container = query(root, '[part="container"]').getBoundingClientRect();
      for (const group of groups) {
        const box = group.getBoundingClientRect();
        expect(box.right, group.className).to.be.at.most(container.right + 1);
        for (const button of group.querySelectorAll<HTMLElement>('button')) {
          const face = button.getBoundingClientRect();
          expect(face.width, button.className).to.equal(44);
          expect(box.width, button.className).to.be.at.least(face.width);
          const icon = query(button, '.maplibregl-ctrl-icon').getBoundingClientRect();
          expect(Math.abs((icon.left + icon.right) / 2 - (box.left + box.right) / 2), button.className).to.be.below(0.5);
        }
      }
    });
  }

  it('keeps long attribution wrapped inside a 320px map', async () => {
    const { root } = await mount(320);
    const attribution = query(root, '.maplibregl-ctrl-attrib');
    const inner = query(attribution, '.maplibregl-ctrl-attrib-inner');
    inner.textContent = 'Survey'; await mutations();
    const line = inner.getBoundingClientRect().height;
    inner.textContent = 'Local survey contributors and regional licensing partners '.repeat(4);
    await mutations();
    const container = query(root, '[part="container"]').getBoundingClientRect();
    const box = attribution.getBoundingClientRect();
    expect(box.left).to.be.at.least(container.left - 1);
    expect(box.right).to.be.at.most(container.right + 1);
    expect(box.width).to.be.below(320);
    expect(inner.getBoundingClientRect().height).to.be.greaterThan(2 * line);
  });

  for (const occupiedOpposites of [false, true]) {
    it(`allocates top and bottom widths independently with ${occupiedOpposites ? 'four' : 'diagonal'} occupied corners`, async () => {
      const { root } = await mount(320);
      const topLeft = query(root, '.maplibregl-ctrl-top-left');
      const topRight = query(root, '.maplibregl-ctrl-top-right');
      const bottomRight = query(root, '.maplibregl-ctrl-bottom-right');
      const attribution = query(root, '.maplibregl-ctrl-attrib');
      topLeft.append(attribution.cloneNode(true));
      const navigation = query(root, '[part~="navigation"]');
      if (occupiedOpposites) topRight.append(navigation);
      else { navigation.remove(); query(root, '.maplibregl-ctrl-scale').remove(); }
      await mutations();
      for (const corner of [topLeft, bottomRight]) {
        expect(corner.getBoundingClientRect().width, corner.className).to.be.greaterThan(170);
      }
      const top = topLeft.getBoundingClientRect(), bottom = bottomRight.getBoundingClientRect();
      expect(top.bottom).to.be.at.most(bottom.top);
    });
  }

  for (const width of [320, 390]) for (const direction of ['ltr', 'rtl'] as const) {
    it(`allocates remaining corner space at ${width}px/${direction} without overlap`, async () => {
      const { root } = await mount(width, direction);
      const left = query(root, '.maplibregl-ctrl-bottom-left');
      const right = query(root, '.maplibregl-ctrl-bottom-right');
      const container = query(root, '[part="container"]').getBoundingClientRect();
      const leftRect = left.getBoundingClientRect(), rightRect = right.getBoundingClientRect();
      expect(rightRect.width, 'attribution can use space beyond an arbitrary half').to.be.greaterThan(width / 2 + 10);
      expect(direction === 'ltr' ? leftRect.right <= rightRect.left + 1 : rightRect.right <= leftRect.left + 1).to.equal(true);
      for (const control of root.querySelectorAll('.maplibregl-ctrl')) {
        const rect = control.getBoundingClientRect();
        expect(rect.left).to.be.at.least(container.left - 1);
        expect(rect.right).to.be.at.most(container.right + 1);
        expect(getComputedStyle(control).pointerEvents).to.equal('auto');
      }
      expect(getComputedStyle(query(root, '.maplibregl-control-container')).pointerEvents).to.equal('none');
    });
  }

  for (const fallback of [false, true]) {
    it(`preserves focused native corner identity and idempotent rows with ${fallback ? 'fallback' : 'native'} moves`, async () => {
      const container = await fixture<HTMLElement>(html`<div><div class="maplibregl-control-container">
        <div class="maplibregl-ctrl-top-left"><button>Zoom</button></div><div class="maplibregl-ctrl-top-right"></div>
        <div class="maplibregl-ctrl-bottom-left"></div><div class="maplibregl-ctrl-bottom-right"></div>
      </div></div>`);
      const controls = query(container, '.maplibregl-control-container');
      const corners = [...controls.children];
      const button = query<HTMLButtonElement>(controls, 'button');
      await focusByKeyboard(button);
      const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'moveBefore');
      if (fallback) Object.defineProperty(Element.prototype, 'moveBefore', { configurable: true, writable: true, value: undefined });
      try {
        syncMapControlRows(container, () => container.isConnected);
        expect(document.activeElement === button).to.equal(true);
        const rows = [...controls.children];
        expect(rows.length).to.equal(2);
        expect(rows[0]!.part.contains('controls-top') && rows[1]!.part.contains('controls-bottom')).to.equal(true);
        expect([...rows[0]!.children, ...rows[1]!.children].every((corner, index) => corner === corners[index])).to.equal(true);
        let childChanges = 0;
        const observer = new MutationObserver(records => { childChanges += records.length; });
        observer.observe(controls, { childList: true, subtree: true });
        try {
          syncMapControlRows(container, () => true); syncMapControlRows(container, () => true);
          await mutations();
          expect(childChanges).to.equal(0);
          expect(document.activeElement === button).to.equal(true);
        } finally { observer.disconnect(); }
      } finally {
        if (fallback) {
          if (descriptor) Object.defineProperty(Element.prototype, 'moveBefore', descriptor);
          else Reflect.deleteProperty(Element.prototype, 'moveBefore');
        }
      }
    });
  }

  it('stops organizing corner rows as soon as its owner is no longer current', async () => {
    const placed: string[][] = [];
    for (const budget of [0, 1, 2, 3, 20]) {
      const container = await fixture<HTMLElement>(html`<div><div class="maplibregl-control-container">
        <div class="maplibregl-ctrl-top-left"></div><div class="maplibregl-ctrl-top-right"></div>
        <div class="maplibregl-ctrl-bottom-left"></div><div class="maplibregl-ctrl-bottom-right"></div>
      </div></div>`);
      let checks = 0;
      syncMapControlRows(container, () => checks++ < budget);
      const controls = query(container, '.maplibregl-control-container');
      placed.push([...controls.querySelectorAll('.map-control-row')].map(row =>
        `${row.part.value}:${[...row.children].map(corner => corner.className.replace('maplibregl-ctrl-', '')).join(',')}`));
    }
    expect(placed).to.deep.equal([
      [],
      ['controls-top:'],
      ['controls-top:top-right'],
      ['controls-top:top-right'],
      ['controls-top:top-left,top-right', 'controls-bottom:bottom-left,bottom-right'],
    ]);
  });

  it('honors focus transferred by a blur handler during fallback row initialization', async () => {
    const container = await fixture<HTMLElement>(html`<div><button id="outside">Outside controls</button><div class="maplibregl-control-container"><div class="maplibregl-ctrl-top-left"><button id="inside">Zoom</button></div></div></div>`);
    const inside = query<HTMLButtonElement>(container, '#inside');
    const outside = query<HTMLButtonElement>(container, '#outside');
    await focusByKeyboard(inside);
    let transfers = 0;
    inside.addEventListener('blur', () => { transfers++; outside.focus(); }, { once: true });
    const row = document.createElement('div');
    row.className = 'map-control-row map-control-row-top';
    row.part.add('controls-top');
    query(container, '.maplibregl-control-container').append(row);
    const insertBefore = row.insertBefore;
    row.insertBefore = function <T extends Node>(node: T, before: Node | null): T {
      // DOM removal need not emit blur; invoke the real focus reaction before the move.
      inside.blur();
      return insertBefore.call(this, node, before) as T;
    };
    const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'moveBefore');
    Object.defineProperty(Element.prototype, 'moveBefore', { configurable: true, writable: true, value: undefined });
    try {
      syncMapControlRows(container, () => container.isConnected);
      expect(transfers).to.equal(1);
      expect(row.contains(inside)).to.equal(true);
      expect(document.activeElement === outside).to.equal(true);
    } finally {
      row.insertBefore = insertBefore;
      if (descriptor) Object.defineProperty(Element.prototype, 'moveBefore', descriptor);
      else Reflect.deleteProperty(Element.prototype, 'moveBefore');
    }
  });

  it('ignores removed chrome mutations and projects fresh nodes after reconnect', async () => {
    const { element, root, wrapper } = await mount();
    const stale = query(root, '.maplibregl-ctrl-geolocate');
    stale.remove(); stale.classList.add('maplibregl-ctrl-geolocate-active');
    await mutations();
    expect(stale.part.contains('geolocate-active')).to.equal(false);
    const oldMap = element.map;
    element.remove(); await Promise.resolve(); wrapper.append(element);
    await waitUntil(() => element.map !== undefined && element.map !== oldMap);
    await element.updateComplete;
    const fresh = query(element.shadowRoot!, '.maplibregl-ctrl-geolocate');
    fresh.classList.add('maplibregl-ctrl-geolocate-waiting');
    await mutations();
    expect(fresh.part.contains('geolocate-waiting')).to.equal(true);
    expect(stale.part.contains('geolocate-active')).to.equal(false);
  });

  it('sizes every native control exactly from --lr-map-control-size, below the icon-button floor too', async () => {
    const { element, root } = await mount();
    const parts = ['geolocate', 'zoom-in', 'zoom-out', 'compass'].map(name => query(root, `[part~="${name}"]`));
    element.style.setProperty('--lr-map-control-size', '29px');
    for (const button of parts) expect([button.getBoundingClientRect().width, button.getBoundingClientRect().height]).to.deep.equal([29, 29]);
    element.style.removeProperty('--lr-map-control-size');
    const floor = parseFloat(getComputedStyle(element).fontSize) * 2.25;
    for (const button of parts) expect(button.getBoundingClientRect().width, 'unset, the icon-button floor holds').to.be.at.least(floor - 0.5);
  });

  it('rests the open attribution toggle transparent like its sibling controls unless an open fill is set', async () => {
    const { element, root } = await mount();
    const attribution = query<HTMLDetailsElement>(root, '.maplibregl-ctrl-attrib');
    const toggle = query(attribution, '.maplibregl-ctrl-attrib-button');
    expect(attribution.open).to.equal(true);
    await waitUntil(() => getComputedStyle(toggle).backgroundColor === 'rgba(0, 0, 0, 0)', 'the open toggle rests transparent');
    expect(getComputedStyle(toggle).backgroundColor).to.equal(getComputedStyle(query(root, '[part~="zoom-in"]')).backgroundColor);
    element.style.setProperty('--lr-map-attribution-toggle-open-bg', 'rgb(7, 8, 9)');
    await waitUntil(() => getComputedStyle(toggle).backgroundColor === 'rgb(7, 8, 9)', 'the open fill token paints the open toggle');
    attribution.open = false;
    await waitUntil(() => getComputedStyle(toggle).backgroundColor === 'rgba(0, 0, 0, 0)', 'the closed toggle ignores the open fill');
  });

  it('keeps the pressed text colour token on a hovered pressed control', async () => {
    const { element, root } = await mount();
    element.style.setProperty('--lr-map-control-pressed-color', 'rgb(7, 8, 9)');
    const zoomOut = query(root, '[part~="zoom-out"]');
    zoomOut.style.transition = 'none';
    zoomOut.setAttribute('aria-pressed', 'true');
    expect(getComputedStyle(zoomOut).color).to.equal('rgb(7, 8, 9)');
    try {
      await hoverUntilMatched(zoomOut, 'zoom-out never hovered');
      expect(getComputedStyle(zoomOut).color).to.equal('rgb(7, 8, 9)');
    } finally { await resetMouse(); }
  });

  it('draws a whole inset pressed edge on popup close buttons under forced colors', async function () {
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const { root } = await mount();
      adoptStyles(root, mapMarkerRuntimeStyles.cssText);
      const close = document.createElement('button');
      close.className = 'maplibregl-popup-close-button'; close.setAttribute('aria-label', 'Close');
      close.style.cssText = 'position:fixed;left:0;top:0;z-index:10;pointer-events:auto;transition:none';
      root.append(close);
      await hoverUntilMatched(close, 'pointer over the popup close button');
      await waitUntil(() => getComputedStyle(close).outlineStyle === 'dashed', 'a system hover edge');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(close).outlineStyle === 'double', 'a pressed edge');
      const style = getComputedStyle(close);
      expect(parseFloat(style.outlineOffset)).to.equal(-parseFloat(style.outlineWidth));
    } finally { await resetMouse(); await setForcedColors('none'); }
  });

  it('routes native control hover and pressed paint through public tokens', async () => {
    const { element, root } = await mount();
    element.style.setProperty('--lr-map-action-hover-bg', 'rgb(9, 9, 9)');
    element.style.setProperty('--lr-map-control-hover-bg', 'rgb(1, 2, 3)');
    element.style.setProperty('--lr-map-control-pressed-bg', 'rgb(4, 5, 6)');
    const [zoomIn, zoomOut] = [query(root, '[part~="zoom-in"]'), query(root, '[part~="zoom-out"]')];
    zoomOut.setAttribute('aria-pressed', 'true');
    expect(getComputedStyle(zoomOut).backgroundColor).to.equal('rgb(4, 5, 6)');
    try {
      await hoverUntilMatched(zoomIn, 'zoom-in never hovered');
      await waitUntil(() => getComputedStyle(zoomIn).backgroundColor === 'rgb(1, 2, 3)', 'the hover token paints');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(zoomIn).backgroundColor !== 'rgb(1, 2, 3)', 'a press changes the fill');
      const pressed = getComputedStyle(zoomIn).backgroundColor;
      element.style.setProperty('--lr-map-control-hover-bg', 'rgb(250, 200, 200)');
      await waitUntil(() => getComputedStyle(zoomIn).backgroundColor !== pressed, 'the press mixes from the hover token');
      await sendMouse({ type: 'up' });
      element.style.removeProperty('--lr-map-control-hover-bg');
      expect(getComputedStyle(zoomIn).backgroundColor, 'the action token does not reach native controls').not.to.equal('rgb(9, 9, 9)');
    } finally {
      await resetMouse();
    }
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      expect(getComputedStyle(zoomOut).outlineStyle).to.equal('solid');
      await waitUntil(() => getComputedStyle(zoomOut).backgroundColor !== getComputedStyle(zoomIn).backgroundColor,
        'the pressed control takes a system fill');
      const icon = getComputedStyle(query(zoomIn, '.maplibregl-ctrl-icon'), '::before');
      expect(icon.backgroundColor, 'the masked icon stays visible').not.to.equal(getComputedStyle(zoomIn).backgroundColor);
      await focusByKeyboard(zoomOut);
      const focused = getComputedStyle(zoomOut);
      expect(focused.outlineColor, 'the ring is the text color of the fill').to.equal(focused.color);
      expect(parseFloat(focused.outlineOffset)).to.be.lessThan(0);
      const fill = focused.backgroundColor;
      (zoomOut as HTMLButtonElement).disabled = true;
      await waitUntil(() => getComputedStyle(zoomOut).backgroundColor !== fill, 'a disabled pressed control loses the fill');
    } finally {
      await setForcedColors('none');
    }
  });

  it('batches all layout reads before CSSOM writes in measurePeerControlInsets', async () => {
    const { element, root } = await mount();
    const container = query(root, '[part="container"]');
    const base = query(root, '[part="base"]');
    const scale = query(root, '.maplibregl-ctrl-scale');
    scale.style.removeProperty('--_lr-map-scale-width');
    for (const prop of [
      '--_lr-map-controls-top', '--_lr-map-controls-bottom',
      '--_lr-map-controls-top-left', '--_lr-map-controls-top-right',
      '--_lr-map-controls-bottom-left', '--_lr-map-controls-bottom-right',
    ]) base.style.removeProperty(prop);

    const ops: Array<'read' | 'write'> = [];
    const offsetHeightDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
    const offsetTopDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetTop')!;
    const originalGetComputedStyle = window.getComputedStyle;
    const originalSetProperty = CSSStyleDeclaration.prototype.setProperty;
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get() {
        ops.push('read');
        return offsetHeightDesc.get!.call(this);
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
      configurable: true,
      get() {
        ops.push('read');
        return offsetTopDesc.get!.call(this);
      },
    });
    window.getComputedStyle = function (target: Element, pseudo?: string | null) {
      ops.push('read');
      return originalGetComputedStyle.call(window, target, pseudo);
    };
    CSSStyleDeclaration.prototype.setProperty = function (name: string, value: string | null, priority?: string) {
      if (name.startsWith('--_lr-map-')) ops.push('write');
      return originalSetProperty.call(this, name, value, priority);
    };
    try {
      (element['session'].chrome as unknown as { measurePeerControlInsets(el: HTMLElement): void })
        .measurePeerControlInsets(container);
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', offsetHeightDesc);
      Object.defineProperty(HTMLElement.prototype, 'offsetTop', offsetTopDesc);
      window.getComputedStyle = originalGetComputedStyle;
      CSSStyleDeclaration.prototype.setProperty = originalSetProperty;
    }

    const lastRead = ops.lastIndexOf('read');
    const firstWrite = ops.indexOf('write');
    expect(lastRead, 'expected layout reads during measurement').to.be.at.least(0);
    expect(firstWrite, 'expected CSSOM writes during measurement').to.be.at.least(0);
    expect(lastRead, 'all layout reads must complete before the first CSSOM write').to.be.below(firstWrite);
    expect(scale.style.getPropertyValue('--_lr-map-scale-width')).to.equal('51px');
    expect(Number.parseFloat(base.style.getPropertyValue('--_lr-map-controls-bottom'))).to.be.greaterThan(0);
    expect(Number.parseFloat(base.style.getPropertyValue('--_lr-map-controls-bottom-right'))).to.be.greaterThan(0);
  });
});
