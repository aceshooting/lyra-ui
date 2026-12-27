import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { getWorkerUrl, setWorkerUrl } from '@aceshooting/lyra-map';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { setCanvasGetContext } from '../../../../test/map-fixtures.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { NetworkMonitoringShowcase } from './map.stories.js';
import type { LyraMap } from './map.class.js';
import type { LyraSequencePlayback } from '../sequence-playback/sequence-playback.class.js';
import '../../lr-map.js';
import '../../lr-sequence-playback.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';

// The story localizes its own copy only; composed controls keep their English defaults in Arabic.
expectLocaleFallback('ar', ['mapScene', 'mapSceneUnavailable', 'mapScenePartial', 'loading',
  'mapSceneMarker', 'mapScenePath', 'zoomIn',
  'zoomOut', 'mapResetNorth', 'play', 'pause', 'playbackPosition', 'playbackStepPosition']);
const text = (root: HTMLElement, selector: string): string => root.querySelector(selector)?.textContent?.trim() ?? '';
const button = (root: HTMLElement, selector: string): HTMLButtonElement => {
  const value = root.querySelector<HTMLButtonElement>(selector);
  if (!value) throw new Error(`Missing ${selector}`);
  return value;
};

async function loadStory() {
  // Storybook's theme defines these tokens; the bare test page supplies the two link colors.
  const wrapper = await fixture<HTMLElement>(html`<div data-lr-theme-scope style="--lr-theme-color-success-fill-loud: rgb(20, 120, 60); --lr-theme-color-danger-fill-loud: rgb(180, 30, 30)">${NetworkMonitoringShowcase.render!({}, null as never)}</div>`);
  const root = wrapper.querySelector<HTMLElement>('section')!;
  const map = root.querySelector<LyraMap>('lr-map')!;
  const playback = root.querySelector<LyraSequencePlayback>('lr-sequence-playback')!;
  await waitUntil(() => playback.itemCount === 9 && (map.markers?.length ?? 0) > 0, 'synthetic data loaded', { timeout: 5000 });
  return { root, map, playback };
}

it('keeps network observations and playback usable without WebGL2', async () => {
  const getContext = HTMLCanvasElement.prototype.getContext;
  setCanvasGetContext(HTMLCanvasElement.prototype, function (contextId, ...rest) {
    if (contextId === 'webgl2') return null;
    return getContext.call(this, contextId as never, ...(rest as []));
  });
  try {
    const { root, map, playback } = await loadStory();
    await waitUntil(() => !!map.shadowRoot?.querySelector('[part="error"]'));
    expect(text(root, '[data-camera-status]')).to.equal('Camera control is unavailable.');
    expect(button(root, '[data-camera="tour"]').disabled).to.equal(true);
    playback.goTo(3);
    await waitUntil(() => text(root, '[data-network]').includes('Region 1 · Advisory'));
    expect(text(root, '[data-detail-position]')).to.include('1200 m');
    expect(root.querySelectorAll('[data-history] li')[3]!.getAttribute('aria-current')).to.equal('time');
  } finally {
    HTMLCanvasElement.prototype.getContext = getContext;
    fixtureCleanup();
  }
});

