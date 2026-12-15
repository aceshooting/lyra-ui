import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { __setAnchoredOverlayRuntimeLoaderForTesting } from '../../../internal/anchored-overlay-runtime.js';
import '../../lr-map.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap } from '../../lr-map.js';

import { ControlMapEngine as ControlMap, FakeGeolocateControl as Geolocate, FakeAttributionControl as Attribution } from '../../../../test/map-control-engine.js';

const originalObserver = window.IntersectionObserver;
const originalContext = HTMLCanvasElement.prototype.getContext;

async function open(configure: (element: LyraMap) => void = () => undefined): Promise<LyraMap> {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const element = document.createElement('lr-map') as LyraMap;
  element.engine = 'maplibre'; element.mapStyle = LYRA_MAP_EMPTY_STYLE; element.style.inlineSize = '480px'; element.style.blockSize = '320px';
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({ Map: ControlMap, GeolocateControl: Geolocate, AttributionControl: Attribution });
  const section = document.createElement('section'); section.slot = 'anchor';
  const action = document.createElement('button'); action.textContent = 'Anchor action'; section.append(action);
  element.append(section); element.anchorLngLat = [0, 0]; element.anchorClosable = true;
  configure(element); wrapper.append(element);
  await waitUntil(() => element.map !== undefined); await element.updateComplete;
  (element.map as unknown as ControlMap).fire('load'); await element.updateComplete; await element.whenStyleReady();
  await waitUntil(() => { const panel = panelOf(element); return !panel.hidden && panel.style.left !== '' && getComputedStyle(panel).visibility !== 'hidden'; },
    'anchor did not finish placement', { timeout: 4000 });
  return element;
}
function panelOf(element: LyraMap): HTMLElement { return element.shadowRoot!.querySelector<HTMLElement>('[part="anchor"]')!; }
function closeOf(element: LyraMap): HTMLButtonElement { return element.shadowRoot!.querySelector<HTMLButtonElement>('[part="anchor-close"]')!; }

