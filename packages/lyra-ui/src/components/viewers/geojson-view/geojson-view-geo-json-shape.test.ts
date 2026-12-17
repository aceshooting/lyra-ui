import { twoFrames } from '../../../../test/frames.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-geojson-viewer.js';
import '../../../translations/ar/viewers.js';
import '../../../translations/ar/media.js';
import '../../../translations/ar/shared.js';
import { LyraMap } from '../../media/map/map.class.js';
import { LyraGeoJsonViewer } from './geojson-viewer.class.js';
import { GEOJSON_URL, OriginalIntersectionObserver, TestIntersectionObserver, stubFetch } from '../../../../test/geojson-view-fixtures.js';

beforeEach(() => {
  (
    window as unknown as { IntersectionObserver: typeof IntersectionObserver }
  ).IntersectionObserver =
    TestIntersectionObserver as unknown as typeof IntersectionObserver;
});

afterEach(() => {
  (
    window as unknown as { IntersectionObserver: typeof IntersectionObserver }
  ).IntersectionObserver = OriginalIntersectionObserver;
});

describe('GeoJSON shape validation and coordinate extraction', () => {
  it('rejects a top-level JSON value that is not an object (a bare primitive) as invalid GeoJSON', async () => {
    stubFetch(42); // JSON.parse('42') === 42, a number -- typeof !== 'object'
    const el = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    const eventPromise = oneEvent(el, 'lr-render-error');
    await eventPromise;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="error"]')!.textContent
    ).to.equal('This file is not valid GeoJSON.');
  });

  it('rejects top-level JSON null as invalid GeoJSON', async () => {
    stubFetch(null); // JSON.parse('null') === null
    const el = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    const eventPromise = oneEvent(el, 'lr-render-error');
    await eventPromise;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="error"]')!.textContent
    ).to.equal('This file is not valid GeoJSON.');
  });

  it('treats a bare Feature (not wrapped in a FeatureCollection) as a single feature and fits the view to its geometry', async () => {
    stubFetch({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [10, 20] },
      properties: {},
    });
    const el = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="status"]') != null,
      'geojson-view never reached the loaded state',
      { timeout: 2000 }
    );
    expect(
      el.shadowRoot!.querySelector('[part="status"]')!.textContent
    ).to.equal('1 feature');
    const map = el.shadowRoot!.querySelector('lr-map') as unknown as HTMLElement & {
      center: [number, number];
      zoom: number;
    };
    expect(map.center).to.deep.equal([10, 20]);
    expect(map.zoom).to.equal(18);
  });

  it('treats a bare geometry (not a Feature or FeatureCollection) as a single feature and fits the view to it', async () => {
    stubFetch({ type: 'Point', coordinates: [5, 6] });
    const el = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="status"]') != null,
      'geojson-view never reached the loaded state',
      { timeout: 2000 }
    );
    expect(
      el.shadowRoot!.querySelector('[part="status"]')!.textContent
    ).to.equal('1 feature');
    const map = el.shadowRoot!.querySelector('lr-map') as unknown as HTMLElement & {
      center: [number, number];
      zoom: number;
    };
    expect(map.center).to.deep.equal([5, 6]);
    expect(map.zoom).to.equal(18);
  });

  it("flattens a top-level GeometryCollection's nested geometries when computing the bounding box", async () => {
    stubFetch({
      type: 'GeometryCollection',
      geometries: [
        { type: 'Point', coordinates: [1, 2] },
        {
          type: 'LineString',
          coordinates: [
            [3, 4],
            [5, 6],
          ],
        },
      ],
    });
    const el = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="status"]') != null,
      'geojson-view never reached the loaded state',
      { timeout: 2000 }
    );
    const map = el.shadowRoot!.querySelector('lr-map') as unknown as HTMLElement & {
      center: [number, number];
      zoom: number;
    };
    // bbox spans lng [1,5] / lat [2,6] across the Point plus both LineString vertices.
    expect(map.center).to.deep.equal([3, 4]);
    expect(map.zoom).to.equal(5);
  });

  it('rejects a Feature with no geometry member', async () => {
    stubFetch({ type: 'Feature', properties: { name: 'Empty' } });
    const el = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="error"]') !== null
    );
    expect(
      el.shadowRoot!.querySelector('[part="error"]')!.textContent
    ).to.equal('This file is not valid GeoJSON.');
  });

  it('rejects a FeatureCollection with no features array', async () => {
    stubFetch({ type: 'FeatureCollection' });
    const el = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="error"]') !== null
    );
    expect(
      el.shadowRoot!.querySelector('[part="error"]')!.textContent
    ).to.equal('This file is not valid GeoJSON.');
  });

  it('rejects malformed coordinate shapes and enforces a coordinate ceiling', async () => {
    stubFetch({ type: 'Point', coordinates: [10] });
    const malformed = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => malformed.shadowRoot!.querySelector('[part="error"]') !== null
    );

    stubFetch({
      type: 'MultiPoint',
      coordinates: Array.from({ length: 10001 }, (_unused, index) => [
        index % 180,
        0,
      ]),
    });
    const oversized = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => oversized.shadowRoot!.querySelector('[part="error"]') !== null
    );
    expect(
      oversized.shadowRoot!.querySelector('[part="error"]')!.textContent
    ).to.equal('This document is too large to preview.');
  });

  it('accepts a MultiPoint containing a single valid position', async () => {
    stubFetch({ type: 'MultiPoint', coordinates: [[10, 20]] });
    const el = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-map') !== null,
      'single-point MultiPoint was rejected',
      { timeout: 2000 }
    );
  });

  it('accepts every bounded GeoJSON geometry shape in a FeatureCollection', async () => {
    stubFetch({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: null,
          geometry: {
            type: 'LineString',
            coordinates: [
              [0, 0],
              [1, 1],
            ],
          },
        },
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [0, 0],
                [2, 0],
                [2, 2],
                [0, 0],
              ],
            ],
          },
        },
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'MultiPoint',
            coordinates: [
              [3, 3],
              [4, 4],
            ],
          },
        },
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'MultiLineString',
            coordinates: [
              [
                [5, 5],
                [6, 6],
              ],
              [
                [7, 7],
                [8, 8],
              ],
            ],
          },
        },
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'MultiPolygon',
            coordinates: [
              [
                [
                  [9, 9],
                  [10, 9],
                  [10, 10],
                  [9, 9],
                ],
              ],
            ],
          },
        },
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'GeometryCollection',
            geometries: [{ type: 'Point', coordinates: [11, 11] }],
          },
        },
      ],
    });
    const el = (await fixture(
      html`<lr-geojson-viewer></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    (
      el as unknown as { forceMissingMaplibreForTesting: boolean }
    ).forceMissingMaplibreForTesting = true;
    const missingPeer = oneEvent(el, 'lr-viewer-diagnostic');
    el.src = GEOJSON_URL;
    await missingPeer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-json-viewer') !== null
    );
    expect(
      (
        el as unknown as {
          loadState: { kind: string; featureCount?: number };
        }
      ).loadState.featureCount
    ).to.equal(6);
  });

  it('accepts a Feature with null geometry and uses the world fallback view', async () => {
    stubFetch({ type: 'Feature', properties: null, geometry: null });
    const el = (await fixture(
      html`<lr-geojson-viewer></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    (
      el as unknown as { forceMissingMaplibreForTesting: boolean }
    ).forceMissingMaplibreForTesting = true;
    const missingPeer = oneEvent(el, 'lr-viewer-diagnostic');
    el.src = GEOJSON_URL;
    await missingPeer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-json-viewer') !== null
    );
    const state = (
      el as unknown as {
        loadState: { kind: string; center?: [number, number]; zoom?: number };
      }
    ).loadState;
    expect(state.center).to.deep.equal([0, 0]);
    expect(state.zoom).to.equal(1);
  });

  it('accepts a top-level FeatureCollection with zero features as a valid, empty load -- not an error', async () => {
    stubFetch({ type: 'FeatureCollection', features: [] });
    const el = (await fixture(
      html`<lr-geojson-viewer></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    (
      el as unknown as { forceMissingMaplibreForTesting: boolean }
    ).forceMissingMaplibreForTesting = true;
    const missingPeer = oneEvent(el, 'lr-viewer-diagnostic');
    el.src = GEOJSON_URL;
    await missingPeer; // only the missing-maplibre-peer error is expected, not a shape-validation one
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-json-viewer') !== null
    );
    const state = (
      el as unknown as {
        loadState: { kind: string; featureCount?: number; center?: [number, number]; zoom?: number };
      }
    ).loadState;
    expect(state.kind).to.equal('loaded');
    expect(state.featureCount).to.equal(0);
    // No positions were ever processed, so bounds stay null and the world fallback view applies --
    // the same fallback the null-geometry Feature test above exercises.
    expect(state.center).to.deep.equal([0, 0]);
    expect(state.zoom).to.equal(1);
  });

  it('rejects malformed members, coordinate types, bounds, and polygon rings', async () => {
    const malformed: Array<[string, unknown]> = [
      ['missing type', { coordinates: [0, 0] }],
      ['non-string type', { type: 42, coordinates: [0, 0] }],
      ['unknown type', { type: 'Circle', coordinates: [0, 0] }],
      ['missing coordinates', { type: 'Point' }],
      [
        'non-finite coordinate',
        { type: 'Point', coordinates: [Number.POSITIVE_INFINITY, 0] },
      ],
      ['non-number coordinate', { type: 'Point', coordinates: ['0', 0] }],
      ['longitude out of bounds', { type: 'Point', coordinates: [181, 0] }],
      ['latitude out of bounds', { type: 'Point', coordinates: [0, -91] }],
      ['short line', { type: 'LineString', coordinates: [[0, 0]] }],
      [
        'short polygon ring',
        {
          type: 'Polygon',
          coordinates: [
            [
              [0, 0],
              [1, 0],
              [0, 0],
            ],
          ],
        },
      ],
      [
        'open polygon ring',
        {
          type: 'Polygon',
          coordinates: [
            [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
            ],
          ],
        },
      ],
      [
        'invalid feature properties',
        {
          type: 'Feature',
          geometry: null,
          properties: [],
        },
      ],
      [
        'feature inside a geometry',
        {
          type: 'GeometryCollection',
          geometries: [{ type: 'Feature', geometry: null, properties: {} }],
        },
      ],
      [
        'feature collection inside a geometry',
        {
          type: 'GeometryCollection',
          geometries: [{ type: 'FeatureCollection', features: [] }],
        },
      ],
      [
        'non-feature collection member',
        {
          type: 'FeatureCollection',
          features: [{ type: 'Point', coordinates: [0, 0] }],
        },
      ],
      ['non-array geometries', { type: 'GeometryCollection', geometries: {} }],
      ['non-array multi-line', { type: 'MultiLineString', coordinates: {} }],
      ['non-array multi-polygon', { type: 'MultiPolygon', coordinates: {} }],
    ];

    for (const [description, value] of malformed) {
      stubFetch(value);
      const el = (await fixture(
        html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
      )) as LyraGeoJsonViewer;
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="error"]') !== null,
        description
      );
      expect(
        el.shadowRoot!.querySelector('[part="error"]')?.textContent,
        description
      ).to.equal('This file is not valid GeoJSON.');
    }
  });

  it('enforces nested-value and nesting-depth ceilings before map rendering', async () => {
    const oversizedPositions = Array.from(
      { length: 50_001 },
      (_unused, index) => [index % 180, 0]
    );
    const values: Array<[string, unknown]> = [
      [
        'coordinate task ceiling',
        { type: 'MultiPoint', coordinates: oversizedPositions },
      ],
      [
        'feature task ceiling',
        {
          type: 'FeatureCollection',
          features: Array.from({ length: 50_001 }, () => ({
            type: 'Feature',
            geometry: null,
            properties: null,
          })),
        },
      ],
    ];
    let nested: Record<string, unknown> = {
      type: 'Point',
      coordinates: [0, 0],
    };
    for (let depth = 0; depth < 66; depth++) {
      nested = { type: 'GeometryCollection', geometries: [nested] };
    }
    values.push(['nesting depth ceiling', nested]);

    for (const [description, value] of values) {
      stubFetch(value);
      const el = (await fixture(
        html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
      )) as LyraGeoJsonViewer;
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="error"]') !== null,
        description
      );
      expect(
        el.shadowRoot!.querySelector('[part="error"]')?.textContent,
        description
      ).to.equal('This document is too large to preview.');
    }
  });

  it('budgets properties and foreign members before serialization or peer handoff', async () => {
    const oversizedProperties = Object.fromEntries(
      Array.from({ length: 25_001 }, (_unused, index) => [
        `property-${index}`,
        index,
      ])
    );
    const values = [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [0, 0] },
        properties: oversizedProperties,
      },
      {
        type: 'Point',
        coordinates: [0, 0],
        foreign: Array.from({ length: 50_001 }, () => null),
      },
    ];
    for (const value of values) {
      stubFetch(value);
      const el = (await fixture(
        html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
      )) as LyraGeoJsonViewer;
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="error"]') !== null
      );
      expect(
        el.shadowRoot!.querySelector('[part="error"]')!.textContent
      ).to.equal('This document is too large to preview.');
      expect(
        el.shadowRoot!.querySelector('lr-map,lr-json-viewer') === null
      ).to.equal(true);
    }
  });

  it('budgets aggregate property keys/strings and nesting outside geometry', async () => {
    const oversizedText = {
      type: 'Feature',
      geometry: null,
      properties: { payload: 'x'.repeat(2 * 1024 * 1024 + 1) },
    };
    let deepProperties: Record<string, unknown> = { leaf: true };
    for (let depth = 0; depth < 66; depth++)
      deepProperties = { nested: deepProperties };

    for (const value of [
      oversizedText,
      { type: 'Feature', geometry: null, properties: deepProperties },
    ]) {
      stubFetch(value);
      const el = (await fixture(
        html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
      )) as LyraGeoJsonViewer;
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="error"]') !== null
      );
      expect(
        el.shadowRoot!.querySelector('[part="error"]')!.textContent
      ).to.equal('This document is too large to preview.');
    }
  });

  it('reports a resource-too-large error when JSON-escaping inflates text past the serialized-metadata ceiling, even though the raw text stays under the text-unit budget', async () => {
    // Every raw character here costs assertGeoJsonGraphWithinLimits's text-unit budget only 1 unit
    // (well under the 2 MiB ceiling), but JSON.stringify escapes each control character to a
    // 6-character backslash-u sequence, so the *serialized* metadata balloons past the unrelated
    // 4 MiB MAX_GEOJSON_SERIALIZED_UNITS ceiling that analyzeGeoJson checks afterward.
    stubFetch({
      type: 'Feature',
      geometry: null,
      properties: { blob: String.fromCharCode(1).repeat(900_000) },
    });
    const el = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="error"]') !== null
    );
    expect(
      el.shadowRoot!.querySelector('[part="error"]')!.textContent
    ).to.equal('This document is too large to preview.');
  });

  it('counts a paired astral character as two serialized units, so an emoji-heavy property loads where the same number of lone surrogates would not', async () => {
    const pairCount = 300_000;
    const loneCount = 700_000;
    const astral = { type: 'Feature', geometry: null, properties: { label: '\u{1F600}'.repeat(pairCount) } };
    stubFetch(astral);
    const loaded = (await fixture(html`<lr-geojson-viewer></lr-geojson-viewer>`)) as LyraGeoJsonViewer;
    (loaded as unknown as { forceMissingMaplibreForTesting: boolean }).forceMissingMaplibreForTesting = true;
    const missingPeer = oneEvent(loaded, 'lr-viewer-diagnostic');
    loaded.src = GEOJSON_URL;
    await missingPeer;
    await waitUntil(() => loaded.shadowRoot!.querySelector('lr-json-viewer') !== null);
    expect(loaded.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);

    // Each unpaired surrogate escapes to a six-character sequence, so 700k of them overrun the
    // 4 MiB serialized ceiling although the raw text is far below the text-unit budget.
    stubFetch({ type: 'Feature', geometry: null, properties: { label: '\ud800'.repeat(loneCount) } });
    const lone = (await fixture(html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`)) as LyraGeoJsonViewer;
    await waitUntil(() => lone.shadowRoot!.querySelector('[part="error"]') !== null);
    expect(lone.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(
      'This document is too large to preview.'
    );
  });

  it('wraps a dateline-crossing center that falls east of the antimeridian back into range', async () => {
    stubFetch({
      type: 'MultiPoint',
      coordinates: [
        [175, 10],
        [-165, 12],
      ],
    });
    const el = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-map') !== null,
      'map branch never rendered',
      { timeout: 2000 }
    );
    const map = el.shadowRoot!.querySelector('lr-map') as unknown as HTMLElement & { center: [number, number] };
    expect(map.center[0]).to.be.closeTo(-175, 0.001);
    expect(map.center[1]).to.be.closeTo(11, 0.001);
  });

  it('fits dateline-crossing coordinates across the short antimeridian span', async () => {
    stubFetch({
      type: 'MultiPoint',
      coordinates: [
        [179, 10],
        [-179, 12],
      ],
    });
    const el = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-map') !== null,
      'map branch never rendered',
      { timeout: 2000 }
    );
    const map = el.shadowRoot!.querySelector('lr-map') as unknown as HTMLElement & {
      center: [number, number];
      zoom: number;
    };
    expect(Math.abs(Math.abs(map.center[0]) - 180)).to.be.lessThan(0.001);
    expect(map.zoom).to.be.greaterThan(5);
  });
});

