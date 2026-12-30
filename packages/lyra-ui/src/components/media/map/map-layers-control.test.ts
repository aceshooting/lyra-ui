import { expect, fixture, fixtureCleanup, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { activateNonmodalOverlay } from '../../../internal/nonmodal-overlay-manager.js';
import { ControlMapEngine, installWebgl2Stub, type FakeMapControl } from '../../../../test/map-test-harness.js';
import '../../lr-map.js';
import { loadedLayersControlModule } from './map-presentation.js';
import { projectMapLayers } from './map-layers-control.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap, type LyraMapLayerChangeDetail, type LyraMapLayersControlOptions } from '../../lr-map.js';

type CornerControl = FakeMapControl & { onAdd?(): HTMLElement; onRemove?(): void };
class CornerMap extends ControlMapEngine {
  static override initialReady = true;
  private readonly chrome = document.createElement('div');

  constructor(options: Record<string, unknown>) {
    super(options);
    this.chrome.className = 'maplibregl-control-container';
    for (const edge of ['top', 'bottom']) {
      const row = document.createElement('div');
      row.className = 'map-control-row map-control-row-' + edge;
      for (const side of ['left', 'right']) {
        const corner = document.createElement('div');
        corner.className = `maplibregl-ctrl-${edge}-${side}`;
        row.append(corner);
      }
      this.chrome.append(row);
    }
    (options['container'] as HTMLElement).append(this.chrome, this.canvas);
  }

  override addControl(control: CornerControl, position = 'bottom-right'): void {
    super.addControl(control);
    const item = control.onAdd?.();
    if (item) this.chrome.querySelector('.maplibregl-ctrl-' + position)!.append(item);
  }

  override removeControl(control: CornerControl): void {
    control.onRemove?.();
    super.removeControl(control);
  }

  override remove(): void {
    this.chrome.remove();
    this.canvas.remove();
    super.remove();
  }
}

const overlays = (visible = true) => [{
  id: 'networks', label: 'Networks',
  overlays: [{ id: 'trails', label: 'Trails', visible, picker: {
    label: 'Trail type', value: 'all', choices: [{ id: 'all', label: 'All trails' }, { id: 'easy', label: 'Easy trails' }],
  } }, { id: 'survey', label: 'Survey', visible: true, disabled: true }],
}];
const layers: LyraMapLayersControlOptions = {
  basemap: 'streets',
  basemaps: [{ id: 'streets', label: 'Streets' }, { id: 'terrain', label: 'Terrain' }],
  groups: overlays(),
};

let restoreWebgl2: (() => void) | undefined;
beforeEach(() => {
  restoreWebgl2 = installWebgl2Stub();
});
afterEach(() => {
  fixtureCleanup();
  restoreWebgl2?.();
  restoreWebgl2 = undefined;
});

async function mount(directory?: LyraMapLayersControlOptions, parent?: ShadowRoot): Promise<LyraMap> {
  const wrapper = parent ?? await fixture<HTMLDivElement>(html`<div></div>`);
  const map = document.createElement('lr-map');
  map.style.inlineSize = '320px';
  map.style.blockSize = '360px';
  map.engine = 'maplibre';
  map.initialization = 'eager';
  map.mapStyle = LYRA_MAP_EMPTY_STYLE;
  map.controls = { attribution: false, ...(directory ? { layers: directory } : {}) };
  map.legend = [{ color: 'blue', label: 'Existing legend' }];
  map.legendPlacement = 'bottom-end';
  map.legendClearance = 'corner';
  (map as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({ Map: CornerMap });
  wrapper.append(map);
  await waitUntil(() => map.map !== undefined);
  await map.updateComplete;
  return map;
}

it('fails controls readiness while the layers control cannot be loaded or installed, and tries again', async () => {
  const map = await mount();
  await map.whenControlsReady();
  const outcome = () => map.whenControlsReady().then(() => 'ready', (error: Error) => error.name);
  const assign = () => { map.controls = { attribution: false, layers: { ...layers } }; };
  const { view } = map['session'], lazyPart = view.lazyPart.bind(view);
  expect(loadedLayersControlModule() === undefined, 'the first test that needs the control').to.equal(true);
  view.lazyPart = async <T>(name: string, work: Promise<T | undefined>) => { await work; return lazyPart<T>(name, Promise.resolve(undefined)); };
  assign();
  expect(await outcome()).to.equal('MapReadinessError');
  view.lazyPart = lazyPart;
  // The update that shows the failure has tried again already.
  map.controls = { attribution: false };
  await map.whenControlsReady();
  const peer = map.map as unknown as CornerMap, add = peer.addControl.bind(peer);
  peer.addControl = () => { throw new Error('refused'); };
  assign();
  expect(await outcome()).to.equal('MapReadinessError');
  peer.addControl = add;
  assign();
  expect(await outcome()).to.equal('ready');
  expect(map.shadowRoot!.querySelectorAll('[part="layers-control"]').length).to.equal(1);
});

it('uses native groups and emits a controlled choice only when the user changes a value', async () => {
  const map = await mount(layers);
  const root = map.shadowRoot!;
  const trigger = root.querySelector<HTMLElement>('[part="layers-trigger"]')!;
  expect(trigger.textContent).to.equal('Layers');
  trigger.click();
  const panel = root.querySelector<HTMLElement>('[part="layers-panel"]')!;
  expect(panel.querySelector('fieldset legend')?.textContent).to.equal('Basemap');
  await expect(map).to.be.accessible();
  const [streets, terrain] = panel.querySelectorAll<HTMLInputElement>('input[name="basemap"]');
  const [trails, survey] = panel.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
  const changes: LyraMapLayerChangeDetail[] = [];
  map.addEventListener('lr-map-layer-change', (event) => {
    expect(Object.isFrozen(event.detail)).to.equal(true);
    changes.push(event.detail);
  });
  expect(streets!.checked).to.equal(true);
  terrain!.click();
  expect(streets!.checked).to.equal(true);
  expect(terrain!.checked).to.equal(false);
  survey!.click();
  trails!.click();
  expect(trails!.checked).to.equal(true);
  const secondary = panel.querySelector('details')!;
  secondary.querySelector('summary')!.click();
  const easy = secondary.querySelectorAll<HTMLInputElement>('input')[1]!;
  easy.click();
  expect(easy.checked).to.equal(false);
  await focusByKeyboard(easy);
  await sendKeys({ press: 'Escape' });
  expect(secondary.open).to.equal(false);
  expect(root.activeElement === secondary.querySelector('summary')).to.equal(true);
  await sendKeys({ press: 'Escape' });
  expect(root.activeElement === trigger).to.equal(true);
  expect(trigger.closest('details')?.open).to.equal(false);
  expect(changes).to.deep.equal([
    { kind: 'basemap', id: 'terrain' },
    { kind: 'overlay', id: 'trails', visible: false },
    { kind: 'picker', id: 'trails', value: 'easy' },
  ]);

  map.controls = { attribution: false, layers: { ...layers, basemap: 'terrain', groups: overlays(false) } };
  await map.updateComplete;
  expect(terrain!.checked).to.equal(true);
  expect(trails!.checked).to.equal(false);
  expect(changes.length).to.equal(3);
  map.strings = { mapLayers: 'Map display', mapBasemap: 'Background map' };
  await map.updateComplete;
  expect(trigger.textContent).to.equal('Map display');
  expect(panel.querySelector('fieldset legend')?.textContent).to.equal('Background map');
});

it('reserves the open corner for the legend at 320px in either direction and removes it when unset', async () => {
  const map = await mount();
  const root = map.shadowRoot!;
  expect(root.querySelectorAll('[part="layers-control"]').length).to.equal(0);
  map.controls = { attribution: false, layers };
  await map.updateComplete;
  const control = root.querySelector<HTMLElement>('[part="layers-control"]')!;
  const trigger = control.querySelector('summary')!;
  const legend = root.querySelector<HTMLElement>('[part="legend"]')!;
  for (const dir of ['ltr', 'rtl']) {
    map.dir = dir;
    await map.updateComplete;
    await waitUntil(() => legend.getBoundingClientRect().bottom <= control.getBoundingClientRect().top + 1);
    const closedBottom = legend.getBoundingClientRect().bottom;
    trigger.click();
    await waitUntil(() => closedBottom - legend.getBoundingClientRect().bottom > 24);
    const viewport = map.getBoundingClientRect();
    const box = control.getBoundingClientRect();
    expect(box.left).to.be.at.least(viewport.left);
    expect(box.right).to.be.at.most(viewport.right);
    expect(legend.getBoundingClientRect().bottom).to.be.at.most(box.top + 1);
    trigger.click();
    await waitUntil(() => Math.abs(legend.getBoundingClientRect().bottom - closedBottom) < 1);
  }
  map.controls = { attribution: false, layers: { ...layers, position: 'top-left' } };
  await map.updateComplete;
  expect(root.querySelectorAll('.maplibregl-ctrl-top-left [part="layers-control"]').length).to.equal(1);
  map.setAttribute('disabled', '');
  await waitUntil(() => root.querySelector('[part="layers-control"] details')?.hasAttribute('inert') === true);
  map.controls = { attribution: false, layers: false };
  await map.updateComplete;
  expect(root.querySelectorAll('[part="layers-control"]').length).to.equal(0);
});

it('retires an empty layer directory and restores only the newly supplied choices', async () => {
  const map = await mount(layers);
  const root = map.shadowRoot!;
  const changes: LyraMapLayerChangeDetail[] = [];
  map.addEventListener('lr-map-layer-change', event => changes.push(event.detail));
  root.querySelector<HTMLElement>('[part="layers-trigger"]')!.click();
  const previous = root.querySelector<HTMLInputElement>('input[name="basemap"]:not(:checked)')!;
  const group = { id: 'networks', label: 'Networks' };
  const entry = { id: 'coverage', label: 'Coverage', toggle: false as const };
  map.controls = { attribution: false, layers: { groups: [
    { ...group, overlays: [{ ...entry, picker: { choices: [] } }] },
  ] } };
  await map.updateComplete;
  await waitUntil(() => !previous.isConnected);
  expect(root.querySelector('[part="layers-trigger"]') === null).to.equal(true);
  previous.click();
  expect(changes).to.deep.equal([]);
  map.controls = { attribution: false, layers: { groups: [
    { ...group, overlays: [{ ...entry, picker: { value: 'all', choices: [
      { id: 'all', label: 'All areas' }, { id: 'local', label: 'Local area' },
    ] } }] },
  ] } };
  await map.updateComplete;
  const trigger = root.querySelector<HTMLElement>('[part="layers-trigger"]')!;
  trigger.click();
  const picker = root.querySelector<HTMLDetailsElement>('details.map-layers-picker')!;
  picker.querySelector('summary')!.click();
  const choices = [...picker.querySelectorAll<HTMLInputElement>('input')];
  expect(choices.map(choice => choice.checked)).to.deep.equal([true, false]);
  choices[1]!.click();
  expect(changes).to.have.length(1);
  expect(changes[0]).to.deep.equal({ kind: 'picker', id: 'coverage', value: 'local' });
});

const PIN = { path: 'M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Z', mode: 'stroke' as const };
const settings = (pois: boolean, kinds: readonly string[], tier = 'auto'): LyraMapLayersControlOptions => ({
  basemap: 'map',
  basemaps: [{ id: 'map', label: 'Map', icon: PIN }, { id: 'satellite', label: 'Satellite' }],
  groups: [{ id: 'overlays', label: 'Overlays', overlays: [
    { id: 'regions', label: 'Regions', toggle: false, picker: { value: tier, choices: [
      { id: 'auto', label: 'Automatic' }, { id: 'district', label: 'District' },
    ] } },
    { id: 'pois', label: 'Points of interest', visible: pois, picker: { label: 'Kinds', multiple: true, values: kinds, disabled: !pois,
      choices: [{ id: 'shop', label: 'Shops', color: 'rgb(200, 0, 0)' }, { id: 'office', label: 'Offices', color: 'not a color' },
        { id: 'museum', label: 'Museums', icon: { path: '<script>' } }] } },
  ] }],
});

it('renders standalone, multiple and independently disabled pickers with glyphs and the current value', async () => {
  const map = await mount(settings(false, ['shop', 'museum', 'ghost']));
  const root = map.shadowRoot!;
  root.querySelector<HTMLElement>('[part="layers-trigger"]')!.click();
  const panel = root.querySelector<HTMLElement>('[part="layers-panel"]')!;
  const [regions, kinds] = panel.querySelectorAll<HTMLDetailsElement>('details.map-layers-picker');
  expect(regions!.closest('div')!.querySelectorAll('input[type="checkbox"]').length).to.equal(0);
  expect(regions!.querySelector('summary')!.textContent).to.equal('RegionsAutomatic');
  const kindsTrigger = kinds!.querySelector('summary')!;
  expect(kindsTrigger.textContent).to.equal('Kinds');
  expect(kindsTrigger.getAttribute('aria-disabled')).to.equal('true');
  try {
    if (await enterForcedColors()) {
      expect(getComputedStyle(kindsTrigger).color, 'gray').to.not.equal(getComputedStyle(regions!.querySelector('summary')!).color);
    }
  } finally {
    await setForcedColors('none');
  }
  kindsTrigger.click();
  expect(kinds!.open).to.equal(false);
  expect(panel.querySelectorAll('input[name="basemap"]')[0]!.parentElement!.querySelectorAll('svg path').length).to.equal(1);
  const boxes = () => [...kinds!.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
  expect(boxes().map(box => [box.checked, box.disabled])).to.deep.equal([[true, true], [false, true], [true, true]]);
  const overlay = kinds!.parentElement!.querySelector<HTMLInputElement>(':scope > label input')!;
  expect(overlay.disabled).to.equal(false);
  const swatches = kinds!.querySelectorAll<HTMLElement>('.map-layers-swatch');
  expect(swatches.length).to.equal(1);
  expect(getComputedStyle(swatches[0]!).backgroundColor).to.equal('rgb(200, 0, 0)');
  await setForcedColors('active');
  try {
    if (matchMedia('(forced-colors: active)').matches) {
      expect(getComputedStyle(swatches[0]!).backgroundColor, 'the color key stays').to.equal('rgb(200, 0, 0)');
    }
  } finally {
    await setForcedColors('none');
  }
  expect(kinds!.querySelectorAll('svg').length).to.equal(0);
  await expect(map).to.be.accessible();

  const changes: LyraMapLayerChangeDetail[] = [];
  map.addEventListener('lr-map-layer-change', event => changes.push(event.detail));
  const selectedKinds = ['shop', 'museum'];
  map.controls = { attribution: false, layers: settings(true, selectedKinds, 'district') };
  await map.updateComplete;
  expect(regions!.querySelector('summary')!.textContent).to.equal('RegionsDistrict');
  expect(boxes().map(box => box.disabled)).to.deep.equal([false, false, false]);
  expect(kindsTrigger.getAttribute('aria-disabled')).to.equal('false');
  kinds!.querySelector('summary')!.click();
  await focusByKeyboard(boxes()[1]!);
  await sendKeys({ press: 'Space' });
  expect(boxes()[1]!.checked).to.equal(false);
  const choice = changes[0];
  if (choice?.kind !== 'picker' || !('values' in choice)) throw new Error('Expected a multiple-picker change.');
  expect(Object.isFrozen(choice)).to.equal(true);
  expect(Object.isFrozen(choice.values)).to.equal(true);
  expect(choice.values === selectedKinds).to.equal(false);
  expect(selectedKinds).to.deep.equal(['shop', 'museum']);
  selectedKinds.push('office');
  boxes()[0]!.click();
  expect(boxes()[0]!.checked).to.equal(true);
  regions!.querySelector('summary')!.click();
  regions!.querySelector<HTMLInputElement>('input[type="radio"]')!.click();
  expect(changes).to.deep.equal([
    { kind: 'picker', id: 'pois', value: 'office', selected: true, values: ['shop', 'office', 'museum'] },
    { kind: 'picker', id: 'pois', value: 'shop', selected: false, values: ['museum'] },
    { kind: 'picker', id: 'regions', value: 'auto' },
  ]);

  map.dir = 'rtl';
  await map.updateComplete;
  const label = swatches[0]!.parentElement!.querySelector('span:not(.map-layers-swatch)')!;
  await waitUntil(() => swatches[0]!.getBoundingClientRect().left > label.getBoundingClientRect().right - 1,
    'the swatch leads the label at the inline start in RTL');
  map.controls = { attribution: false, layers: settings(false, ['shop']) };
  await map.updateComplete;
  expect(kinds!.open).to.equal(false);
});

it('distinguishes choices from sibling presses through nested closed application roots', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const outer = wrapper.attachShadow({ mode: 'closed' });
  const innerHost = document.createElement('div');
  outer.append(innerHost);
  const inner = innerHost.attachShadow({ mode: 'closed' });
  const map = await mount(layers, inner);
  const root = map.shadowRoot!;
  const details = root.querySelector<HTMLDetailsElement>('[part="layers-control"] > details')!;
  const press = (target: EventTarget) => target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  const innerSibling = document.createElement('button');
  const outerSibling = document.createElement('button');
  inner.append(innerSibling);
  outer.append(outerSibling);
  for (const outside of [innerSibling, outerSibling, inner.host, outer.host]) {
    const opened = oneEvent(details, 'toggle');
    details.open = true;
    await opened;
    press(root.querySelector('[part="layers-panel"] input')!);
    expect(details.open).to.equal(true);
    const closed = oneEvent(details, 'toggle');
    press(outside);
    expect(details.open).to.equal(false);
    await closed;
  }
});

it('keeps the open control responsive to inside and outside presses after moving between closed roots', async () => {
  const first = (await fixture<HTMLDivElement>(html`<div></div>`)).attachShadow({ mode: 'closed' });
  const second = (await fixture<HTMLDivElement>(html`<div></div>`)).attachShadow({ mode: 'closed' });
  const sibling = document.createElement('button');
  second.append(sibling);
  const map = await mount(layers, first);
  await map.whenControlsReady();
  const details = map.shadowRoot!.querySelector<HTMLDetailsElement>('[part="layers-control"] > details')!;
  const opened = oneEvent(details, 'toggle');
  details.open = true;
  await opened;
  const marker = 'data-lr-open-overlay-descendant';
  expect(first.host.getAttribute(marker)).to.equal('open');
  const upperHost = await fixture<HTMLElement>(html`<div><button>Newer panel</button></div>`);
  const button = await fixture<HTMLButtonElement>(html`<button>Keep focus</button>`);
  await focusByKeyboard(button);
  const upper = activateNonmodalOverlay({ host: upperHost, panel: () => upperHost, onEscape: () => {}, restoreFocusTo: null });
  try {
    second.append(map);
    await map.updateComplete;
    expect([first.host.getAttribute(marker), second.host.getAttribute(marker)]).to.deep.equal([null, 'open']);
    expect(upper.isTopmost(), 'moving an older control keeps the open order').to.equal(true);
    expect(document.activeElement === button, 'moving the control keeps outside focus').to.equal(true);
  } finally {
    upper.deactivate({ restoreFocus: false });
  }
  expect(document.activeElement === button, 'closing the newer panel keeps outside focus').to.equal(true);
  expect(details.isConnected && details.open, 'the move preserves the open control').to.equal(true);
  const press = (target: EventTarget) => target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  press(details.querySelector('[part="layers-panel"] input')!);
  expect(details.open, 'choice inside the moved control').to.equal(true);
  const closed = oneEvent(details, 'toggle');
  press(sibling);
  expect(details.open, 'sibling in the new closed root').to.equal(false);
  await closed;
  expect(second.host.hasAttribute(marker)).to.equal(false);
  expect(document.activeElement === button).to.equal(true);
});

it('closes the open control on a press outside it, but not inside it', async () => {
  const map = await mount(layers);
  const root = map.shadowRoot!;
  const details = root.querySelector<HTMLDetailsElement>('[part="layers-control"] > details')!;
  const opened = oneEvent(details, 'toggle');
  root.querySelector<HTMLElement>('[part="layers-trigger"]')!.click();
  await opened;
  const press = (target: EventTarget) => target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  press(root.querySelector('[part="layers-panel"] input')!);
  expect(details.open).to.equal(true);
  const closed = oneEvent(details, 'toggle');
  press(document.body);
  expect(details.open).to.equal(false);
  await closed;
  press(document.body);
  expect(details.open).to.equal(false);
});

it('releases a layers control the renderer rejects after attaching it, and installs it on a later accepted assignment', async () => {
  class RejectingMap extends CornerMap {
    static reject = true;
    rejected: CornerControl | undefined;
    override addControl(control: CornerControl, position?: string): void {
      super.addControl(control, position);
      const attached = (this.options['container'] as HTMLElement).querySelector('[part="layers-control"]');
      if (RejectingMap.reject && attached) { this.rejected = control; throw new Error('Renderer rejected the control'); }
    }
  }
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const map = document.createElement('lr-map');
  map.style.inlineSize = '320px';
  map.style.blockSize = '360px';
  map.engine = 'maplibre';
  map.initialization = 'eager';
  map.mapStyle = LYRA_MAP_EMPTY_STYLE;
  map.controls = { attribution: false, layers };
  (map as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({ Map: RejectingMap });
  wrapper.append(map);
  await waitUntil(() => map.map !== undefined);
  await map.updateComplete;
  const root = map.shadowRoot!;
  const peer = map.map as unknown as RejectingMap;
  expect(root.querySelector('[part="layers-control"]') === null, 'the half-attached control DOM is released').to.equal(true);
  expect(peer.rejected !== undefined, 'the renderer saw the layers control').to.equal(true);
  expect(peer.controls.has(peer.rejected!), 'no rejected control stays registered with the renderer').to.equal(false);
  const registered = peer.controls.size;

  RejectingMap.reject = false;
  map.controls = { attribution: false, layers: { ...layers, basemap: 'terrain' } };
  await map.updateComplete;
  await waitUntil(() => root.querySelector('[part="layers-control"]') !== null, 'the accepted control renders');
  expect(peer.controls.size, 'exactly the one accepted control is registered').to.equal(registered + 1);
  const terrain = root.querySelectorAll<HTMLInputElement>('[part="layers-panel"] input[name="basemap"]')[1]!;
  expect(terrain.checked, 'the later assignment, not the rejected one, is rendered').to.equal(true);
});

it('closes the open control when the map becomes inert', async () => {
  const map = await mount(layers);
  const root = map.shadowRoot!;
  const details = root.querySelector<HTMLDetailsElement>('[part="layers-control"] > details')!;
  const opened = oneEvent(details, 'toggle');
  root.querySelector<HTMLElement>('[part="layers-trigger"]')!.click();
  await opened;
  map.inert = true;
  await waitUntil(() => !details.open, 'a blocked map closes its layers control');
  map.inert = false;
  await map.updateComplete;
  expect(details.open).to.equal(false);
  expect(details.inert).to.equal(false);
});

it('gives disabled layer choices a disabled affordance and outlines hovered controls under forced colors', async () => {
  const map = await mount(layers);
  map.style.setProperty('--lr-transition-fast', '0s');
  const root = map.shadowRoot!;
  const trigger = root.querySelector<HTMLElement>('[part="layers-trigger"]')!;
  const details = root.querySelector<HTMLDetailsElement>('[part="layers-control"] > details')!;
  const opened = oneEvent(details, 'toggle');
  trigger.click();
  await opened;
  const disabled = [...root.querySelectorAll<HTMLElement>('.map-layers-option')].find(option => option.querySelector('input:disabled'))!;
  expect(getComputedStyle(disabled).cursor).to.equal('not-allowed');
  expect(Number(getComputedStyle(disabled).opacity)).to.be.below(1);
  const rest = getComputedStyle(disabled).backgroundColor;
  await resetMouse();
  try {
    await hoverUntilMatched(disabled, 'disabled choice receives hover');
    expect(getComputedStyle(disabled).backgroundColor).to.equal(rest);
    await setForcedColors('active');
    await hoverUntilMatched(trigger, 'trigger receives hover');
    await waitUntil(() => getComputedStyle(trigger).outlineStyle === 'solid', 'forced-colors hover outline');
  } finally {
    await setForcedColors('none');
    await resetMouse();
  }
});

it('projects a directory holding revoked arrays without throwing', () => {
  const revoked = () => { const { proxy, revoke } = Proxy.revocable<unknown[]>([], {}); revoke(); return proxy; };
  const directory = { basemaps: revoked(), groups: [{ id: 'g', label: 'Group', overlays: [
    { id: 'o', label: 'Overlay', picker: { multiple: true, values: revoked(), choices: [{ id: 'a', label: 'A' }] } },
    { id: 'p', label: 'Other', overlays: revoked(), picker: { choices: revoked() } },
  ] }, { id: 'h', label: 'Hidden', overlays: revoked() }] };
  let result: ReturnType<typeof projectMapLayers>;
  expect(() => { result = projectMapLayers(directory, 'Layers', 'Basemap', false); }).not.to.throw();
  expect(result!.basemaps).to.deep.equal([]);
  expect(result!.groups[0]!.overlays.map(entry => entry.id)).to.deep.equal(['o', 'p']);
});

it('styles the trigger of a disabled control as disabled', async () => {
  const map = await mount(layers);
  const root = map.shadowRoot!;
  const trigger = root.querySelector<HTMLElement>('[part="layers-trigger"]')!;
  expect(Number(getComputedStyle(trigger).opacity)).to.equal(1);
  map.setAttribute('disabled', '');
  await waitUntil(() => root.querySelector('[part="layers-control"] details')?.hasAttribute('inert') === true);
  expect(getComputedStyle(trigger).cursor).to.equal('not-allowed');
  expect(Number(getComputedStyle(trigger).opacity)).to.be.below(1);
});

it('keeps the layers panel open for an Escape that is already handled, composing or modified', async () => {
  const map = await mount(layers);
  const details = map.shadowRoot!.querySelector<HTMLDetailsElement>('details:has([part="layers-trigger"])')!;
  details.open = true;
  const escape = (init: KeyboardEventInit, handled = false): boolean => {
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true, ...init });
    if (handled) event.preventDefault();
    details.querySelector('input')!.dispatchEvent(event);
    return details.open;
  };
  expect(escape({}, true)).to.equal(true);
  expect(escape({ isComposing: true })).to.equal(true);
  expect(escape({ ctrlKey: true })).to.equal(true);
  expect(escape({})).to.equal(false);
});

it('defers outside presses and Escape to a higher overlay and closes on Escape from the map canvas', async () => {
  const map = await mount(layers);
  const root = map.shadowRoot!;
  const details = root.querySelector<HTMLDetailsElement>('[part="layers-control"] > details')!;
  const opened = oneEvent(details, 'toggle');
  root.querySelector<HTMLElement>('[part="layers-trigger"]')!.click();
  await opened;
  expect(details.open).to.equal(true);

  const upperHost = document.createElement('div');
  const upperPanel = document.createElement('div');
  upperHost.append(upperPanel);
  document.body.append(upperHost);
  let upperEscaped = 0;
  const upper = activateNonmodalOverlay({
    host: upperHost,
    panel: () => upperPanel,
    onEscape: () => { upperEscaped += 1; upper.deactivate({ restoreFocus: false }); },
    restoreFocusTo: null,
  });
  try {
    // Clicking inside a higher overlay does not close the layers panel underneath.
    upperPanel.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    expect(details.open).to.equal(true);
    // Escape routes to the higher overlay first without closing the layers panel.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
    expect(upperEscaped).to.equal(1);
    expect(details.open).to.equal(true);
  } finally {
    upper.deactivate({ restoreFocus: false });
    upperHost.remove();
  }

  // With the layers panel topmost again, Escape from the map canvas outside <details> closes it.
  const canvas = map.map!.getCanvas();
  canvas.tabIndex = 0;
  canvas.focus();
  const closed = oneEvent(details, 'toggle');
  canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
  expect(details.open).to.equal(false);
  await closed;
});