describe('lr-map anchor close appearance', () => {
  beforeEach(() => {
    ControlMap.initialReady = true; ControlMap.prepare = undefined; __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, writable: true,
      value(this: HTMLCanvasElement, id: string, ...rest: unknown[]) { return id === 'webgl2' ? {} : originalContext.call(this, id as never, ...(rest as [])); } });
  });
  afterEach(() => {
    fixtureCleanup(); __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: originalObserver }); HTMLCanvasElement.prototype.getContext = originalContext;
  });

  it('keeps the unset default as the localized text close action', async () => {
    const element = await open(el => { el.strings = { close: 'Dismiss' }; });
    const close = closeOf(element);
    expect(element.anchorCloseAppearance).to.equal('text');
    expect(element.getAttribute('anchor-close-appearance')).to.equal('text');
    expect(close.textContent!.trim()).to.equal('Dismiss');
    expect(close.hasAttribute('aria-label')).to.equal(false);
    expect(close.hasAttribute('data-appearance')).to.equal(false);
    expect(close.querySelector('[part="anchor-close-icon"]') === null).to.equal(true);
    expect(element.shadowRoot!.querySelector('slot[name="anchor-close-icon"]') === null).to.equal(true);
  });

  it('normalizes unsupported values to text', async () => {
    const element = await open(el => { el.setAttribute('anchor-close-appearance', 'glyph'); });
    expect(element.anchorCloseAppearance).to.equal('text');
    element.anchorCloseAppearance = 'icon'; await element.updateComplete;
    expect(element.getAttribute('anchor-close-appearance')).to.equal('icon');
  });

  it('renders the icon appearance as a named icon button with the default glyph and a replaceable icon slot', async () => {
    const element = await open(el => { el.anchorCloseAppearance = 'icon'; el.strings = { close: 'Dismiss' }; });
    const close = closeOf(element);
    expect(close.getAttribute('aria-label')).to.equal('Dismiss');
    expect(close.getAttribute('data-appearance')).to.equal('icon');
    const icon = close.querySelector<HTMLElement>('[part="anchor-close-icon"]')!;
    expect(icon.getAttribute('aria-hidden')).to.equal('true');
    const slot = icon.querySelector<HTMLSlotElement>('slot[name="anchor-close-icon"]')!;
    expect(slot.querySelector('svg') !== null).to.equal(true);
    expect(close.textContent!.trim()).to.equal('');
    const size = close.getBoundingClientRect(), minimum = parseFloat(getComputedStyle(close).minInlineSize);
    expect(minimum).to.be.greaterThan(0); expect(size.width).to.be.at.least(minimum - 0.5); expect(size.height).to.be.at.least(minimum - 0.5);
    expect(getComputedStyle(close).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    const glyph = document.createElement('span'); glyph.slot = 'anchor-close-icon'; glyph.textContent = 'x';
    element.append(glyph); await element.updateComplete;
    const assigned = slot.assignedElements();
    expect(assigned.length).to.equal(1); expect(assigned[0] === glyph).to.equal(true);
    await expect(element).to.be.accessible();
  });

  it('closes through the icon button with the close-button reason', async () => {
    const element = await open(el => { el.anchorCloseAppearance = 'icon'; });
    const reasons: string[] = [];
    element.addEventListener('lr-map-anchor-close', event => { reasons.push((event as CustomEvent<{ reason: string }>).detail.reason); });
    await focusByKeyboard(closeOf(element)); await sendKeys({ press: 'Enter' }); await element.updateComplete;
    expect(reasons).to.deep.equal(['close-button']); expect(panelOf(element).hidden).to.equal(true);
  });

  it('paints hover from the popup close-button tokens and shows a focus ring', async () => {
    const element = await open(el => {
      el.anchorCloseAppearance = 'icon';
      el.style.setProperty('--lr-map-popup-close-button-hover-bg', 'rgb(1, 2, 3)');
      el.style.setProperty('--lr-map-popup-close-button-hover-color', 'rgb(4, 5, 6)');
    });
    const close = closeOf(element); close.style.transition = 'none';
    try {
      await hoverUntilMatched(close, 'pointer over the icon close button');
      await waitUntil(() => getComputedStyle(close).backgroundColor === 'rgb(1, 2, 3)', 'popup hover background');
      expect(getComputedStyle(close).color).to.equal('rgb(4, 5, 6)');
    } finally { await resetMouse(); }
    await focusByKeyboard(close);
    expect(getComputedStyle(close).outlineStyle).to.equal('solid');
  });

  it('names the icon button with the unregistered English fallback and follows a later strings override', async () => {
    const element = await open(el => { el.anchorCloseAppearance = 'icon'; });
    expect(closeOf(element).getAttribute('aria-label')).to.equal('Close');
    element.strings = { close: 'Fermer' }; await element.updateComplete;
    expect(closeOf(element).getAttribute('aria-label')).to.equal('Fermer');
  });

  it('switches between appearances on an open anchor without losing the close action', async () => {
    const element = await open();
    element.anchorCloseAppearance = 'icon'; await element.updateComplete;
    expect(closeOf(element).getAttribute('data-appearance')).to.equal('icon');
    element.removeAttribute('anchor-close-appearance'); await element.updateComplete;
    expect(element.anchorCloseAppearance).to.equal('text');
    expect(closeOf(element).hasAttribute('aria-label')).to.equal(false);
  });

  it('paints the pressed state from the popup close-button tokens', async () => {
    const element = await open(el => {
      el.anchorCloseAppearance = 'icon';
      el.style.setProperty('--lr-map-popup-close-button-active-bg', 'rgb(7, 8, 9)');
      el.style.setProperty('--lr-map-popup-close-button-active-color', 'rgb(10, 11, 12)');
    });
    const close = closeOf(element); close.style.transition = 'none';
    try {
      await hoverUntilMatched(close, 'pointer over the icon close button');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(close).backgroundColor === 'rgb(7, 8, 9)', 'popup pressed background');
      expect(getComputedStyle(close).color).to.equal('rgb(10, 11, 12)');
    } finally { await resetMouse(); }
  });

  it('gives the icon button a system hover and pressed edge under forced colors', async function () {
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const element = await open(el => { el.anchorCloseAppearance = 'icon'; });
      const close = closeOf(element); close.style.transition = 'none';
      await hoverUntilMatched(close, 'pointer over the icon close button');
      await waitUntil(() => getComputedStyle(close).outlineStyle === 'dashed', 'a system hover edge');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(close).outlineStyle === 'double', 'a pressed edge');
      const pressed = getComputedStyle(close);
      expect(parseFloat(pressed.outlineOffset), 'the pressed edge stays inside the button').to.equal(-parseFloat(pressed.outlineWidth));
    } finally { await resetMouse(); await setForcedColors('none'); }
  });

  it('keeps the icon button at the inline end under RTL', async () => {
    const element = await open(el => { el.anchorCloseAppearance = 'icon'; el.setAttribute('dir', 'rtl'); });
    const panel = panelOf(element).getBoundingClientRect(), close = closeOf(element).getBoundingClientRect();
    expect(close.left - panel.left).to.be.lessThan(panel.right - close.right);
    await expect(element).to.be.accessible();
  });
});
