import { expect, fixtureCleanup, nextFrame, waitUntil } from '@open-wc/testing';
import { setColorScheme } from '../../../../test/wtr-media.js';
import { AnchorMapEngine, mountMap, restoreMapEnvironment, stubMapEnvironment } from '../../../../test/map-anchors.js';
import { LYRA_MAP_EMPTY_STYLE } from '../../lr-map.js';

class RecordingSchemeEngine extends AnchorMapEngine {
  readonly styles: unknown[] = [];

  override setStyle(style?: unknown): this {
    this.styles.push(style);
    return super.setStyle();
  }
}

function layerName(style: unknown): string | undefined {
  return (style as { layers?: readonly { id: string }[] } | undefined)?.layers?.[0]?.id;
}

describe('map basemap scheme selection', () => {
  beforeEach(stubMapEnvironment);
  afterEach(() => { fixtureCleanup(); restoreMapEnvironment(); });

  it('keeps the most recent dark basemap when reflection reentrantly replaces its input', async () => {
    const day = { ...LYRA_MAP_EMPTY_STYLE, layers: [{ id: 'day', type: 'background' }] };
    const night = { ...LYRA_MAP_EMPTY_STYLE, layers: [{ id: 'night', type: 'background' }] };
    const { map, engine } = await mountMap(el => {
      el.style.colorScheme = 'dark';
      el.mapStyle = day;
    }, RecordingSchemeEngine);
    const native = engine as RecordingSchemeEngine;
    expect(layerName(native.options['style'])).to.equal('day');
    let replaced = false;
    map.mapStyleDark = new Proxy({ ...day, layers: [{ id: 'obsolete', type: 'background' }] }, {
      ownKeys(target) {
        if (!replaced) { replaced = true; map.mapStyleDark = night; }
        return Reflect.ownKeys(target);
      },
    });
    await waitUntil(() => layerName(native.styles.at(-1)) === 'night');
    expect(replaced).to.equal(true);
    expect(native.styles.map(layerName)).to.deep.equal(['night']);
    expect(layerName(map.mapStyleDark)).to.equal('night');
  });

  it('uses the nearest explicit scope when CSS leaves the scheme open, and returns to the system preference', async () => {
    const previous = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    const light = { ...LYRA_MAP_EMPTY_STYLE, layers: [{ id: 'day', type: 'background' }] };
    const dark = { ...LYRA_MAP_EMPTY_STYLE, layers: [{ id: 'night', type: 'background' }] };
    try {
      await setColorScheme('light');
      const { map, engine, wrapper } = await mountMap(el => {
        el.style.colorScheme = 'light dark';
        el.mapStyle = light;
        el.mapStyleDark = dark;
      }, RecordingSchemeEngine);
      const native = engine as RecordingSchemeEngine;
      const current = () => layerName(native.styles.at(-1) ?? native.options['style']);
      expect(current()).to.equal('day');

      wrapper.setAttribute('data-lr-mode', 'dark');
      await waitUntil(() => current() === 'night', 'dark scope selects the dark basemap');
      const retained = native.styles.length;
      map.mapStyleDark = dark;
      map.mapStyleDark = map.mapStyleDark;
      await map.updateComplete;
      await nextFrame();
      expect(native.styles.length).to.equal(retained);

      map.setAttribute('data-lr-mode', 'system');
      await waitUntil(() => current() === 'day', 'nested system scope follows the light system preference');
      await setColorScheme('dark');
      await waitUntil(() => current() === 'night', 'system preference updates the same map');
      map.mapStyleDark = undefined;
      await waitUntil(() => current() === 'day', 'removing dark style restores the light fallback');
      expect(map.map === engine).to.equal(true);
    } finally { await setColorScheme(previous); }
  });
});