describe('framing through the map', () => {
  type FitCall = { bounds: number[][]; options: { padding?: unknown; animate?: boolean; maxZoom?: number } };
  async function loadWithFitSpy(data: unknown): Promise<FitCall[]> {
    const calls: FitCall[] = [];
    const original = LyraMap.prototype.fitBounds;
    LyraMap.prototype.fitBounds = function (bounds, options = {}) {
      calls.push({ bounds: bounds.map((corner) => [...corner]), options });
      return true;
    };
    try {
      stubFetch(data);
      const el = (await fixture(
        html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
      )) as LyraGeoJsonViewer;
      await waitUntil(() => calls.length > 0, 'map was never asked to fit', { timeout: 3000 });
      await el.updateComplete;
      await twoFrames();
    } finally {
      LyraMap.prototype.fitBounds = original;
    }
    return calls;
  }

  it('asks the map to fit the data bounds once, without animation', async () => {
    const calls = await loadWithFitSpy({
      type: 'Polygon',
      coordinates: [
        [
          [-73, 59],
          [-12, 59],
          [-12, 83.6],
          [-73, 83.6],
          [-73, 59],
        ],
      ],
    });
    expect(calls.length).to.equal(1);
    expect(calls[0]!.bounds).to.deep.equal([
      [-73, 59],
      [-12, 83.6],
    ]);
    expect(calls[0]!.options.animate).to.equal(false);
    expect(calls[0]!.options.padding).to.be.greaterThan(0);
  });

  it('hands the map a valid box for a small western-hemisphere extent (float noise is not a crossing)', async () => {
    const calls = await loadWithFitSpy({
      type: 'Polygon',
      coordinates: [
        [
          [-122.5, 37.77],
          [-122.42, 37.77],
          [-122.42, 37.8],
          [-122.5, 37.8],
          [-122.5, 37.77],
        ],
      ],
    });
    expect(calls[0]!.bounds).to.deep.equal([
      [-122.5, 37.77],
      [-122.42, 37.8],
    ]);
  });

  it('passes the short way across the antimeridian', async () => {
    const calls = await loadWithFitSpy({
      type: 'MultiPoint',
      coordinates: [
        [179, 10],
        [-179, 12],
      ],
    });
    expect(calls[0]!.bounds).to.deep.equal([
      [179, 10],
      [181, 12],
    ]);
  });
});

