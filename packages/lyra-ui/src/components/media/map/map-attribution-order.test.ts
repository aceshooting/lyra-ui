import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { ControlMapEngine, FakeAttributionControl, FakeMapControl } from '../../../../test/map-control-engine.js';
import { LyraMap, LYRA_MAP_EMPTY_STYLE, type LyraMapControls } from '../../lr-map.js';
import { declaredAttributionMarkup, orderMapAttributions, readMapSourceAttributions } from './map-attribution-order.js';
import { normalizeMapControlOptions } from './map-control-options.js';
import { collectMapExportAttribution } from './map-export-attribution.js';
void LyraMap;

const osm = '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>';
const tiles = 'Tiles © Provider';

/** The renderer's credit pass: custom entries plus collected source credits, shortest first, contained credits dropped. */
function rendererCredits(custom: unknown, sources: readonly string[]): string[] {
  let credits: string[] = Array.isArray(custom) ? custom.map(value => typeof value === 'string' ? value : '') : typeof custom === 'string' ? [custom] : [];
  for (const source of sources) if (!credits.includes(source)) credits.push(source);
  credits = credits.filter(value => value.trim()).sort((a, b) => a.length - b.length);
  return credits.filter((value, index) => !credits.slice(index + 1).some(other => other.includes(value)));
}
function text(markup: string): string {
  const template = document.createElement('template'); template.innerHTML = markup;
  return (template.content.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('map declared attribution order', () => {
  it('lists custom credits in array order before source credits in declaration order', () => {
    const result = orderMapAttributions(['Survey team', 'B'], [osm, tiles], document);
    expect([...result.visible]).to.deep.equal(['Survey team', 'B', osm, tiles]);
    expect(result.suppressed.length).to.equal(0);
  });
  it('drops exact-markup and normalized-text duplicates, keeping the first credit', () => {
    const result = orderMapAttributions(['© OpenStreetMap  contributors', 'Survey'], [osm, 'Survey', `  ${tiles}`, tiles], document);
    expect([...result.visible]).to.deep.equal(['© OpenStreetMap  contributors', 'Survey', `  ${tiles}`]);
    expect([...result.suppressed]).to.deep.equal([osm, tiles]);
  });
  it('places a source credit that leaves an element open after the closed ones', () => {
    const open = '<a href="https://example.com">Open provider';
    expect([...orderMapAttributions(['Custom'], [open, tiles], document).visible]).to.deep.equal(['Custom', tiles, open]);
    expect([...orderMapAttributions([], ['<!-- unterminated', 'Closed <b>bold</b>'], document).visible]).to.deep.equal(['Closed <b>bold</b>', '<!-- unterminated']);
  });
  it('survives the renderer length sort as one entry that absorbs every collected source credit', () => {
    const markup = declaredAttributionMarkup(['Survey team'], [osm, tiles], document);
    // Without a declared order the renderer puts the shorter tile credit first.
    expect(rendererCredits(['Survey team'], [osm, tiles]).map(text)).to.deep.equal(['Survey team', tiles, '© OpenStreetMap contributors']);
    expect(rendererCredits([markup], [osm, tiles])).to.deep.equal([markup]);
    expect(text(markup)).to.equal(`Survey team | © OpenStreetMap contributors | ${tiles}`);
  });
  it('hides a text-duplicate source credit in an inert comment so the renderer cannot re-add it', () => {
    const markup = declaredAttributionMarkup(['© OpenStreetMap contributors'], [osm, tiles], document);
    expect(rendererCredits([markup], [osm, tiles])).to.deep.equal([markup]);
    expect(text(markup)).to.equal(`© OpenStreetMap contributors | ${tiles}`);
    // A duplicate that could end a comment stays visible rather than leaking markup.
    const unsafe = '<b>Survey--team</b>';
    expect(text(declaredAttributionMarkup(['Survey--team'], [unsafe], document))).to.equal('Survey--team | Survey--team');
  });
  it('reads own style and resolved credits in source order without invoking accessors', () => {
    let reads = 0;
    const hidden = Object.defineProperty({}, 'attribution', { get() { reads++; return 'Hidden'; } });
    const peer = {
      getStyle: () => ({ sources: { base: { attribution: tiles }, roads: hidden, osm: { attribution: osm } } }),
      getSource: (id: string) => id === 'roads' ? { attribution: 'Resolved roads' } : {},
    };
    expect([...readMapSourceAttributions(peer)]).to.deep.equal([tiles, 'Resolved roads', osm]);
    expect(reads).to.equal(0);
    expect([...readMapSourceAttributions({ getStyle: () => ({ sources: [] }), getSource: () => ({}) })]).to.deep.equal([]);
    expect([...readMapSourceAttributions({})]).to.deep.equal([]);
  });
  it('admits the declared order separately from native constructor options and rejects unknown orders', () => {
    const declared = normalizeMapControlOptions({ attribution: { attributionOrder: 'declared', customAttribution: 'Survey' } }).controls.get('attribution')!;
    expect(declared.attributionOrder).to.equal('declared');
    expect(Object.keys(declared.options)).to.deep.equal(['customAttribution']);
    const length = normalizeMapControlOptions({ attribution: { attributionOrder: 'length', customAttribution: 'Survey' } }).controls.get('attribution')!;
    const unset = normalizeMapControlOptions({ attribution: { customAttribution: 'Survey' } }).controls.get('attribution')!;
    expect([length.attributionOrder, unset.attributionOrder, length.key === unset.key, declared.key === unset.key]).to.deep.equal([undefined, undefined, true, false]);
    for (const attributionOrder of ['Declared', 1, null]) {
      const result = normalizeMapControlOptions({ attribution: { attributionOrder } });
      expect([result.controls.has('attribution'), result.diagnostics.length]).to.deep.equal([false, 1]);
    }
  });
  it('exports custom credits first in declared order and keeps the existing order when unset', async () => {
    const peer = { getStyle: () => ({ sources: { osm: { attribution: osm }, base: { attribution: tiles } } }), getSource: () => ({}) };
    const sanitizer = async () => ({ sanitize: (value: string) => value });
    const custom = normalizeMapControlOptions({ attribution: { customAttribution: ['Survey team', '© OpenStreetMap contributors'] } }).controls.get('attribution')!.attributionText;
    expect(await collectMapExportAttribution(peer, { document, current: () => true, customAttribution: custom, loadSanitizer: sanitizer, attributionOrder: 'declared' }))
      .to.equal(`Survey team | © OpenStreetMap contributors | ${tiles}`);
    expect(await collectMapExportAttribution(peer, { document, current: () => true, customAttribution: custom, loadSanitizer: sanitizer }))
      .to.equal(`© OpenStreetMap contributors | ${tiles} | Survey team`);
  });
});

const originalContext = HTMLCanvasElement.prototype.getContext;
const originalObserver = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
class CreditsControl extends FakeAttributionControl {
  static readonly created: CreditsControl[] = [];
  constructor(options?: Record<string, unknown>) { super(options); CreditsControl.created.push(this); }
}
async function mount(controls: LyraMapControls) {
  const wrapper = await fixture<HTMLElement>(html`<section style="inline-size:390px"></section>`);
  const element = document.createElement('lr-map') as LyraMap;
  element.style.cssText = 'inline-size:100%;block-size:300px';
  element.engine = 'maplibre'; element.initialization = 'eager'; element.mapStyle = LYRA_MAP_EMPTY_STYLE;
  element.controls = controls;
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
    Map: ControlMapEngine, AttributionControl: CreditsControl, NavigationControl: FakeMapControl,
  });
  wrapper.append(element);
  await waitUntil(() => element.map !== undefined, 'fake map constructed');
  await element.whenControlsReady();
  const map = element.map as unknown as ControlMapEngine;
  return { element, map, control: () => CreditsControl.created.at(-1)! };
}