describe('network monitoring showcase story', function () {
  this.timeout(30000);
  let workerUrl: string;
  before(requireWebgl2);
  beforeEach(() => { workerUrl = getWorkerUrl(); setWorkerUrl(new URL('/__lyra-map-worker__/worker.mjs', location.origin).href); });
  afterEach(() => { fixtureCleanup(); setWorkerUrl(workerUrl); });

  async function mount() {
    const { root, map, playback } = await loadStory();
    await map.whenStyleReady();
    await waitUntil(() => !button(root, '[data-camera="save"]').disabled, 'camera session acquired', { timeout: 5000 });
    return { root, map, playback };
  }

  it('synchronizes playback, map inputs and the detail panel from one clock', async () => {
    const { root, map, playback } = await mount();
    expect(text(root, '[data-time]')).to.contain('1/9');
    playback.goTo(3); await playback.updateComplete;
    await waitUntil(() => text(root, '[data-time]').includes('4/9'));
    expect(root.querySelectorAll('[data-history] li')).to.have.length(9);
    expect(root.querySelectorAll('[data-history] li')[3]!.getAttribute('aria-current')).to.equal('time');
    expect(map.scene?.objects.map(object => object.id)).to.include('relay-1');
    const links = map.scene?.objects.filter(object => object.kind === 'path') ?? [];
    expect(links.length).to.be.greaterThan(0);
    expect(links.some(link => link.kind === 'path' && link.positions.some(position => (position.altitude ?? 0) > 0))).to.equal(true);
    expect(map.dataLayers.map(layer => layer.sourceId)).to.deep.equal(['regions-clear', 'regions-advisory']);
    // Elevated links are drawn at their altitude through the custom 3D layer bridge; the scene is ready.
    await waitUntil(() => map.shadowRoot?.querySelector('[part="scene-status"]') === null, 'ready scene status', { timeout: 10000 });
    await expect(root).to.be.accessible();
  });

  it('lets keyboard users reach the final history observation', async () => {
    const { root } = await mount();
    const history = root.querySelector<HTMLOListElement>('[data-history]')!;
    // Ensure genuine overflow in every engine, independent of the page's default typography.
    history.style.maxBlockSize = '3rem';
    expect(history.scrollHeight).to.be.greaterThan(history.clientHeight);
    const nodeSelect = root.querySelector<HTMLSelectElement>('[data-node]')!;
    await focusByKeyboard(nodeSelect);
    await sendKeys({ press: 'Tab' });
    expect(history.ownerDocument.activeElement === history).to.equal(true);
    expect(history.matches(':focus-visible')).to.equal(true);
    const focusStyle = getComputedStyle(history);
    expect(focusStyle.outlineStyle).not.to.equal('none');
    expect(parseFloat(focusStyle.outlineWidth)).to.be.greaterThan(0);
    expect(history.scrollTop).to.equal(0);
    await sendKeys({ press: 'End' });
    let bottomSamples = 0;
    await waitUntil(() => {
      const maximum = history.scrollHeight - history.clientHeight;
      const atBottom = Math.abs(history.scrollTop - maximum) <= 1;
      bottomSamples = atBottom ? bottomSamples + 1 : 0;
      return bottomSamples >= 2;
    }, 'keyboard reaches and settles at the final history observation', { timeout: 5000 });
  });

  it('keeps link and region descriptions in sync when a relay drops out', async () => {
    const { root, map, playback } = await mount();
    const advisoryCount = () => {
      const layer = map.dataLayers.find(layer => layer.sourceId === 'regions-advisory');
      return layer && 'geojson' in layer && layer.geojson.type === 'FeatureCollection' ? layer.geojson.features.length : undefined;
    };
    const details = root.querySelector('details')!;
    await focusByKeyboard(details.querySelector('summary')!);
    await sendKeys({ press: 'Enter' });
    expect(details.open).to.equal(true);
    const select = root.querySelector<HTMLSelectElement>('[data-node]')!;
    select.value = 'relay-2'; select.dispatchEvent(new Event('change'));
    playback.goTo(3);
    await waitUntil(() => text(root, '[data-time]').includes('4/9'));
    expect(text(root, '[data-network]')).to.include('Region 1 · Advisory');
    expect(advisoryCount()).to.equal(1);
    expect(text(root, '[data-network]')).to.include('Scheduled link 2 · Unavailable');
    expect(map.scene?.objects.some(object => object.id === 'link-5')).to.equal(true);
    playback.goTo(5);
    await waitUntil(() => text(root, '[data-time]').includes('6/9'));
    expect(text(root, '[data-network]')).to.include('Region 1 · Clear');
    expect(advisoryCount()).to.equal(0);
    expect(text(root, '[data-network]')).to.include('Scheduled link 5 · No endpoint position');
    expect(text(root, '[data-detail-status]')).to.equal('No position');
    expect(map.scene?.objects.some(object => ['relay-2', 'link-5', 'link-6'].includes(object.id))).to.equal(false);
  });

  it('holds the last relay observation when reduced motion changes mid-interval', async () => {
    const { root, map, playback } = await mount();
    const longitude = () => map.markers?.find(marker => marker.id === 'relay-1')?.lngLat[0];
    try {
      await setReducedMotion('no-preference');
      // Enable time seeks for a deterministic midpoint between the first two observations.
      playback.durationMs = 600_000;
      playback.seek(15_000);
      await waitUntil(() => text(root, '[data-detail-source]') === 'Interpolated');
      expect(longitude()).to.be.closeTo(-2.9, 1e-6);
      await setReducedMotion('reduce');
      await waitUntil(() => text(root, '[data-detail-source]') === 'Last observation');
      expect(longitude()).to.equal(-3);
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('lets the keyboard start, pause, seek and release the camera tour', async () => {
    const { root, map, playback } = await mount();
    await focusByKeyboard(button(root, '[data-camera="tour"]'));
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => playback.playing && text(root, '[data-camera-status]').includes('Camera tour'));
    await focusByKeyboard(playback.shadowRoot!.querySelector<HTMLButtonElement>('[part="play-button"]')!);
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => !playback.playing);
    playback.goTo(2);
    await waitUntil(() => Math.abs(map.center[0]! + 3.5) < 1e-3, 'camera reached the third observation');
    await focusByKeyboard(button(root, '[data-camera="stop"]'));
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => text(root, '[data-camera-status]').includes('Camera is free.'));
    await focusByKeyboard(playback.shadowRoot!.querySelector<HTMLInputElement>('input[type="range"]')!);
    await sendKeys({ press: 'End' });
    await waitUntil(() => text(root, '[data-time]').includes('9/9'));
    expect(map.center[0]).to.be.closeTo(-3.5, 1e-3);
  });

  it('operates saved views and following from the keyboard', async () => {
    const { root, map } = await mount();
    await focusByKeyboard(button(root, '[data-camera="save"]'));
    await sendKeys({ press: 'Enter' });
    expect(button(root, '[data-camera="restore"]').disabled).to.equal(false);
    map.jumpTo({ center: [10, 40], zoom: 3 });
    await focusByKeyboard(button(root, '[data-camera="restore"]'));
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => Math.abs(map.center[0]! - -0.5) < 1e-3, 'restored view', { timeout: 5000 });
    const select = root.querySelector<HTMLSelectElement>('[data-node]')!;
    select.value = 'station-c'; select.dispatchEvent(new Event('change'));
    await focusByKeyboard(button(root, '[data-camera="follow"]'));
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => text(root, '[data-camera-status]').includes('station-c'));
    expect(text(root, '[data-detail-status]')).to.equal('Available');
  });

  it('presents loading, empty and failure states with a retry path', async () => {
    const { root, map } = await mount();
    const layout = root.querySelector<HTMLElement>('[data-layout]')!;
    button(root, '[data-state="loading"]').click();
    expect(layout.getAttribute('aria-busy')).to.equal('true');
    expect(map.markers).to.have.length(0);
    expect(map.dataLayers).to.have.length(0);
    expect(map.scene === undefined).to.equal(true);
    button(root, '[data-state="empty"]').click();
    expect(layout.hidden).to.equal(true);
    expect(text(root, '[data-state-text]')).to.equal('No observations in the selected range.');
    button(root, '[data-state="failure"]').click();
    expect(text(root, '[data-state-text]')).to.equal('Observations could not be loaded.');
    expect(button(root, '[data-retry]').hidden).to.equal(false);
    await focusByKeyboard(button(root, '[data-retry]'));
    await sendKeys({ press: 'Enter' });
    expect(text(root, '[data-state-text]')).to.equal('Loading synthetic observations…');
    expect(layout.getAttribute('aria-busy')).to.equal('true');
    await waitUntil(() => !layout.hidden, 'ready again', { timeout: 5000 });
    expect(layout.getAttribute('aria-busy')).to.equal('false');
    expect(document.activeElement === button(root, '[data-state="ready"]')).to.equal(true);
    expect(button(root, '[data-state="ready"]').getAttribute('aria-pressed')).to.equal('true');
  });

  it('localizes its own copy and mirrors direction', async () => {
    const { root, map } = await mount();
    const panel = root.querySelector('aside')!;
    root.style.inlineSize = '60rem';
    expect(panel.getBoundingClientRect().left).to.be.at.least(map.getBoundingClientRect().right);
    const language = root.querySelector<HTMLSelectElement>('[data-language]')!;
    language.value = 'ar'; language.dispatchEvent(new Event('change'));
    expect(root.dir).to.equal('rtl');
    expect(text(root, '[data-copy="save"]')).to.equal('حفظ العرض');
    expect(text(root, '[data-detail-source]')).to.equal('مرصود');
    expect(text(root, '[data-network]')).to.include('Region 1 · صافٍ');
    expect(panel.getBoundingClientRect().right).to.be.at.most(map.getBoundingClientRect().left);
    root.style.inlineSize = '320px';
    expect(panel.getBoundingClientRect().top).to.be.at.least(map.getBoundingClientRect().bottom);
    expect(root.scrollWidth).to.be.at.most(root.clientWidth + 1);
  });

  it('updates the detail panel theme without losing the observation', async () => {
    const { root, playback } = await mount();
    playback.goTo(3);
    await waitUntil(() => text(root, '[data-time]').includes('4/9'));
    const panel = root.querySelector('aside')!;
    root.setAttribute('data-lr-mode', 'light');
    const light = getComputedStyle(panel).backgroundColor;
    root.setAttribute('data-lr-mode', 'dark');
    expect(getComputedStyle(panel).backgroundColor).not.to.equal(light);
    expect(text(root, '[data-time]')).to.include('4/9');
  });
});