describe('framing timing and placeholder', () => {
  it('does not fit before the load has reached the loaded state, and keeps the request pending', async () => {
    const original = LyraMap.prototype.fitBounds;
    const calls: number[] = [];
    LyraMap.prototype.fitBounds = function () {
      calls.push(1);
      return true;
    };
    try {
      (globalThis as { fetch: unknown }).fetch = () => new Promise(() => {});
      const el = (await fixture(
        html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
      )) as LyraGeoJsonViewer;
      const internals = el as unknown as {
        pendingFitBounds: unknown;
        registeredMap: unknown;
        fitLoadedData(): void;
      };
      internals.pendingFitBounds = {
        minLng: 0,
        maxLng: 1,
        minLat: 0,
        maxLat: 1,
        minShiftedLng: 0,
        maxShiftedLng: 1,
      };
      internals.registeredMap = document.createElement('lr-map');
      internals.fitLoadedData();
      expect(calls.length).to.equal(0);
      expect(internals.pendingFitBounds).to.not.equal(null);
    } finally {
      LyraMap.prototype.fitBounds = original;
    }
  });

  it('supersedes the placeholder camera: the exact fit is requested on a map already carrying it', async () => {
    const original = LyraMap.prototype.fitBounds;
    const seen: { center: unknown; zoom: unknown; bounds: number[][] }[] = [];
    LyraMap.prototype.fitBounds = function (bounds, options) {
      seen.push({
        center: [...(this as unknown as { center: number[] }).center],
        zoom: (this as unknown as { zoom: number }).zoom,
        bounds: bounds.map((corner) => [...corner]),
      });
      return original.call(this, bounds, options);
    };
    try {
      stubFetch({
        type: 'Polygon',
        coordinates: [
          [
            [-73, 59],
            [-12, 59],
            [-12, 83.6],
            [-73, 83.6],
            [-73, 59],
          ],
        ],
      });
      await fixture(
        html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
      );
      await waitUntil(() => seen.length > 0, 'map was never asked to fit', {
        timeout: 3000,
      });
      expect(seen.length).to.equal(1);
      expect(seen[0]!.center).to.deep.equal([-42.5, 71.3]);
      expect(seen[0]!.zoom).to.equal(2);
      expect(seen[0]!.bounds).to.deep.equal([
        [-73, 59],
        [-12, 83.6],
      ]);
    } finally {
      LyraMap.prototype.fitBounds = original;
    }
  });
});