describe('lr-map declared attribution order', () => {
  beforeEach(() => {
    CreditsControl.created.length = 0;
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
      return id === 'webgl2' ? {} : originalContext.call(this, id as never, ...(rest as []));
    } as typeof originalContext;
  });
  afterEach(() => {
    fixtureCleanup(); HTMLCanvasElement.prototype.getContext = originalContext;
    if (originalObserver) Object.defineProperty(window, 'IntersectionObserver', originalObserver);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
  });

  it('hands the native control one live entry composed from the current style sources', async () => {
    const h = await mount({ attribution: { attributionOrder: 'declared', compact: false, customAttribution: ['Survey team', { label: 'Data', url: 'https://example.com/data' }] } });
    const options = h.control().options!;
    expect(options['compact']).to.equal(false);
    expect(text(options['customAttribution'] as string)).to.equal('Survey team | Data');
    h.map.addSource('osm', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: osm });
    h.map.addSource('base', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: tiles });
    const markup = options['customAttribution'] as string;
    expect(text(markup)).to.equal(`Survey team | Data | © OpenStreetMap contributors | ${tiles}`);
    expect(markup).to.include('rel="noopener noreferrer"');
    expect(rendererCredits([markup], [tiles, osm])).to.deep.equal([markup]);
  });
  it('keeps the admitted custom credits as plain constructor data when no order is declared', async () => {
    const h = await mount({ attribution: { customAttribution: ['Survey team', 'B'] } });
    const descriptor = Object.getOwnPropertyDescriptor(h.control().options!, 'customAttribution')!;
    expect([Object.hasOwn(descriptor, 'value'), descriptor.value]).to.deep.equal([true, ['Survey team', 'B']]);
  });
  it('replaces the control when the declared order changes', async () => {
    const h = await mount({ attribution: { customAttribution: 'Survey team' } });
    const first = h.control();
    h.element.controls = { attribution: { customAttribution: 'Survey team', attributionOrder: 'declared' } };
    await h.element.whenControlsReady();
    expect([h.control() === first, first.removed]).to.deep.equal([false, true]);
    expect(Object.hasOwn(Object.getOwnPropertyDescriptor(h.control().options!, 'customAttribution')!, 'get')).to.equal(true);
  });
  it('falls back to the admitted custom credits when the style cannot be read', async () => {
    const h = await mount({ attribution: { attributionOrder: 'declared', customAttribution: ['Survey team', 'B'] } });
    h.map.getStyle = () => { throw new Error('native diagnostic sentinel'); };
    expect(text(h.control().options!['customAttribution'] as string)).to.equal('Survey team | B');
  });
});
