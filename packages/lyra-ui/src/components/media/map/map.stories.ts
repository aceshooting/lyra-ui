import { createMapModule, createMapModuleDemo, createMapModulePublisher } from '../../../../test/map-module-composition.js';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import type {
  LyraMap,
  LyraMapBounds,
  LyraMapCanvasDataLayer,
  LyraMapChoroplethLayer,
  LyraMapEventMap,
  LyraMapGeoJsonDataLayer,
  LyraMapHoverReadoutFormatter,
  LyraMapLegendEntry,
  LyraMapLayerChangeDetail,
  LyraMapLayersControlOptions,
  LyraMapMarker,
  LyraMapMarkerActivationDetail,
  LyraMapOverlays,
  LyraMapPointIcon,
  LyraMapScene,
  LyraMapSceneActivateDetail,
  LyraMapSceneStateDetail,
  LyraMapViewChangeDetail,
} from '../../lr-map.js';
import { LYRA_MAP_EMPTY_STYLE } from '../../lr-map.js';
import { storyColor } from '../../../../../../.storybook/theme-contract.js';
import { createSimulationClock, type ClockSnapshot, type SimulationClock } from '../../../simulation-clock.js';
import { createTimeIndex } from '../../../time-index.js';
import { bindSequencePlayback } from '../../../sequence-time-binding.js';
import { createMapCameraSession, type MapCameraSession, type MapCameraTour, type MapViewpoint } from '../../../map-camera-session.js';
import { addMapCustomLayer, type LyraMapCustomLayer, type LyraMapCustomLayerHandle, type LyraMapGeographicShader } from '../../../map-custom-layers.js';
import type { LyraSequencePlayback } from '../sequence-playback/sequence-playback.class.js';
import { createNetworkMonitoringFixture, deriveNetworkFrame, type SyntheticNetworkFrame,
  type SyntheticNodeStatus } from '../../../../test/network-monitoring-fixture.js';

const legend = (): LyraMapLegendEntry[] => [
  { color: storyColor('brand'), label: 'Low' },
  { color: storyColor('danger'), label: 'High', pattern: 'diagonal' },
];

const RASTER_STYLE = {
  version: 8,
  sources: {
    demo: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'demo', type: 'raster', source: 'demo' }],
};

// A self-contained raster style: the single tile is an inlined data-URI PNG (a neutral grid),
// so this style needs no network at all. The Default story uses it because that is the story the
// visual-regression harness screenshots -- a style fetching live tiles from tile.openstreetmap.org
// makes the baseline depend on an external service and network timing (non-deterministic offline /
// in CI, and the largest, noisiest baseline in the set). The component's real behavior under test
// here -- the raster layer, the declarative legend, the attribution row, and their RTL mirroring --
// is exercised identically over this fixed tile. The `LiveOsmTiles` story below keeps the real-OSM
// demo for the docs page.
const OFFLINE_RASTER_TILE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAA/0lEQVR4AeXBsY1YMQxEwXeL3wJBqP+aHDm5jCBYhK0aqHBnfv78/f2HsY/rZLBVPZwMtqqHk8FW9XAy2BLmhDlhTpgT5oQ5YU6YE+aEOWFOmBPmhLmPq3p4UT28qB5eVA9bH9fJYKt6OBlsVQ8ng63q4WSwJcwJc8KcMCfMCXPCnDAnzAlzwpwwJ8wJcx9X9fCienhRPbyoHrY+rpPBVvVwMtiqHk4GW9XDyWBLmBPmhDlhTpgT5oQ5YU6YE+aEOWFOmBPmPq7q4UX18KJ6eFE9bH1cJ4Ot6uFksFU9nAy2qoeTwZYwJ8wJc8KcMCfMCXPCnDAnzAlzwpwwJ8z9B2UdSfWg4cuTAAAAAElFTkSuQmCC';
const OFFLINE_RASTER_STYLE = {
  version: 8 as const,
  sources: {
    demo: {
      type: 'raster',
      tiles: [OFFLINE_RASTER_TILE],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'demo', type: 'raster', source: 'demo' }],
};

const longLtrLegend = 'LongestUnbrokenLegendLabelForNarrowMapLayouts'.repeat(10);

export const CompactAttribution: StoryObj = {
  render: () => html`
    <style>
      lr-map.compact-attribution::part(attribution) { --lr-icon-button-size: var(--lr-size-24px); }
    </style>
    <lr-map class="compact-attribution" label="Map attribution" .mapStyle=${OFFLINE_RASTER_STYLE}
      style="inline-size: min(100%, 24rem); block-size: 18rem"></lr-map>
  `,
};

/** `attributionOrder: 'declared'` keeps custom credits first, in array order, ahead of source credits. */
export const DeclaredAttributionOrder: StoryObj = {
  parameters: { docs: { description: { story: 'With `controls.attribution.attributionOrder: \'declared\'` the custom credits lead in array order, followed by each style source credit in declaration order; a source credit whose text repeats a custom credit is dropped. Image exports use the same order. Without it, the renderer orders credits by markup length.' } } },
  render: () => html`
    <lr-map label="Map with ordered credits" .mapStyle=${OFFLINE_RASTER_STYLE}
      .controls=${{ attribution: { compact: false, attributionOrder: 'declared', customAttribution: [
        { label: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' }, 'Survey team',
      ] } }}
      style="inline-size: min(100%, 32rem); block-size: 18rem"></lr-map>
  `,
};

/** `initialExpanded` seeds the compact credits once; `lr-map-attribution-toggle` reports later changes. */
export const CollapsedInitialAttribution: StoryObj = {
  parameters: { docs: { description: { story: 'Set `controls.attribution.initialExpanded` to `false` to fold the credits the first time the control becomes compact, even if source credits load later or the map starts wide. The summary opens and closes the credits. Listen for `lr-map-attribution-toggle` and save `detail.expanded` to restore that choice on a later installation. Applying the initial preference is silent.' } } },
  render: () => {
    let status: HTMLElement | undefined;
    return html`
      <lr-map label="Map with collapsed credits" .mapStyle=${OFFLINE_RASTER_STYLE}
        .controls=${{ attribution: { compact: true, initialExpanded: false, customAttribution: 'Local survey contributors' } }}
        @lr-map-attribution-toggle=${(event: CustomEvent<{ expanded: boolean }>) => {
          if (status) status.textContent = event.detail.expanded ? 'Credits shown.' : 'Credits hidden.';
        }}
        style="inline-size: min(100%, 24rem); block-size: 18rem"></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Credits start hidden.</p>
    `;
  },
};

export const IndependentControlParts: StoryObj = {
  parameters: { docs: { description: { story: 'Public parts can offset the whole geolocation group and bound expanded credits above the attribution toggle. Opening credits keeps the compact control footprint unchanged.' } } },
  render: () => html`
    <style>
      lr-map.independent-control-parts::part(geolocate-control) { margin-block-end: var(--lr-space-2xl); }
      lr-map.independent-control-parts::part(attribution-content) {
        position: absolute;
        inset-inline-end: 0;
        inset-block-end: calc(100% + var(--lr-space-xs));
        inline-size: var(--lr-size-16rem);
        max-block-size: var(--lr-size-8rem);
        overflow: auto;
        padding: var(--lr-space-s);
        border-radius: var(--lr-radius);
        background: var(--lr-color-surface);
        box-shadow: var(--lr-shadow);
      }
    </style>
    <lr-map class="independent-control-parts" label="Independent map control layout" .mapStyle=${OFFLINE_RASTER_STYLE}
      .controls=${{ geolocate: true, attribution: { compact: true, customAttribution: [
        'Local survey contributors. Detailed licensing information is retained with these credits. '.repeat(6),
      ] } }} style="inline-size: min(100%, 20rem); block-size: 18rem"></lr-map>
  `,
};

const longRtlLegend = 'أطولتسميةوسيلةإيضاحمتصلةلخريطةضيقة'.repeat(10);
const longLtrPopup = 'LongMarkerPopupContentWithoutSpaces'.repeat(10);
const longRtlPopup = 'محتوىنافذةعلامةطويلمتصل'.repeat(12);

const meta: Meta = {
  title: 'Map',
  component: 'lr-map',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The default modular engine loads `@aceshooting/lyra-map` and prepares only the source/layer families requested by its style and generated overlays. Configure the companion bundler plugin once; no canonical engine is substituted. Select `engine="maplibre"` before connection to use the full native peer explicitly. Markers and popups keep the physical geographic projection origin in both text directions. Live ancestor theme changes refresh choropleth stop/base colors and opacity without rebuilding sources or layers. Requires an explicit `mapStyle`; the deterministic default story uses a network-silent inlined raster tile, while the opt-in live story demonstrates OpenStreetMap tiles. Explicit marker IDs and `dataLayers[].sourceId` values are trimmed, nonempty, and first-wins; idless colocated markers remain distinct by occurrence. Peer/custom markers retain a 24px minimum target in both axes even without intrinsic content size.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

/** Explicit compatibility choice; its worker setup is loaded only when this story renders. */
export const NativeEngine: Story = {
  render: () => html`<div ${ref(async host => {
    if (!(host instanceof HTMLElement)) return;
    await import('../../../../../../.storybook/maplibre-worker.js');
    if (!host.isConnected) return;
    const map = document.createElement('lr-map');
    map.engine = 'maplibre';
    map.mapStyle = OFFLINE_RASTER_STYLE as LyraMap['mapStyle'];
    map.label = 'Native MapLibre engine';
    map.style.blockSize = '20rem';
    host.replaceChildren(map);
  })}></div>`,
};

export const ThemedBasemap: Story = {
  parameters: { docs: { description: { story: 'Switch the local color scheme to change the basemap while keeping the map mounted.' } } },
  render: () => html`<section style="color-scheme:light">
    <select aria-label="Basemap color scheme" @change=${(event: Event) => {
      const select = event.currentTarget as HTMLSelectElement;
      if (select.parentElement) select.parentElement.style.colorScheme = select.value;
    }}><option value="light">Light</option><option value="dark">Dark</option></select>
    <lr-map style="height:20rem" .mapStyle=${OFFLINE_RASTER_STYLE}
      .mapStyleDark=${{ ...OFFLINE_RASTER_STYLE, layers: OFFLINE_RASTER_STYLE.layers.map(layer => ({
        ...layer, paint: { 'raster-brightness-max': 0.3 },
      })) }}></lr-map>
  </section>`,
};

export const LayerSwitcher: Story = {
  render: () => {
    let basemap = 'street';
    let visible = true;
    let stop = 'museum';
    let tone = 'brand';
    let kinds: readonly string[] = ['cafe', 'park'];
    const pin = { path: 'M12 21s-6-6.2-6-11a6 6 0 0 1 12 0c0 4.8-6 11-6 11Z', mode: 'stroke' as const };
    const stopColor = storyColor('danger');
    const cafeColor = storyColor('warning');
    const parkColor = storyColor('success');
    const controls = (): LyraMapLayersControlOptions => ({
      basemap,
      basemaps: [{ id: 'street', label: 'Street grid' }, { id: 'minimal', label: 'Minimal' }],
      groups: [{
        id: 'places', label: 'Places',
        overlays: [
          { id: 'tone', label: 'Stop color', toggle: false, picker: {
            value: tone, choices: [{ id: 'brand', label: 'Theme', color: 'var(--lr-color-brand)' }, { id: 'red', label: 'Red', color: stopColor }],
          } },
          { id: 'stops', label: 'Tour stop', visible, icon: pin, picker: {
            label: 'Stop', value: stop, choices: [{ id: 'museum', label: 'Museum' }, { id: 'garden', label: 'Garden' }],
          } },
          { id: 'amenities', label: 'Amenities', visible, picker: {
            label: 'Kinds', multiple: true, values: kinds, disabled: !visible,
            choices: [{ id: 'cafe', label: 'Cafes', color: cafeColor }, { id: 'park', label: 'Parks', color: parkColor }],
          } },
        ],
      }],
    });
    const markers = (): readonly LyraMapMarker[] => {
      if (!visible) return [];
      const color = tone === 'red' ? stopColor : undefined;
      const list: LyraMapMarker[] = [stop === 'museum'
        ? { id: 'museum', lngLat: [2.3358, 48.8615], label: 'Museum', color }
        : { id: 'garden', lngLat: [2.327, 48.8638], label: 'Garden', color }];
      if (kinds.includes('cafe')) list.push({ id: 'cafe', lngLat: [2.3372, 48.8598], label: 'Cafe', color: cafeColor });
      if (kinds.includes('park')) list.push({ id: 'park', lngLat: [2.3305, 48.8645], label: 'Park', color: parkColor });
      return list;
    };
    return html`<lr-map style="height: 20rem" center="[2.332, 48.863]" zoom="13"
      legend-placement="bottom-end" legend-clearance="corner"
      .mapStyle=${OFFLINE_RASTER_STYLE} .markers=${markers()} .legend=${legend()}
      .controls=${{ attribution: false, layers: controls() }}
      @lr-map-layer-change=${(event: CustomEvent<LyraMapLayerChangeDetail>) => {
        const map = event.currentTarget as LyraMap;
        const change = event.detail;
        if (change.kind === 'basemap') {
          basemap = change.id;
          map.mapStyle = basemap === 'street' ? OFFLINE_RASTER_STYLE : LYRA_MAP_EMPTY_STYLE;
        } else if (change.kind === 'overlay') {
          visible = change.visible;
        } else if (change.id === 'amenities') {
          kinds = change.values ?? kinds;
        } else if (change.id === 'tone') {
          tone = change.value;
        } else {
          stop = change.value;
        }
        map.markers = markers();
        map.controls = { attribution: false, layers: controls() };
      }}></lr-map>`;
  },
};

export const Default: Story = {
  render: () => html`
    <lr-map
      style="height: 20rem"
      center="[2.3522, 48.8566]"
      zoom="4"
      .legend=${legend()}
      .mapStyle=${OFFLINE_RASTER_STYLE}
    ></lr-map>
  `,
};

/** Scene markers, paths and arcs are drawn and stay readable and actionable from the text panel. */
export const SceneTextFallback: Story = {
  parameters: { docs: { description: { story: 'Assign a real scene through the property binding. The marker, the great-circle walk and the arc are drawn on the map. The arc rises 80 m and is drawn in 3D through the optional `@aceshooting/lyra-map/scene` layer bridge, so `lr-map-scene-state` reports `ready`; without that bridge it is drawn as its ground track and reports `partial` with code `altitude`. Expand the text panel and activate Central station with pointer, Enter or Space; activation does not pan the map.' } } },
  render: () => {
    const scene: LyraMapScene = { objects: [
      { kind: 'marker', id: 'station', label: 'Central station', interactive: true,
        position: { lngLat: [6.134, 49.6] } },
      { kind: 'path', id: 'walk', label: 'Walk to the park', interactive: false, positions: [
        { lngLat: [6.134, 49.6] }, { lngLat: [6.128, 49.605] },
      ] },
      { kind: 'arc', id: 'connection', label: 'Station to park connection', interactive: false, height: 80,
        start: { lngLat: [6.134, 49.6] }, end: { lngLat: [6.128, 49.605] } },
    ] };
    let status: HTMLElement | undefined, sceneState: HTMLElement | undefined;
    return html`
      <p>Scene objects are drawn on the map and listed in the text panel.</p>
      <lr-map label="Station and park scene" .mapStyle=${LYRA_MAP_EMPTY_STYLE}
        .center=${[6.131, 49.6025]} .zoom=${13} .scene=${scene}
        @lr-map-scene-activate=${(event: CustomEvent<LyraMapSceneActivateDetail>) => {
          if (status) status.textContent = `Activated ${event.detail.id} using ${event.detail.source}.`;
        }}
        @lr-map-scene-state=${(event: CustomEvent<LyraMapSceneStateDetail>) => {
          if (sceneState) sceneState.textContent = `Scene ${event.detail.state}${event.detail.code ? ` (${event.detail.code})` : ''}.`;
        }}
        style="block-size: var(--lr-size-24rem)"></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>No scene object activated.</p>
      <p ${ref(node => { sceneState = node as HTMLElement | undefined; })}>Scene loading.</p>
    `;
  },
};

const CONE_SEGMENTS = 32;
const coneVertexBody = `
in vec3 a_position;
out vec3 v_sphere;
void main() { gl_Position = lrProjectPosition(a_position); v_sphere = lrHorizonPosition(a_position); }`;
const coneFragmentBody = `
uniform vec4 u_color;
in vec3 v_sphere;
out vec4 color;
void main() { if (lrHorizonOccluded(v_sphere)) discard; color = vec4(u_color.rgb * u_color.a, u_color.a); }`;

/** Resolves a CSS color to straight RGBA in [0, 1] through a 1x1 canvas. */
function storyColorChannels(color: string, alpha: number): [number, number, number, number] {
  const canvas = document.createElement('canvas'); canvas.width = 1; canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.fillStyle = color; context.fillRect(0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  return [red! / 255, green! / 255, blue! / 255, alpha];
}

/**
 * One small example effect: a translucent coverage cone from a station mast. It is application code
 * written against `addMapCustomLayer()`, not a library effect.
 */
function coverageCone(apex: readonly [number, number], height: number, radius: number,
  rgba: readonly [number, number, number, number]): LyraMapCustomLayer {
  return { id: 'coverage', label: 'Station coverage cone', create(context) {
    const { gl } = context, vao = gl.createVertexArray(), buffer = gl.createBuffer();
    let program: WebGLProgram | null = null, compiledFor = '', drawnAt: readonly [number, number] | undefined;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    gl.bindVertexArray(null);
    function compile(shader: LyraMapGeographicShader): WebGLProgram {
      const next = gl.createProgram()!;
      for (const [type, prelude, body] of [[gl.VERTEX_SHADER, shader.vertexPrelude, coneVertexBody],
        [gl.FRAGMENT_SHADER, shader.fragmentPrelude, coneFragmentBody]] as const) {
        const part = gl.createShader(type)!;
        gl.shaderSource(part, `#version 300 es\nprecision highp float;\n${shader.defines}\n${prelude}\n${body}`);
        gl.compileShader(part); gl.attachShader(next, part);
      }
      gl.bindAttribLocation(next, 0, 'a_position'); gl.linkProgram(next);
      return next;
    }
    return {
      render(frame) {
        const top = frame.geographic.resolve({ lngLat: apex, altitude: height });
        if (top.status !== 'resolved') return;
        const origin = context.geographic.frameFor(top), shader = frame.geographic.shader(origin);
        const ground = (angle: number) => {
          const rim = frame.geographic.resolve(context.geographic.fromEnu(top, [Math.cos(angle) * radius, Math.sin(angle) * radius, -height]));
          return rim.status === 'resolved' ? frame.geographic.encode(rim, origin) : undefined;
        };
        const tip = frame.geographic.encode(top, origin), vertices: number[] = [];
        for (let index = 0; index < CONE_SEGMENTS; index++) {
          const a = ground(index / CONE_SEGMENTS * 2 * Math.PI), b = ground((index + 1) / CONE_SEGMENTS * 2 * Math.PI);
          if (a && b) vertices.push(...tip, ...a, ...b);
        }
        drawnAt = frame.geographic.project({ lngLat: apex }).point;
        const source = shader.defines + shader.vertexPrelude;
        if (source !== compiledFor) { if (program) gl.deleteProgram(program); program = compile(shader); compiledFor = source; }
        gl.useProgram(program);
        for (const uniform of shader.uniforms) {
          const location = gl.getUniformLocation(program!, uniform.name);
          if (uniform.type === 'float') gl.uniform1f(location, uniform.value);
          else if (uniform.type === 'vec4') gl.uniform4fv(location, uniform.value);
          else gl.uniformMatrix4fv(location, false, uniform.value);
        }
        gl.uniform4f(gl.getUniformLocation(program!, 'u_color'), ...rgba);
        gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
        // A translucent volume reads the map depth but does not occlude what lies behind it.
        gl.depthMask(false); gl.disable(gl.CULL_FACE);
        gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 3);
        gl.bindVertexArray(null);
      },
      dispose() {
        if (gl.isContextLost()) return;
        if (program) gl.deleteProgram(program);
        gl.deleteBuffer(buffer); gl.deleteVertexArray(vao);
      },
      // Frame services expire with the callback, so picking uses the point projected while drawing.
      pick: async ([x, y]) => drawnAt && Math.hypot(drawnAt[0] - x, drawnAt[1] - y) < 24
        ? { id: 'mast', position: { lngLat: apex, altitude: height } } : null,
    };
  } };
}

export const CustomCoverageCone: Story = {
  parameters: { docs: { description: { story: 'An application-defined coverage cone added with `addMapCustomLayer()` from `@aceshooting/lyra-ui/map-custom-layers.js`. The layer shares the map camera and depth buffer, survives style replacement and WebGL context restoration, and clicking near the mast top emits `lr-map-scene-activate` with `kind: \'custom\'`. The cone is a drawing, not a coverage calculation. Its status and the activation are reported as text below the map.' } } },
  render: () => {
    let handle: LyraMapCustomLayerHandle | undefined, status: HTMLElement | undefined, activation: HTMLElement | undefined;
    const attach = async (node: Element | undefined) => {
      handle?.remove(); handle = undefined;
      if (!node) return;
      const map = node as LyraMap;
      // A map removed before its style loads cancels readiness; there is nothing to attach then.
      try { await map.whenStyleReady(); } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        throw error;
      }
      if (!map.isConnected) return;
      map.jumpTo({ pitch: 55 });
      handle = addMapCustomLayer(map, coverageCone([6.13, 49.61], 3000, 6000, storyColorChannels(storyColor('brand'), 0.35)), {
        onStateChange: ({ state, code }) => { if (status) status.textContent = `Coverage layer ${state}${code ? ` (${code})` : ''}.`; },
      });
    };
    return html`
      <lr-map label="Station coverage" .mapStyle=${LYRA_MAP_EMPTY_STYLE} .center=${[6.13, 49.61]} .zoom=${10.5}
        @lr-map-scene-activate=${(event: CustomEvent<LyraMapSceneActivateDetail>) => {
          if (activation && event.detail.kind === 'custom') activation.textContent = `Activated ${event.detail.id} on ${event.detail.layerId}.`;
        }}
        style="block-size: var(--lr-size-24rem)" ${ref(node => { void attach(node); })}></lr-map>
      <p ${ref(node => { status = node as HTMLElement | undefined; })}>Coverage layer loading.</p>
      <p role="status" ${ref(node => { activation = node as HTMLElement | undefined; })}>Nothing activated.</p>
    `;
  },
};

/** The legend owns a frozen 100-row projection, supports category patterns, and reports
 * omitted input through `legendProjection` plus visible localized text. */
export const BoundedSemanticLegend: Story = {
  render: () => {
    const patterns = ['solid', 'diagonal', 'dots', 'crosshatch'] as const;
    const entries: LyraMapLegendEntry[] = Array.from({ length: 104 }, (_, index) => ({
      color: index % 2 === 0 ? storyColor('brand') : storyColor('danger'),
      label: `Category ${index + 1}`,
      pattern: patterns[index % patterns.length]!,
    }));
    return html`
      <lr-map
        style="height: 20rem; --lr-map-legend-inline-size: 12rem; --lr-map-legend-font-family: var(--lr-font-mono)"
        .legend=${entries}
        .mapStyle=${OFFLINE_RASTER_STYLE}
      ></lr-map>
    `;
  },
};

/** A bare map never selects or contacts a style/tile provider. It fails closed with the localized
 * style-required state until `mapStyle` is assigned. */
export const ExplicitStyleRequired: Story = {
  render: () => html`<lr-map style="height: 12rem"></lr-map>`,
};

/**
 * `refresh-expired-tiles="false"` keeps expired tiles instead of re-requesting them, which also
 * lets plain raster tiles load through an image element (CSP `img-src`) instead of `fetch()`
 * (`connect-src`). Construction-only.
 */
export const KeepExpiredTiles: Story = {
  render: () => html`
    <lr-map
      style="height: 20rem"
      center="[2.3522, 48.8566]"
      zoom="4"
      refresh-expired-tiles="false"
      .mapStyle=${OFFLINE_RASTER_STYLE}
    ></lr-map>
  `,
};

/**
 * The same map over a live OpenStreetMap raster tile source. Kept separate from `Default`
 * (which uses a self-contained offline tile so its screenshot is reproducible) so the docs
 * still show real geography. Needs network access to `tile.openstreetmap.org`.
 */
export const LiveOsmTiles: Story = {
  render: () => html`
    <lr-map
      style="height: 20rem"
      center="[2.3522, 48.8566]"
      zoom="4"
      .legend=${legend()}
      .mapStyle=${RASTER_STYLE}
    ></lr-map>
  `,
};

/**
 * `choropleth` adds a GeoJSON fill layer. This heavy-tailed example uses logarithmic interpolation
 * and feeds the exact same stops to the continuous legend, keeping the visible key truthful.
 */
export const Choropleth: Story = {
  render: () => {
    const choropleth: LyraMapChoroplethLayer = {
      sourceId: 'regions',
      field: 'value',
      stops: [
        [0, storyColor('brand')],
        [50, storyColor('warning')],
        [100, storyColor('danger')],
      ],
      interpolation: 'logarithmic',
      geojson: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { value: 20 },
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [2.25, 48.9],
                  [2.35, 48.9],
                  [2.35, 48.85],
                  [2.25, 48.85],
                  [2.25, 48.9],
                ],
              ],
            },
          },
          {
            type: 'Feature',
            properties: { value: 80 },
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [2.35, 48.9],
                  [2.45, 48.9],
                  [2.45, 48.85],
                  [2.35, 48.85],
                  [2.35, 48.9],
                ],
              ],
            },
          },
        ],
      },
    };
    let map: LyraMap | undefined, reversed = false;
    return html`
      <lr-button @click=${() => {
        if (!map) return;
        reversed = !reversed;
        const stops = choropleth.stops.map(([value], index) =>
          [value, choropleth.stops[reversed ? choropleth.stops.length - 1 - index : index]![1]] as const);
        map.choropleth = { ...choropleth, stops }; map.legendGradient = stops;
      }}>Reverse the color scale</lr-button>
      <lr-map
        ${ref(node => { map = node as LyraMap | undefined; })}
        style="height: 20rem"
        center="[2.3522, 48.8566]"
        zoom="10"
        .legendGradient=${choropleth.stops}
        .choropleth=${choropleth}
        .mapStyle=${RASTER_STYLE}
      ></lr-map>
    `;
  },
};

/**
 * `dataLayers` renders arbitrary GeoJSON shapes (routes, zones, points of
 * interest) as a source plus fill/line/circle layers, colored by an optional
 * `tone` -- independent of `choropleth`, which requires a `field`/`stops`
 * color ramp and can't display plain geometry.
 */
export const DataLayers: Story = {
  render: () => {
    const dataLayers: LyraMapGeoJsonDataLayer[] = [
      {
        sourceId: 'route',
        tone: 'success',
        geojson: {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: [
              [2.2945, 48.8584],
              [2.3364, 48.8606],
              [2.3522, 48.8566],
            ],
          },
        },
      },
      {
        sourceId: 'poi',
        tone: 'danger',
        geojson: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: [2.3522, 48.8566] },
        },
      },
    ];
    return html`
      <lr-map
        style="height: 20rem"
        center="[2.3522, 48.8566]"
        zoom="12"
        .dataLayers=${dataLayers}
        .mapStyle=${RASTER_STYLE}
      ></lr-map>
    `;
  },
};

export const ThemedFillOpacity: Story = {
  name: 'Themed choropleth and data-layer fill opacity (cssprop)',
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-map-choropleth-fill-opacity` is inherited from the wrapper and repaints both the choropleth and polygon data-layer fills without recreating their MapLibre sources or layers.',
      },
    },
  },
  render: () => {
    const choropleth: LyraMapChoroplethLayer = {
      sourceId: 'theme-regions',
      field: 'value',
      stops: [[0, storyColor('brand')], [100, storyColor('danger')]],
      geojson: {
        type: 'FeatureCollection',
        features: [{
          type: 'Feature',
          properties: { value: 70 },
          geometry: {
            type: 'Polygon',
            coordinates: [[[2.26, 48.89], [2.34, 48.89], [2.34, 48.84], [2.26, 48.84], [2.26, 48.89]]],
          },
        }],
      },
    };
    const dataLayers: LyraMapGeoJsonDataLayer[] = [{
      sourceId: 'theme-zone',
      tone: 'success',
      geojson: {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [[[2.35, 48.89], [2.43, 48.89], [2.43, 48.84], [2.35, 48.84], [2.35, 48.89]]],
        },
      },
    }];
    return html`
      <div style="--lr-map-choropleth-fill-opacity: 0.42">
        <lr-map
          style="block-size: var(--lr-size-20rem)"
          center="[2.3522, 48.8566]"
          zoom="11"
          .choropleth=${choropleth}
          .dataLayers=${dataLayers}
          .mapStyle=${OFFLINE_RASTER_STYLE}
        ></lr-map>
      </div>
    `;
  },
};

/**
 * `markers` renders a keyboard-focusable pin per entry. Pointer, Enter, and Space activation emit
 * `lr-map-marker-activate` with its authored id and marker snapshot. `renderWorldCopies = false`
 * is a construction-time option that keeps this story to one horizontal world.
 */
export const Markers: Story = {
  render: () => {
    let map: LyraMap | undefined;
    const markers: LyraMapMarker[] = [
      { id: 'eiffel', lngLat: [2.2945, 48.8584], label: 'Eiffel Tower' },
      {
        id: 'louvre',
        lngLat: [2.3364, 48.8606],
        color: storyColor('danger'),
        unsafeHtml: '<strong>Louvre</strong><br>Museum',
      },
    ];
    return html`
      <button @click=${() => map?.focusMarker('louvre')}>Focus the Louvre marker</button>
      <lr-map
        ${ref(node => { map = node as LyraMap | undefined; })}
        style="height: 20rem"
        center="[2.3522, 48.8566]"
        zoom="12"
        .renderWorldCopies=${false}
        .markers=${markers}
        selected-marker-id="eiffel"
        .mapStyle=${RASTER_STYLE}
        @lr-map-marker-activate=${(event: CustomEvent<LyraMapMarkerActivationDetail>) => {
          (event.currentTarget as LyraMap).selectedMarkerId = event.detail.id ?? '';
        }}
      ></lr-map>
    `;
  },
};

/**
 * Camera commands and the camera API around them. `flyTo()`, `easeTo()` and `jumpTo()` move the
 * camera and report it through `lr-map-view-change` with `source: command`; `fitToData()` frames
 * the markers without a hand-computed box; `cameraPadding` keeps the left 12rem (the pretend
 * side panel) out of every fit; and `project()` plus `lr-map-move` keep the pin label glued to
 * Paris while the map travels. Pan the map away and press "Re-centre": `jumpTo()` is the explicit
 * way back, because re-assigning an equal `center` is a no-op. Under
 * `prefers-reduced-motion: reduce` fly and ease jump.
 */
export const CameraCommands: Story = {
  render: () => {
    const cities: LyraMapMarker[] = [
      { id: 'lisbon', lngLat: [-9.1393, 38.7223], label: 'Lisbon' },
      { id: 'paris', lngLat: [2.3522, 48.8566], label: 'Paris' },
      { id: 'berlin', lngLat: [13.405, 52.52], label: 'Berlin' },
    ];
    let map: LyraMap | undefined;
    let status: HTMLElement | undefined;
    let pin: HTMLElement | undefined;
    const placePin = (): void => {
      const point = map?.project([2.3522, 48.8566]);
      if (!pin) return;
      pin.hidden = point === undefined;
      if (point) pin.style.translate = `${point[0]}px ${point[1]}px`;
    };
    const onViewChange = (event: CustomEvent<LyraMapViewChangeDetail>): void => {
      const { center, zoom, source, bounds } = event.detail;
      if (status) {
        status.textContent =
          `source: ${source} · center: ${center.map((value) => value.toFixed(2)).join(', ')}` +
          ` · zoom: ${zoom.toFixed(2)}` +
          (bounds ? ` · west: ${bounds[0][0].toFixed(2)}, east: ${bounds[1][0].toFixed(2)}` : '');
      }
    };
    return html`
      <div style="display: grid; gap: var(--lr-space-s)">
        <div style="display: flex; flex-wrap: wrap; gap: var(--lr-space-s)">
          <lr-button @click=${() => map?.fitToData({ maxZoom: 6 })}>Fit to data</lr-button>
          <lr-button @click=${() => map?.flyTo({ center: [2.3522, 48.8566], zoom: 7 })}>
            Fly to Paris
          </lr-button>
          <lr-button @click=${() => map?.easeTo({ center: [13.405, 52.52], zoom: 5 })}>
            Ease to Berlin
          </lr-button>
          <lr-button @click=${() => map?.jumpTo({ center: [2.3522, 48.8566], zoom: 4 })}>
            Re-centre
          </lr-button>
        </div>
        <div style="position: relative; overflow: hidden">
          <lr-map
            label="Map driven by camera commands"
            style="height: 20rem"
            .center=${[2.3522, 48.8566]}
            .zoom=${4}
            .markers=${cities}
            .cameraPadding=${{ left: 192 }}
            .renderWorldCopies=${false}
            .mapStyle=${OFFLINE_RASTER_STYLE}
            @lr-map-view-change=${onViewChange}
            @lr-map-move=${placePin}
            @lr-map-load=${placePin}
            ${ref((element) => {
              if (element) map = element as LyraMap;
            })}
          ></lr-map>
          <div
            aria-hidden="true"
            style="position: absolute; inset-block-start: 0; inset-inline-start: 0; inline-size: 12rem; block-size: 100%; background: var(--lr-color-surface-overlay); border-inline-end: 1px solid var(--lr-color-border); padding: var(--lr-space-s); pointer-events: none"
          >
            Side panel
          </div>
          <div
            ${ref((element) => {
              pin = element as HTMLElement | undefined;
            })}
            style="position: absolute; inset: 0 auto auto 0; pointer-events: none; padding: var(--lr-space-2xs); background: var(--lr-color-surface-raised); border: 1px solid var(--lr-color-border); border-radius: var(--lr-radius)"
            hidden
          >
            Paris
          </div>
        </div>
        <output ${ref((element) => {
          status = element as HTMLElement | undefined;
        })}>Waiting for the first settled camera…</output>
      </div>
    `;
  },
};

/**
 * `fitBounds()` frames a box -- here the bounding box of the markers currently shown -- and writes
 * the settled camera back into `center`/`zoom`, reporting it through `lr-map-view-change`. The
 * story calls it before the map exists, so the fit is queued and applied as the map is built; the
 * buttons swap the data set and fit again. The status line mirrors the event: pan or zoom and it
 * reports `source: user`, press a button and it reports `source: fit`. Under
 * `prefers-reduced-motion: reduce` the camera jumps instead of animating.
 */
export const FitBounds: Story = {
  render: () => {
    const capitals: LyraMapMarker[] = [
      { id: 'lisbon', lngLat: [-9.1393, 38.7223], label: 'Lisbon' },
      { id: 'paris', lngLat: [2.3522, 48.8566], label: 'Paris' },
      { id: 'berlin', lngLat: [13.405, 52.52], label: 'Berlin' },
      { id: 'warsaw', lngLat: [21.0122, 52.2297], label: 'Warsaw' },
      { id: 'athens', lngLat: [23.7275, 37.9838], label: 'Athens' },
    ];
    const nordics: LyraMapMarker[] = [
      { id: 'oslo', lngLat: [10.7522, 59.9139], label: 'Oslo' },
      { id: 'stockholm', lngLat: [18.0686, 59.3293], label: 'Stockholm' },
      { id: 'helsinki', lngLat: [24.9384, 60.1699], label: 'Helsinki' },
      { id: 'copenhagen', lngLat: [12.5683, 55.6761], label: 'Copenhagen' },
    ];
    const boxOf = (markers: readonly LyraMapMarker[]): LyraMapBounds => {
      const lngs = markers.map((marker) => marker.lngLat[0]);
      const lats = markers.map((marker) => marker.lngLat[1]);
      return [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ];
    };
    let map: LyraMap | undefined;
    let status: HTMLElement | undefined;
    const show = (markers: LyraMapMarker[]): void => {
      if (!map) return;
      map.markers = markers;
      map.fitBounds(boxOf(markers), { padding: 48, maxZoom: 8 });
    };
    const onViewChange = (event: CustomEvent<LyraMapViewChangeDetail>): void => {
      const { center, zoom, source } = event.detail;
      if (status) {
        status.textContent =
          `source: ${source} · center: ${center.map((value) => value.toFixed(2)).join(', ')}` +
          ` · zoom: ${zoom.toFixed(2)}`;
      }
    };
    return html`
      <div style="display: grid; gap: var(--lr-space-s)">
        <div style="display: flex; flex-wrap: wrap; gap: var(--lr-space-s)">
          <lr-button @click=${() => show(capitals)}>Fit capitals</lr-button>
          <lr-button @click=${() => show(nordics)}>Fit Nordic capitals</lr-button>
        </div>
        <lr-map
          label="Map fitted to its markers"
          style="height: 20rem"
          .renderWorldCopies=${false}
          .mapStyle=${OFFLINE_RASTER_STYLE}
          @lr-map-view-change=${onViewChange}
          ${ref((element) => {
            if (!element || map === element) return;
            map = element as LyraMap;
            show(capitals);
          })}
        ></lr-map>
        <output ${ref((element) => {
          status = element as HTMLElement | undefined;
        })}>Waiting for the first settled camera…</output>
      </div>
    `;
  },
};

/**
 * A deterministic scatter of points around Paris, dense enough that one DOM marker per entry --
 * what `markers` does -- would be both unreadable and expensive. `cluster` turns the entry's
 * GeoJSON source into a natively clustered one instead: an aggregate circle that grows with
 * `point_count`, a count label, and the points that stayed unclustered. Zoom past `maxZoom` and the
 * clusters resolve back into individual points.
 *
 * The count label needs a glyph source, which this deliberately network-silent raster style has
 * none of, so only the graduated circles paint here; a real basemap style renders the numbers. The
 * count is on `lr-map-click` either way, as `feature.properties.point_count` under
 * `origin: 'cluster'`. Click a cluster to read the first five listings in that group.
 * On a glyph-enabled style, countColor and countHaloColor keep the label legible across the
 * differently colored circle steps; countHaloWidth controls the outline.
 */
export const ClusteredPoints: Story = {
  name: 'Clustered points (thousands of pins)',
  render: () => {
    let status: HTMLOutputElement | undefined;
    let selection = 0;
    const showMembers = async (event: LyraMapEventMap['lr-map-click']): Promise<void> => {
      const request = ++selection;
      const { origin, sourceId, feature } = event.detail;
      const clusterId = feature?.properties?.['cluster_id'];
      const map = event.currentTarget as LyraMap;
      if (origin !== 'cluster' || !sourceId || typeof clusterId !== 'number') {
        if (status) status.textContent = 'Select a cluster to see its listings.';
        return;
      }
      if (status) status.textContent = 'Loading cluster listings…';
      const members = await map.getClusterLeaves(sourceId, clusterId, { limit: 5, offset: 0 });
      if (request !== selection || !status) return;
      status.textContent = members.length
        ? `First ${members.length} listings: ${members.map(member => member.properties?.['listing']).join(', ')}`
        : 'No listings available for this cluster.';
    };
    // A tiny LCG keeps the scatter identical on every render, so the visual baseline is stable.
    let seed = 20260820;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const dataLayers: LyraMapGeoJsonDataLayer[] = [
      {
        sourceId: 'listings',
        tone: 'accent',
        cluster: {
          radius: 60,
          maxZoom: 13,
          radiusSteps: [[0, 14], [25, 20], [100, 28]],
          colorSteps: [
            [0, storyColor('brand')],
            [25, storyColor('warning')],
            [100, storyColor('danger')],
          ],
          strokeColor: 'var(--lr-color-neutral)',
          countColor: 'var(--lr-color-on-warning)',
          countHaloColor: 'var(--lr-color-neutral)',
          countHaloWidth: 1,
        },
        geojson: {
          type: 'FeatureCollection',
          features: Array.from({ length: 600 }, (_unused, index) => ({
            type: 'Feature' as const,
            id: index,
            properties: { listing: index },
            geometry: {
              type: 'Point' as const,
              coordinates: [2.25 + random() * 0.22, 48.8 + random() * 0.12],
            },
          })),
        },
      },
    ];
    return html`
      <lr-map
        style="height: 20rem"
        center="[2.3522, 48.8566]"
        zoom="10"
        .dataLayers=${dataLayers}
        .mapStyle=${RASTER_STYLE}
        @lr-map-click=${(event: LyraMapEventMap['lr-map-click']) => { void showMembers(event); }}
      ></lr-map>
      <output ${ref(element => { status = element as HTMLOutputElement | undefined; })}>Select a cluster to see its listings.</output>
    `;
  },
};

/**
 * `kind: 'heatmap'` renders the same source as MapLibre's own density surface instead of the
 * geometry split. `heatmap.weightField` plus `weightRange` map a feature property onto MapLibre's
 * 0-1 weight, and `heatmap.stops` take the same `[value, color]` vocabulary as `choropleth.stops`
 * and `legendGradient` -- so the `legendGradient` bar below describes the ramp above it without a
 * second copy of the stops.
 */
export const HeatmapDensity: Story = {
  name: 'Heatmap density surface (kind)',
  render: () => {
    let seed = 987654321;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    // No density-0 stop here on purpose: a ramp that starts above zero gets a fully transparent
    // floor prepended by the component itself, so writing one out both duplicates that and forces a
    // raw colour literal into a story. Starting at 0.4 also demonstrates the auto-floor behaviour.
    const stops: [number, string][] = [
      [0.4, storyColor('brand')],
      [0.7, storyColor('warning')],
      [1, storyColor('danger')],
    ];
    const dataLayers: LyraMapGeoJsonDataLayer[] = [
      {
        sourceId: 'density',
        kind: 'heatmap',
        heatmap: {
          weightField: 'intensity',
          weightRange: [0, 10],
          radius: [[7, 14], [13, 40]],
          intensity: [[7, 1], [13, 3]],
          opacity: 0.75,
          stops,
        },
        geojson: {
          type: 'FeatureCollection',
          features: Array.from({ length: 400 }, (_unused, index) => ({
            type: 'Feature' as const,
            id: index,
            properties: { intensity: Math.round(random() * 10) },
            geometry: {
              type: 'Point' as const,
              coordinates: [2.28 + random() * 0.16, 48.82 + random() * 0.09],
            },
          })),
        },
      },
    ];
    return html`
      <lr-map
        style="height: 20rem"
        center="[2.3522, 48.8566]"
        zoom="11"
        .dataLayers=${dataLayers}
        .legendGradient=${stops.slice(1)}
        legend-gradient-lo-label="Sparse"
        legend-gradient-hi-label="Dense"
        .mapStyle=${RASTER_STYLE}
      ></lr-map>
    `;
  },
};

export const Narrow320LtrRtl: Story = {
  name: 'Narrow 320px long map content (LTR and RTL)',
  parameters: {
    docs: {
      description: {
        story:
          'Exact 320px LTR and Arabic RTL allocations keep long legend labels, marker popup content, MapLibre controls, and attribution contained over the offline raster style.',
      },
    },
  },
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-l)">
      <div dir="ltr" style="inline-size: 320px; max-inline-size: 100%">
        <lr-map
          style="block-size: var(--lr-size-20rem)"
          center="[2.3522, 48.8566]"
          zoom="10"
          .legend=${[{ color: storyColor('brand'), label: longLtrLegend, pattern: 'solid' }]}
          .markers=${[{ id: 'long-ltr', lngLat: [2.3522, 48.8566], label: longLtrPopup }]}
          .mapStyle=${OFFLINE_RASTER_STYLE}
        ></lr-map>
      </div>
      <div dir="rtl" lang="ar" style="inline-size: 320px; max-inline-size: 100%">
        <lr-map
          style="block-size: var(--lr-size-20rem)"
          center="[2.3522, 48.8566]"
          zoom="10"
          .legend=${[{ color: storyColor('danger'), label: longRtlLegend, pattern: 'crosshatch' }]}
          .markers=${[{ id: 'long-rtl', lngLat: [2.3522, 48.8566], label: longRtlPopup }]}
          .mapStyle=${OFFLINE_RASTER_STYLE}
        ></lr-map>
      </div>
    </div>
  `,
};

export const RouteSpeed: Story = {
  parameters: { docs: { description: { story: 'Numeric route colors, width and opacity are managed by dataLayers. The same stops feed the gradient legend; reassign dataLayers when a filter or speed metric changes. Style reloads and ancestor theme changes preserve the declarative layer.' } } },
  render: () => {
    const stops: [number, string][] = [[0, storyColor('brand')], [50, storyColor('warning')], [100, storyColor('danger')]];
    const layer: LyraMapGeoJsonDataLayer = {
      sourceId: 'routes',
      geojson: { type: 'FeatureCollection', features: [20, 50, 85].map((speed, index) => ({
        type: 'Feature', id: `route-${index}`, properties: { speed },
        geometry: { type: 'LineString', coordinates: [[-0.025, (index - 1) * 0.01], [0.025, (index - 1) * 0.01]] },
      })) },
      line: { field: 'speed', stops, width: 5, opacity: 0.9 },
    };
    return html`<lr-map label="Route speeds" .mapStyle=${OFFLINE_RASTER_STYLE} zoom="12"
      .dataLayers=${[layer]} .legendGradient=${stops}
      legend-gradient-lo-label="0 km/h" legend-gradient-hi-label="100 km/h"></lr-map>`;
  },
};

export const RouteCategories: Story = {
  parameters: { docs: { description: { story: 'Zoom to change the stroke width. Travel mode sets the color and dash, while weekday journeys are dimmed independently. Toggling a travel mode in the legend multiplies each matching route’s opacity.' } } },
  render: () => {
    const colors = [['Rail', storyColor('brand')], ['Air', storyColor('danger')]] as const;
    const layer: LyraMapGeoJsonDataLayer = {
      sourceId: 'journey',
      geojson: { type: 'FeatureCollection', features: colors.map(([mode], index) => ({
        type: 'Feature', properties: { mode, day: index === 0 ? 'Weekday' : 'Weekend' },
        geometry: { type: 'LineString', coordinates: [[-0.025, 0], [0, 0.01 * index], [0.025, 0.015 * index]] },
      })) },
      line: { field: 'mode', colors, dash: [['Air', [3, 2]]], widthStops: [[9, 2], [14, 8]], opacityField: 'day', opacities: [['Weekday', 0.65]] },
    };
    return html`<lr-map label="Rail and air routes" .mapStyle=${OFFLINE_RASTER_STYLE} zoom="12"
      .dataLayers=${[layer]} legend-interactive .legend=${colors.map(([label, color]) => ({ label, value: label, color }))}></lr-map>`;
  },
};

export const NavigationAndScale: Story = {
  parameters: { docs: { description: { story: 'Standard MapLibre NavigationControl and ScaleControl added through the public map getter receive shadow-root styles, localized button names and public CSS parts. Positions follow text direction. The legend reserves room for controls and attribution; ScaleControl owns unit formatting and viewport updates.' } } },
  render: () => html`<lr-map label="Map with navigation controls"
    style="--lr-map-scale-shadow: var(--lr-shadow-s); --lr-map-scale-block-size: 2rem; --lr-map-scale-font-family: var(--lr-font-mono)"
    .mapStyle=${OFFLINE_RASTER_STYLE}
    .legendGradient=${[[0, storyColor('brand')], [100, storyColor('danger')]]}
    @lr-map-load=${async (event: Event) => {
      const el = event.currentTarget as import('../../lr-map.js').LyraMap;
      const map = el.map as import('@aceshooting/lyra-map').Map | undefined;
      if (!map) return;
      const [{ NavigationControl }, { ScaleControl }] = await Promise.all([
        import('@aceshooting/lyra-map/controls/navigation'),
        import('@aceshooting/lyra-map/controls/scale'),
      ]);
      if (!el.isConnected || el.map !== map) return;
      map.addControl(new NavigationControl(), 'bottom-right');
      map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left');
    }}></lr-map>`,
};

export const GlassNavigationAndScale: Story = {
  ...NavigationAndScale,
  decorators: [(story) => html`<div data-lr-surface="glass">${story()}</div>`],
  parameters: { docs: { description: { story: 'Navigation, scale, attribution and legend share the surrounding Glass material. The map keeps its data colors and native controls. Choose Solid or increased contrast for opaque chrome.' } } },
};

export const ClassifiedPoints: Story = {
  args: { zoom: 13 },
  argTypes: { zoom: { control: { type: 'range', min: 10, max: 18, step: 1 } } },
  parameters: { docs: { description: { story: 'One clustered source retains cross-category aggregation. Increase zoom past 14 to see category colors, visit bands (10/12/14/16px radii), and filled/outlined path icons. point.radius names its own numeric field independently of category colors; cluster-count sizes stay independent. The same feature is returned by lr-map-click on its circle or icon, and CSS token colors follow the theme. Each legend row is handed the very icon record its category draws on the map, so the key shows the symbol instead of describing it in color alone.' } } },
  render: ({ zoom }) => {
    const categories = ['home', 'work', 'shop'];
    const icons = [
      { value: 'home', path: 'M2 12L12 2L22 12V22H2Z' },
      { value: 'work', path: 'M8 6V3H16V6M3 6H21V21H3ZM3 11H21',
        mode: 'stroke', strokeWidth: 1.75, lineCap: 'round', lineJoin: 'round' },
      { value: 'shop', path: 'M4 2H20L23 9H21V22H3V9H1ZM6 12V20H10V12Z' },
    ] as const satisfies readonly LyraMapPointIcon[];
    const layer: LyraMapGeoJsonDataLayer = {
      sourceId: 'places', cluster: {},
      geojson: { type: 'FeatureCollection', features: Array.from({ length: 1200 }, (_, index) => ({
        type: 'Feature', id: index, properties: { category: categories[index % 3], visits: [1, 20, 70, 150][Math.floor(index / 3) % 4] },
        geometry: { type: 'Point', coordinates: [((index % 40) - 20) * 0.001, (Math.floor(index / 40) - 15) * 0.001] },
      })) },
      point: { field: 'category', colors: [['home', storyColor('brand')], ['work', storyColor('success')], ['shop', storyColor('warning')]],
        radius: { field: 'visits', stops: [[0, 10], [10, 12], [50, 14], [100, 16]], fallback: 10 },
        strokeWidth: 1, iconSize: 14,
        icons,
      },
    };
    return html`<lr-map label="Classified locations" .mapStyle=${OFFLINE_RASTER_STYLE} .zoom=${zoom}
      .dataLayers=${[layer]} .legend=${[
        { label: 'Home', color: storyColor('brand'), pattern: 'solid', icon: icons[0] },
        { label: 'Work', color: storyColor('success'), pattern: 'diagonal', icon: icons[1] },
        { label: 'Shop', color: storyColor('warning'), pattern: 'dots', icon: icons[2] },
      ]}></lr-map>`;
  },
};

export const ClusteredImageMarkers: Story = {
  render: () => {
    const layer: LyraMapGeoJsonDataLayer = {
      sourceId: 'places', cluster: { zoomOnClick: true },
      point: { image: { field: 'thumbnail', size: 40, shape: 'circle', border: storyColor('brand') } },
      geojson: { type: 'FeatureCollection', features: [-0.24, 0.12, 0.125].map((longitude, index) => ({
        type: 'Feature', id: index, properties: { thumbnail: index === 1 ? './lyra-mark.svg' : './fixtures/story-image.svg' },
        geometry: { type: 'Point', coordinates: [longitude, 0] },
      })) },
    };
    return html`<lr-map label="Clustered image markers" .zoom=${9} .center=${[0, 0]}
      .mapStyle=${OFFLINE_RASTER_STYLE} .dataLayers=${[layer]}></lr-map>`;
  },
};

/** Shared with both interactive-legend stories so the key and the layer can never describe
 *  different categories: one record drives `point.colors`, `point.icons` and every legend row. */
const INTERACTIVE_CATEGORIES = [
  { value: 'home', label: 'Home', tone: 'brand', pattern: 'solid',
    path: 'M2 12L12 2L22 12V22H2Z' },
  { value: 'work', label: 'Work', tone: 'success', pattern: 'diagonal',
    path: 'M8 6V3H16V6M3 6H21V21H3ZM3 11H21' },
  { value: 'shop', label: 'Shop', tone: 'warning', pattern: 'dots',
    path: 'M4 2H20L23 9H21V22H3V9H1ZM6 12V20H10V12Z' },
] as const;

function interactiveLayer(): LyraMapGeoJsonDataLayer {
  const icons = INTERACTIVE_CATEGORIES.map(
    ({ value, path }) => ({ value, path }) satisfies LyraMapPointIcon,
  );
  return {
    sourceId: 'places',
    geojson: { type: 'FeatureCollection', features: Array.from({ length: 900 }, (_, index) => ({
      type: 'Feature', id: index,
      properties: { category: INTERACTIVE_CATEGORIES[index % 3]!.value },
      geometry: { type: 'Point', coordinates: [((index % 30) - 15) * 0.0015, (Math.floor(index / 30) - 15) * 0.0015] },
    })) },
    point: {
      field: 'category',
      colors: INTERACTIVE_CATEGORIES.map(({ value, tone }) => [value, storyColor(tone)] as const),
      radius: 8, strokeWidth: 1, iconSize: 12, icons,
    },
  };
}

function interactiveLegend(): LyraMapLegendEntry[] {
  return INTERACTIVE_CATEGORIES.map(({ value, label, tone, pattern, path }) => ({
    value, label, color: storyColor(tone), pattern, icon: { value, path },
  }));
}

export const InteractiveLegend: Story = {
  parameters: { docs: { description: { story: 'Opt-in with `legend-interactive`. Every legend row that carries its own `value` becomes a native toggle button: Tab reaches each one, Enter and Space activate it, and its `aria-pressed` renders the literal "true"/"false" rather than being dropped when unpressed. Hiding a category mutes its points, point strokes and point icons through `--lr-map-hidden-category-opacity` (default 0.15) instead of removing them, so the geography stays legible; the row itself dims only its decorative swatch and re-colours its label through the quiet text token, keeping AA contrast. Interactive rows carry the shared `--lr-icon-button-size` hit-area floor, so they are ~40px tall instead of ~18px; the panel scrolls within the map allocation. Each activation emits the cancelable `lr-map-legend-toggle-request` and announces through the shared polite live region.' } } },
  render: () => html`<lr-map
    label="Interactive category legend"
    legend-interactive
    .mapStyle=${OFFLINE_RASTER_STYLE}
    .zoom=${13}
    .dataLayers=${[interactiveLayer()]}
    .legend=${interactiveLegend()}
  ></lr-map>`,
};

export const InteractiveLegendCheckboxRole: Story = {
  parameters: { docs: { description: { story: 'Opt-in with `legend-control-role="checkbox"` alongside `legend-interactive`. Renders the SAME row -- swatch, label, click handler, Tab/Enter/Space activation -- but exposes it as `role="checkbox"` with `aria-checked` in place of `aria-pressed`. Prefer this when the legend reads as a set of independent show/hide toggles (a checklist) rather than a set of pressed/unpressed actions; prefer the default `button` role when the legend reads as filtering actions. A hidden category renders `aria-checked="false"`, inverted the same way `aria-pressed` already was.' } } },
  render: () => html`<lr-map
    label="Checkbox-role category legend"
    legend-interactive
    legend-control-role="checkbox"
    .mapStyle=${OFFLINE_RASTER_STYLE}
    .zoom=${13}
    .dataLayers=${[interactiveLayer()]}
    .legend=${interactiveLegend()}
  ></lr-map>`,
};

export const InteractiveLegendControlledHost: Story = {
  parameters: { docs: { description: { story: 'A controlled host: the listener calls `preventDefault()` on `lr-map-legend-toggle-request`, so the component writes nothing at all — no `hiddenCategories`, no `aria-pressed` change, no paint change and no announcement — and the host assigns its own set from the proposal in `event.detail.hiddenCategories`. Here it refuses to hide the last visible category, which is a policy the component deliberately does not encode. A programmatic `hiddenCategories` assignment reconciles without emitting the event, so this loop cannot recur.' } } },
  render: () => {
    const onToggle = (event: Event): void => {
      const toggle = event as CustomEvent<{ readonly hiddenCategories: readonly string[] }>;
      toggle.preventDefault();
      const proposed = toggle.detail.hiddenCategories;
      if (proposed.length >= INTERACTIVE_CATEGORIES.length) return;
      (event.currentTarget as HTMLElement & { hiddenCategories: readonly string[] }).hiddenCategories = proposed;
    };
    return html`<lr-map
      label="Host-controlled category legend"
      legend-interactive
      @lr-map-legend-toggle-request=${onToggle}
      .mapStyle=${OFFLINE_RASTER_STYLE}
      .zoom=${13}
      .dataLayers=${[interactiveLayer()]}
      .legend=${interactiveLegend()}
    ></lr-map>`;
  },
};

export const LegendHeaderSlot: Story = {
  parameters: { docs: { description: { story: 'The `legend-start` slot renders at the TOP of the legend panel — ahead of the gradient bar and every projected row — where the original `legend` slot renders after them. Before it existed, a host-authored panel header could only ever be a footer. Both slots are shown here at once: the header names the key, the footer carries the attribution note. Either one alone opens the panel, exactly as `legend` content alone already did, and neither is made interactive by `legend-interactive`.' } } },
  render: () => html`<lr-map
    label="Legend with a slotted header and footer"
    .mapStyle=${OFFLINE_RASTER_STYLE}
    .zoom=${13}
    .legend=${legend()}
  >
    <strong slot="legend-start">Risk band</strong>
    <small slot="legend">Source: internal survey</small>
  </lr-map>`,
};

export const CollapsibleLegend: Story = {
  parameters: { docs: { description: { story: 'Opt-in with `legend-collapsible`. The panel grows a native disclosure button whose visible localized text is its accessible name and whose `aria-expanded` renders the literal "true"/"false"; it points at the row list through `aria-controls` inside the same shadow root. `legendOpen` defaults **open**, so adding only `legend-collapsible` never hides an existing key — write `legend-open="false"` to start collapsed (it is a true-defaulting boolean, so the string form is required; the bare attribute cannot express `false`). Collapsing hides the gradient, the rows, the `legend-limit` summary and the trailing `legend` slot, while the `legend-start` slot and the disclosure itself stay visible, so a slotted header survives the collapse and the control that restores the key is never what the collapse hides.' } } },
  render: () => html`<lr-map
    label="Collapsible legend"
    legend-collapsible
    .mapStyle=${OFFLINE_RASTER_STYLE}
    .zoom=${13}
    .dataLayers=${[interactiveLayer()]}
    .legend=${interactiveLegend()}
  >
    <strong slot="legend-start">Places</strong>
  </lr-map>`,
};

export const CollapsibleLegendControlledHost: Story = {
  parameters: { docs: { description: { story: 'A controlled host: the listener calls `preventDefault()` on `lr-map-legend-panel-toggle-request`, so the component writes nothing at all — no `legendOpen`, no `aria-expanded` change and no re-render — and the host assigns its own value from the proposal in `event.detail.open`. Here it refuses to collapse the panel while a category is hidden, because the key is the only thing explaining the muted points; that is a policy the component deliberately does not encode. A programmatic `legendOpen` assignment reconciles without emitting the event, so this loop cannot recur.' } } },
  render: () => {
    const onPanelToggle = (event: Event): void => {
      const proposal = event as CustomEvent<{ readonly open: boolean }>;
      proposal.preventDefault();
      const map = event.currentTarget as HTMLElement & {
        legendOpen: boolean;
        hiddenCategories: readonly string[];
      };
      if (!proposal.detail.open && map.hiddenCategories.length > 0) return;
      map.legendOpen = proposal.detail.open;
    };
    return html`<lr-map
      label="Host-controlled legend disclosure"
      legend-collapsible
      legend-interactive
      @lr-map-legend-panel-toggle-request=${onPanelToggle}
      .mapStyle=${OFFLINE_RASTER_STYLE}
      .zoom=${13}
      .dataLayers=${[interactiveLayer()]}
      .legend=${interactiveLegend()}
    ></lr-map>`;
  },
};

export const SectionedLegend: Story = {
  parameters: { docs: { description: { story: 'A `group` on a legend entry splits one flat key into labelled sections, which is what a map painting two layers at once needs. Consecutive entries sharing an identical `group` render as one section — a visible heading plus a `role="group"` the heading names — and an entry with no `group` keeps its declared position rather than being hoisted or sunk. Declaration order is never rewritten, so a repeated group after an interruption opens a second section instead of merging. `group` is caller-supplied data: it renders verbatim and is never resolved through the locale catalogue. Sections are not rows: the 100-row cap and the `legend-limit` summary still count rows.' } } },
  render: () => html`<lr-map
    label="Sectioned legend"
    legend-collapsible
    .mapStyle=${OFFLINE_RASTER_STYLE}
    .zoom=${13}
    .legend=${[
      { color: storyColor('brand'), label: 'Bus', pattern: 'solid', group: 'Transit' },
      { color: storyColor('success'), label: 'Tram', pattern: 'diagonal', group: 'Transit' },
      { color: storyColor('warning'), label: 'Unclassified', pattern: 'dots' },
      { color: storyColor('danger'), label: 'Flood plain', pattern: 'crosshatch', group: 'Hazards' },
    ] satisfies LyraMapLegendEntry[]}
  ></lr-map>`,
};

/** `legend-flow="column"` fills each `--lr-map-legend-columns` column top to bottom, so a sorted
 * key reads down; the group heading spans the columns above its rows. */
export const ColumnFlowLegend: Story = {
  render: () => html`<lr-map
    label="Column flow legend"
    legend-flow="column" legend-interactive legend-control-role="checkbox"
    style="--lr-map-legend-columns: 2"
    .mapStyle=${OFFLINE_RASTER_STYLE}
    .zoom=${13}
    .legend=${[
      { color: storyColor('brand'), label: 'Bus', value: 'bus', icon: { path: 'M3 5H21V18H3Z' }, pattern: 'solid', group: 'Transit' },
      { color: storyColor('success'), label: 'Ferry', value: 'ferry', pattern: 'solid', group: 'Transit' },
      { color: storyColor('warning'), label: 'Metro', value: 'metro', pattern: 'solid', group: 'Transit' },
      { color: storyColor('danger'), label: 'Tram', value: 'tram', pattern: 'solid', group: 'Transit' },
    ] satisfies LyraMapLegendEntry[]}
  ></lr-map>`,
};

/** An explicit source diff changes one stable feature without replacing the collection. */
export const IncrementalSourceUpdate: Story = {
  render: () => {
    let map: LyraMap | undefined;
    let value = 0;
    const dataLayers: LyraMapGeoJsonDataLayer[] = [{ sourceId: 'points', geojson: {
      type: 'FeatureCollection', features: [{ type: 'Feature', id: 'point',
        geometry: { type: 'Point', coordinates: [0, 0] }, properties: { value: 0 } }],
    } }];
    return html`<button @click=${() => map?.updateSourceData('points', {
      update: [{ id: 'point', addOrUpdateProperties: [{ key: 'value', value: ++value }] }],
    })}>Update feature value</button>
    <lr-map ${ref(element => { map = element as LyraMap | undefined; })}
      label="Incremental point data" .mapStyle=${OFFLINE_RASTER_STYLE} .dataLayers=${dataLayers}
      .center=${[0, 0]} zoom="2"></lr-map>`;
  },
};

/** Larger point collections use clustered GeoJSON instead of individual DOM markers. */
export const MarkerInspectionLimit: Story = {
  render: () => html`<lr-map label="Bounded markers" .mapStyle=${OFFLINE_RASTER_STYLE}
    .markers=${Array.from({ length: 2001 }, (_, index) => ({ id: String(index), lngLat: [index % 180, 0] }))}
    @lr-map-load=${(event: Event) => {
      const map = event.currentTarget as LyraMap;
      map.title = map.markersTruncated ? 'The first 2,000 marker entries are shown.' : '';
    }}></lr-map>`,
};

/** A row of unit squares south-east of Paris; `null` leaves a square without a `value` property. */
function valueSquares(values: readonly (number | null)[]): LyraMapChoroplethLayer['geojson'] {
  return {
    type: 'FeatureCollection',
    features: values.map((value, index) => {
      const west = 2.2 + index * 0.08;
      return {
        type: 'Feature' as const,
        id: index,
        properties: { name: `Area ${index + 1}`, ...(value === null ? {} : { value }) },
        geometry: {
          type: 'Polygon' as const,
          coordinates: [[
            [west, 48.9], [west + 0.07, 48.9], [west + 0.07, 48.83], [west, 48.83], [west, 48.9],
          ]],
        },
      };
    }),
  };
}

const AREA_VALUES = [12, null, 34, 58, null, 76, 91, 23];

/**
 * `choropleth.noData` paints features without a value (here Area 2 and Area 5) with its own color
 * and outline instead of leaving them unpainted, and reports `noData: true` when one is clicked.
 * `choroplethLegend` derives the key from the layer: one swatch per band of the step ramp plus a
 * hatched swatch captioned with the `noData` label. `LYRA_MAP_EMPTY_STYLE` keeps the map free of a
 * basemap and of tile requests.
 */
export const ChoroplethNoData: Story = {
  render: () => {
    const choropleth: LyraMapChoroplethLayer = {
      sourceId: 'areas',
      field: 'value',
      interpolation: 'step',
      stops: [
        [0, storyColor('brand')],
        [40, storyColor('warning')],
        [80, storyColor('danger')],
      ],
      noData: { color: storyColor('noData'), strokeColor: storyColor('danger'), strokeWidth: 2, label: 'Not surveyed' },
      geojson: valueSquares(AREA_VALUES),
    };
    let readout: HTMLElement | undefined;
    return html`
      <div style="display: grid; gap: var(--lr-space-s)">
        <lr-map
          style="height: 20rem"
          label="Areas by value, with unsurveyed areas"
          center="[2.48, 48.865]"
          zoom="10.5"
          choropleth-legend
          .choropleth=${choropleth}
          .mapStyle=${LYRA_MAP_EMPTY_STYLE}
          @lr-map-click=${(event: CustomEvent<{ feature?: { properties?: { name?: string } }; noData?: true }>) => {
            if (!readout) return;
            const name = event.detail.feature?.properties?.name;
            readout.textContent = name
              ? `${name}: ${event.detail.noData ? 'no data' : 'has a value'}`
              : 'Click an area';
          }}
        ></lr-map>
        <span ${ref((node) => (readout = node as HTMLElement | undefined))} role="status">Click an area</span>
      </div>
    `;
  },
};

/**
 * A continuous ramp derives a gradient bar from `choropleth.stops`, with the interior stops as ticks.
 * `legendGradientTicks` places its own labelled marks at true positions on the ramp instead.
 */
export const ChoroplethGradientTicks: Story = {
  render: () => {
    const choropleth: LyraMapChoroplethLayer = {
      sourceId: 'areas',
      field: 'value',
      interpolation: 'logarithmic',
      stops: [
        [0, storyColor('brand')],
        [25, storyColor('warning')],
        [100, storyColor('danger')],
      ],
      noData: {},
      geojson: valueSquares(AREA_VALUES),
    };
    return html`
      <lr-map
        style="height: 20rem"
        label="Areas by value on a logarithmic ramp"
        center="[2.48, 48.865]"
        zoom="10.5"
        choropleth-legend
        legend-gradient-lo-label="0"
        legend-gradient-hi-label="100+"
        .legendGradientTicks=${[{ value: 25, label: 'Median' }, 60]}
        .choropleth=${choropleth}
        .mapStyle=${LYRA_MAP_EMPTY_STYLE}
      ></lr-map>
    `;
  },
};

/**
 * `cluster.zoomOnClick` eases the camera into a clicked cluster at the zoom where it breaks apart;
 * reduced motion makes it a jump.
 */
export const ClusterZoomOnClick: Story = {
  render: () => {
    let seed = 20261020;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const dataLayers: LyraMapGeoJsonDataLayer[] = [
      {
        sourceId: 'stops',
        tone: 'accent',
        cluster: { radius: 60, maxZoom: 14, zoomOnClick: true },
        geojson: {
          type: 'FeatureCollection',
          features: Array.from({ length: 300 }, (_unused, index) => ({
            type: 'Feature' as const,
            id: index,
            properties: { stop: index },
            geometry: {
              type: 'Point' as const,
              coordinates: [2.2 + random() * 0.3, 48.8 + random() * 0.15],
            },
          })),
        },
      },
    ];
    return html`
      <lr-map
        style="height: 20rem"
        label="Clustered stops; click a cluster to zoom into it"
        center="[2.35, 48.875]"
        zoom="9.5"
        .dataLayers=${dataLayers}
        .mapStyle=${OFFLINE_RASTER_STYLE}
      ></lr-map>
    `;
  },
};

/**
 * `controls` adds the standard navigation and scale controls declaratively, with a corner for each
 * and a scale `unit`; changing it replaces only the control whose options changed. Button names
 * follow the element's language.
 */
export const DeclarativeControls: Story = {
  render: () => {
    let map: LyraMap | undefined;
    let imperial = false;
    return html`
      <div style="display: grid; gap: var(--lr-space-s)">
        <lr-button
          @click=${() => {
            imperial = !imperial;
            if (map) map.controls = { navigation: { position: 'top-right' }, scale: { position: 'bottom-left', unit: imperial ? 'imperial' : 'metric' } };
          }}
          >Toggle metric / imperial</lr-button
        >
        <lr-map
          ${ref((node) => (map = node as LyraMap | undefined))}
          style="height: 20rem"
          label="Map with declarative controls"
          center="[2.3522, 48.8566]"
          zoom="9"
          .controls=${{ navigation: { position: 'top-right' }, scale: { position: 'bottom-left', unit: 'metric' } }}
          .mapStyle=${OFFLINE_RASTER_STYLE}
        ></lr-map>
      </div>
    `;
  },
};

/**
 * The `anchor` slot shows content at `anchorLngLat`: above the point, flipped below near the top
 * edge, following the camera, and hidden while the point is off screen. Click an area to anchor its
 * details there; this replaces a hand-positioned popup.
 */
export const AnchoredFeatureDetails: Story = {
  render: () => {
    let map: LyraMap | undefined;
    let title: HTMLElement | undefined;
    const choropleth: LyraMapChoroplethLayer = {
      sourceId: 'areas',
      field: 'value',
      stops: [[0, storyColor('brand')], [100, storyColor('danger')]],
      noData: {},
      geojson: valueSquares(AREA_VALUES),
    };
    return html`
      <lr-map
        ${ref((node) => (map = node as LyraMap | undefined))}
        style="height: 20rem"
        label="Areas; click one to show its details"
        center="[2.48, 48.865]"
        zoom="10.5"
        .choropleth=${choropleth}
        .mapStyle=${LYRA_MAP_EMPTY_STYLE}
        @lr-map-click=${(event: CustomEvent<{ lngLat: [number, number]; feature?: { properties?: { name?: string } } }>) => {
          const name = event.detail.feature?.properties?.name;
          if (title) title.textContent = name ?? '';
          if (map) map.anchorLngLat = name ? event.detail.lngLat : null;
        }}
      >
        <div slot="anchor" role="group" aria-labelledby="anchored-details-title">
          <strong id="anchored-details-title" ${ref((node) => (title = node as HTMLElement | undefined))}></strong>
          <lr-button size="small" @click=${() => { if (map) map.anchorLngLat = null; }}>Close</lr-button>
        </div>
      </lr-map>
    `;
  },
};

/**
 * `maxBounds` applies even while the map shows the whole world at a fractional zoom below 1, where
 * the engine rejects the same box, and restores the camera afterwards.
 */
/** Builds a regular grid of square polygons with `count` cells per side, centred on 0,0. */
function cellGrid(count: number, size: number) {
  const features = [];
  for (let row = 0; row < count; row++) for (let column = 0; column < count; column++) {
    const x = (column - count / 2) * size, y = (row - count / 2) * size;
    features.push({ type: 'Feature' as const, id: row * count + column,
      properties: { tier: (row + column) % 3 === 0 ? 'district' : 'commune', share: ((row * 7 + column * 13) % 100) / 100 },
      geometry: { type: 'Polygon' as const, coordinates: [[[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]]] } });
  }
  return { type: 'FeatureCollection' as const, features };
}

/** Large GeoJSON overlay: data kept by identity, native expressions, a filter, a zoom range,
 *  `before` ordering under the outline, picking and feature state. */
export const LargeStyledGeoJson: Story = {
  render: () => {
    const grid = cellGrid(120, 0.25);
    let map: LyraMap | undefined;
    let status: HTMLElement | undefined;
    let selected: string | number | undefined;
    return html`
      <p>14,400 polygons in one GeoJSON overlay, painted by native expressions between zoom 2 and 9.</p>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Large styled GeoJSON overlay" center="[0, 0]" zoom="4" style="block-size: 24rem"
        .mapStyle=${LYRA_MAP_EMPTY_STYLE}
        .overlays=${{
          sources: [
            { id: 'cells', source: { type: 'geojson', data: grid } },
            { id: 'outline', source: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: {
              type: 'LineString', coordinates: [[-15, -15], [15, -15], [15, 15], [-15, 15], [-15, -15]] } } } },
          ],
          layers: [
            { layer: { id: 'outline-line', type: 'line', source: 'outline', paint: { 'line-color': storyColor('danger'), 'line-width': 3 } } },
            { interactive: true, before: 'outline-line', layer: {
              id: 'cells-fill', type: 'fill', source: 'cells', minzoom: 2, maxzoom: 9,
              filter: ['==', ['get', 'tier'], 'commune'],
              paint: {
                'fill-color': ['coalesce', ['feature-state', 'color'],
                  ['interpolate', ['linear'], ['get', 'share'], 0, storyColor('success'), 1, storyColor('warning')]],
                'fill-opacity': ['interpolate', ['linear'], ['zoom'], 2, 0.3, 6, 0.8],
              },
            } },
          ],
        }}
        @lr-map-click=${(event: CustomEvent<{ sourceId?: string; hit?: { id?: string | number } }>) => {
          if (!map) return;
          if (selected !== undefined) map.removeFeatureState({ origin: 'overlay', source: 'cells', id: selected });
          selected = event.detail.hit?.id;
          if (selected !== undefined) map.setFeatureState({ origin: 'overlay', source: 'cells', id: selected }, { color: storyColor('brand') });
          if (status) status.textContent = selected === undefined ? 'Map background' : `${event.detail.sourceId} cell ${selected}`;
        }}
      ></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Click a cell to select it.</p>
    `;
  },
};

/** Reassign fresh overlay descriptors to change paint, layout, filter and zoom bounds
 * while the same native source and layer remain installed. */
export const MutableOverlayLayer: Story = {
  render: () => {
    const data = { type: 'FeatureCollection', features: [
      { type: 'Feature', properties: { side: 'west' }, geometry: { type: 'Polygon', coordinates: [[[-12, -8], [-2, -8], [-2, 8], [-12, 8], [-12, -8]]] } },
      { type: 'Feature', properties: { side: 'east' }, geometry: { type: 'Polygon', coordinates: [[[2, -8], [12, -8], [12, 8], [2, 8], [2, -8]]] } },
    ] };
    let map: LyraMap | undefined, east = false, hidden = false;
    let status: HTMLElement | undefined;
    const snapshot = (): LyraMapOverlays => ({
      sources: [{ id: 'regions', source: { type: 'geojson', data } }],
      layers: [{ interactive: true, layer: {
        id: 'region-fill', type: 'fill', source: 'regions', minzoom: east ? 3 : 2, maxzoom: east ? 8 : 9,
        filter: ['==', ['get', 'side'], east ? 'east' : 'west'],
        layout: { visibility: hidden ? 'none' : 'visible' },
        paint: { 'fill-color': east ? storyColor('success') : storyColor('brand'), 'fill-opacity': east ? 0.8 : 1 },
      } }],
    });
    const update = () => {
      if (map) map.overlays = snapshot();
      if (status) status.textContent = hidden ? 'Overlay hidden' : `${east ? 'Eastern' : 'Western'} region visible`;
    };
    return html`
      <lr-button @click=${() => { east = !east; update(); }}>Switch region and paint</lr-button>
      <lr-button @click=${() => { hidden = !hidden; update(); }}>Toggle visibility</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Mutable overlay layer" center="[0, 0]" zoom="4" style="block-size: 20rem"
        .mapStyle=${LYRA_MAP_EMPTY_STYLE} .overlays=${snapshot()}></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Western region visible</p>
    `;
  },
};

/** `minZoom`/`maxZoom` clamp gestures, commands and fits. */
export const ZoomLimits: Story = {
  render: () => {
    let map: LyraMap | undefined;
    return html`
      <lr-button @click=${() => map?.flyTo({ zoom: 22 })}>Zoom in fully</lr-button>
      <lr-button @click=${() => map?.flyTo({ zoom: 0 })}>Zoom out fully</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Zoom limited to levels 3 to 8" center="[10, 50]" zoom="4" min-zoom="3" max-zoom="8"
        style="block-size: 20rem" .mapStyle=${OFFLINE_RASTER_STYLE} .controls=${{ navigation: true }}></lr-map>
    `;
  },
};

/** The engine's unnamed `#zoom/lat/lng` fragment, so existing deep links keep working. Disabled in
 *  this embedded demo unless switched on, because Storybook owns its frame's URL. */
export const UnnamedHash: Story = {
  render: () => {
    let map: LyraMap | undefined;
    return html`
      <lr-button @click=${() => { if (map) map.hash = map.hash === true ? false : true; }}>Toggle URL camera</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Camera in the unnamed URL fragment" hash-format="unnamed" center="[6.13, 49.61]" zoom="8"
        style="block-size: 20rem" .mapStyle=${OFFLINE_RASTER_STYLE}></lr-map>
      <p>With the URL camera on, the frame URL reads <code>#zoom/lat/lng</code>; a valid one there beats the initial fit.</p>
    `;
  },
};

/** More than 64 atlas images, a signed-distance-field icon recolored by `icon-color`, and icons
 *  supplied on demand by `imageProvider`. */
export const SpriteCatalogAndLazyImages: Story = {
  render: () => {
    const shape = (fill: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="${fill}"/></svg>`;
    const catalog = Array.from({ length: 96 }, (_, index) => ({ id: `poi-${index}`, width: 24, height: 24, pixelRatio: 1,
      source: { kind: 'svg' as const, markup: shape(index % 2 ? storyColor('success') : storyColor('warning')) } }));
    const points = Array.from({ length: 12 }, (_, index) => ({ type: 'Feature' as const, id: index,
      properties: { icon: index < 6 ? `poi-${index * 16}` : `station-${index}` },
      geometry: { type: 'Point' as const, coordinates: [(index % 6) * 4 - 10, index < 6 ? 3 : -3] } }));
    return html`
      <p>The top row uses the 96-image catalog; the bottom row is supplied on demand as SDF icons.</p>
      <lr-map label="Sprite catalog and lazy icons" center="[0, 0]" zoom="4" style="block-size: 20rem"
        .mapStyle=${LYRA_MAP_EMPTY_STYLE} .images=${catalog}
        .imageProvider=${(id: string) => id.startsWith('station-')
          ? { id, width: 32, height: 32, pixelRatio: 1, sdf: true, source: { kind: 'svg', markup: shape(storyColor('text')) } }
          : undefined}
        .overlays=${{
          sources: [{ id: 'places', source: { type: 'geojson', data: { type: 'FeatureCollection', features: points } } }],
          layers: [{ interactive: true, layer: { id: 'places-icon', type: 'symbol', source: 'places',
            layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true },
            paint: { 'icon-color': storyColor('brand') } } }],
        }}
      ></lr-map>
    `;
  },
};

export const BoundsAtWholeWorldZoom: Story = {
  render: () => html`
    <lr-map
      style="height: 20rem"
      label="World map limited to Europe"
      center="[10, 50]"
      zoom="0.4"
      .maxBounds=${[[-30, 30], [50, 72]]}
      .mapStyle=${OFFLINE_RASTER_STYLE}
    ></lr-map>
  `,
};

/** Canvas clicks use the declared corners, including transparent pixels. */
export const CanvasFootprint: Story = {
  render: () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d')!;
    context.fillStyle = storyColor('brand');
    context.fillRect(0, 0, 32, 64);
    const layer: LyraMapCanvasDataLayer = {
      kind: 'canvas', sourceId: 'local-heat', canvas, animate: false,
      coordinates: [[-5, 5], [5, 5], [5, -5], [-5, -5]],
      interactive: true, category: 'heat', priority: 1,
    };
    let map: LyraMap | undefined;
    let status: HTMLElement | undefined;
    return html`
      <p>The full four-corner footprint is clickable, including its transparent half.</p>
      <lr-button @click=${() => { if (map) map.hiddenCategories = map.hiddenCategories.length ? [] : ['heat']; }}>Toggle category</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Canvas footprint interaction" center="[0, 0]" zoom="3" style="block-size: 22rem"
        .mapStyle=${LYRA_MAP_EMPTY_STYLE} .dataLayers=${[layer]}
        .legend=${[{ value: 'heat', label: 'Heat footprint', color: storyColor('brand'), pattern: 'solid' }]}
        @lr-map-click=${(event: CustomEvent<{ sourceId?: string }>) => {
          if (status) status.textContent = event.detail.sourceId ?? 'Map background';
        }}
      ></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Click the footprint or the surrounding map.</p>
    `;
  },
};

export const OwnedResourcesAndReadiness: Story = {
  render: () => {
    let status: HTMLElement | undefined;
    return html`
      <p>Owned native resources survive style replacement; overrides style the base layer.</p>
      <lr-map label="Owned native resources" initialization="eager" style="block-size: 22rem"
        .mapStyle=${{ version: 8, sources: {}, layers: [{ id: 'background', type: 'background' }] }}
        .overlays=${{
          sources: [{ id: 'local-shape', source: { type: 'geojson', data: {
            type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[-5, 0], [5, 0]] },
          } } }],
          layers: [{ layer: { id: 'local-line', type: 'line', source: 'local-shape',
            paint: { 'line-color': storyColor('brand'), 'line-width': 4 } }, interactive: true }],
        }}
        .images=${[{ id: 'local-icon', source: { kind: 'svg', markup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="currentColor"/></svg>' }, width: 32, height: 32, pixelRatio: 1 }]}
        .styleOverrides=${[{ layerId: 'background', paint: { 'background-color': storyColor('brand') } }]}
        @lr-map-style-load=${async (event: Event) => {
          try { await (event.currentTarget as LyraMap).whenIdle(); if (status) status.textContent = 'Current resources are idle'; }
          catch { if (status) status.textContent = 'Readiness was interrupted'; }
        }}
      ></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Waiting for style readiness</p>
    `;
  },
};

export const PickingAndFeatureState: Story = {
  args: { allowPickCancellation: true },
  argTypes: { allowPickCancellation: { control: 'boolean' } },
  render: args => {
    let map: LyraMap | undefined;
    let status: HTMLElement | undefined;
    return html`
      <lr-button @click=${() => { if (map) map.pickMode = !map.pickMode; }}>Toggle coordinate picking</lr-button>
      <lr-button @click=${() => {
        const accepted = map?.setFeatureState({ origin: 'data-layer', source: 'site', id: 1 }, { selected: true });
        if (status) status.textContent = accepted ? JSON.stringify(map?.getFeatureState({ source: 'site', id: 1 })) : 'State was not admitted';
      }}>Set and read feature state</lr-button>
      <lr-button @click=${() => map?.removeFeatureState({ source: 'site', id: 1 })}>Clear feature state</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Picking and feature state" style="block-size: 22rem" .mapStyle=${LYRA_MAP_EMPTY_STYLE}
        .controls=${{ navigation: true, scale: true, geolocate: false, attribution: true }}
        .hash=${false} .interactiveBasemapLayers=${[]}
        .dataLayers=${[{ sourceId: 'site', interactive: true, priority: 2, geojson: {
          type: 'FeatureCollection', features: [{ type: 'Feature', id: 1, properties: {}, geometry: { type: 'Point', coordinates: [0, 0] } }],
        } }]}
        @lr-map-pick-cancel-request=${(event: Event) => { if (!args['allowPickCancellation']) event.preventDefault(); }}
        @lr-map-pick-cancel=${() => { if (status) status.textContent = 'Coordinate picking canceled.'; }}
        @lr-map-pick=${(event: CustomEvent) => { if (status) status.textContent = JSON.stringify(event.detail); }}
        @lr-map-contextmenu=${(event: CustomEvent) => { if (status) status.textContent = JSON.stringify(event.detail); }}
      ></lr-map>
      <p>Hash synchronization is disabled in this embedded demo. Set a distinct string key to enroll a map.</p>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Pick a coordinate or open the map context menu.</p>
    `;
  },
};

export const DrawingAndExplicitEditing: Story = {
  render: () => {
    let map: LyraMap | undefined;
    let completed: import('../../lr-map.js').LyraMapDrawingSnapshot | undefined;
    let status: HTMLElement | undefined;
    return html`
      <lr-button @click=${() => { if (map) map.drawMode = 'line'; }}>Draw line</lr-button>
      <lr-button @click=${() => { if (map) map.drawMode = 'polygon'; }}>Draw polygon</lr-button>
      <lr-button @click=${() => map?.undoDrawing()}>Undo</lr-button>
      <lr-button @click=${() => map?.completeDrawing()}>Finish</lr-button>
      <lr-button @click=${() => map?.cancelDrawing()}>Cancel</lr-button>
      <lr-button @click=${() => { if (completed) map?.editDrawing(completed); }}>Edit completed shape</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Line and polygon drawing" style="block-size: 22rem" .mapStyle=${LYRA_MAP_EMPTY_STYLE}
        @lr-map-draw-complete=${(event: CustomEvent<import('../../lr-map.js').LyraMapDrawingSnapshot>) => {
          completed = event.detail; if (status) status.textContent = JSON.stringify(event.detail);
        }}
        @lr-map-draw-cancel=${(event: CustomEvent) => { if (status) status.textContent = JSON.stringify(event.detail); }}
      ></lr-map>
      <p>Use pointer vertices or the map's keyboard center controls. Editing begins only with the explicit edit action.</p>
      <pre role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Complete a shape to inspect geometry and metrics.</pre>
    `;
  },
};

export const ControlAndLegendTokens: Story = {
  render: () => html`
    <lr-map label="Branded controls and a top-end legend" legend-placement="top-end" style="block-size: 22rem;
      --lr-map-control-size: 2.75rem; --lr-map-control-radius: var(--lr-radius-pill); --lr-map-control-hover-bg: var(--lr-color-brand-quiet);
      --lr-map-controls-inset-inline-start: 4rem; --lr-map-legend-font-size: var(--lr-font-size-sm); --lr-map-legend-columns: 2"
      .mapStyle=${LYRA_MAP_EMPTY_STYLE} .controls=${{ navigation: true, scale: true }} .legend=${legend()}>
      <section slot="legend">A second, application-owned key card stacks below.</section>
    </lr-map>`,
};

export const StickyDrawingWithEdit: Story = {
  render: () => html`<lr-map label="Sticky polygon drawing" style="block-size: 22rem" draw-mode="polygon" drawing-sticky
    drawing-complete-behavior="edit" .mapStyle=${LYRA_MAP_EMPTY_STYLE}></lr-map>
    <p>Finish a polygon to refine it at once; finishing the edit re-arms polygon drawing.</p>`,
};

export const StickyDrawingKeepOnFinish: Story = {
  render: () => html`<lr-map label="Sticky polygon drawing that keeps the finished shape" style="block-size: 22rem" draw-mode="polygon"
    drawing-sticky drawing-complete-behavior="edit" drawing-finish-behavior="keep" .mapStyle=${LYRA_MAP_EMPTY_STYLE}></lr-map>
    <p>Finish commits the edit and keeps the shape on the map; cancel or Escape ends it and re-arms polygon drawing.</p>`,
};

export const GroupedControlPillAndScale: Story = {
  render: () => html`<lr-map label="Pill-shaped control groups and scale" style="block-size: 22rem;
      --lr-map-control-group-radius: var(--lr-radius-pill); --lr-map-control-button-radius: 0;
      --lr-map-control-divider: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
      --lr-map-scale-radius: var(--lr-radius-pill); --lr-map-scale-padding-inline: var(--lr-space-s);
      --lr-map-scale-border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle)"
    .mapStyle=${LYRA_MAP_EMPTY_STYLE} .controls=${{ navigation: true, geolocate: true, scale: true }}></lr-map>`,
};

export const CornerLegendClearance: Story = {
  render: () => html`<lr-map label="A start-corner legend beside a tall end control column" style="block-size: 22rem;
      --lr-map-legend-max-inline-size: 60%; --lr-map-legend-row-gap: var(--lr-space-2xs)" legend-clearance="corner"
    .mapStyle=${LYRA_MAP_EMPTY_STYLE} .controls=${{ navigation: true, geolocate: true }} .legend=${legend()}></lr-map>`,
};

export const FooterLaneLegend: Story = {
  render: () => html`<lr-map label="A legend in a footer lane placed from the map edge" style="block-size: 22rem;
      --lr-map-legend-inset-block: 3rem; --lr-map-legend-group-columns: 2; --lr-map-legend-border: none" legend-clearance="none"
    .mapStyle=${LYRA_MAP_EMPTY_STYLE} .controls=${{ navigation: true, geolocate: true }} .legend=${legend()}></lr-map>`,
};

export const AnchorFillCard: Story = {
  render: () => html`<lr-map label="An anchored card with its own scrolling details" style="block-size: 22rem;
      --lr-map-anchor-close-reservation: 2.75rem" anchor-closable anchor-fill .mapStyle=${LYRA_MAP_EMPTY_STYLE}
    ${ref(node => { const map = node as LyraMap | undefined; if (map) map.anchorLngLat = [0, 0]; })}>
    <article slot="anchor" style="display: flex; flex-direction: column; min-block-size: 0; max-inline-size: 18rem">
      <h3 style="margin: 0; padding-inline-end: var(--lr-map-anchor-close-reservation)">Station 12</h3>
      <div style="flex: 1 1 auto; min-block-size: 0; overflow: auto">${Array.from({ length: 30 }, (_, i) => html`<p>Reading ${i + 1}</p>`)}</div>
    </article>
  </lr-map>`,
};

export const AnchorIconClose: Story = {
  parameters: {
    docs: {
      description: {
        story: 'With `anchor-close-appearance="icon"` the anchor slot\'s close action is the same icon button `lr-map-anchor` renders, named by the localized `close` string, with hover and press from the popup close-button properties.',
      },
    },
  },
  render: () => html`<lr-map label="An anchored note with an icon close button" style="block-size: 22rem"
    anchor-closable anchor-close-appearance="icon" .mapStyle=${LYRA_MAP_EMPTY_STYLE}
    ${ref(node => { const map = node as LyraMap | undefined; if (map) map.anchorLngLat = [0, 0]; })}>
    <p slot="anchor" style="margin: 0; max-inline-size: 16rem">Station 12 reports normal readings.</p>
  </lr-map>`,
};

export const OverlayGroupsAndAvoidedChrome: Story = {
  render: () => {
    const header = (node?: Element) => node as HTMLElement | undefined;
    let bar: HTMLElement | undefined;
    return html`<div style="position: relative">
      <div ${ref(node => { bar = header(node); })} style="position: absolute; inset-block-start: 0; inset-inline: 0; z-index: 2; padding: 0.75rem;
        background: var(--lr-color-surface-raised)">Floating application header</div>
      <lr-map label="Modules and an avoided header" style="block-size: 22rem" .mapStyle=${LYRA_MAP_EMPTY_STYLE}
        ${ref(node => {
          const map = node as LyraMap | undefined;
          if (!map) return;
          map.anchorAvoid = bar ? [bar] : [];
          map.setOverlayGroup('points', { sources: [{ id: 'points', source: { type: 'geojson', data: { type: 'FeatureCollection', features: [
            { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [2.35, 48.85] } }] } } }],
          layers: [{ layer: { id: 'points-circle', type: 'circle', source: 'points' } }] });
          map.anchorLngLat = [2.35, 48.85];
        })}><div slot="anchor">Anchored below the header</div></lr-map>
    </div>`;
  },
};

export const AnchorAvoidExplicitSide: Story = {
  render: () => {
    let search: HTMLElement | undefined;
    return html`<div style="position: relative; max-inline-size: 20rem">
      <div ${ref(node => { search = node as HTMLElement | undefined; })} style="position: absolute; inset-block-start: 0.5rem;
        inset-inline: 4rem 1rem; z-index: 2; padding: 0.5rem; background: var(--lr-color-surface-raised)">
        <div>Search places</div>
        <ul style="margin: 0; padding-inline-start: 1rem">${Array.from({ length: 8 }, (_, i) => html`<li>Result ${i + 1}</li>`)}</ul>
      </div>
      <lr-map label="An anchor kept below an open search list" style="block-size: 28rem" anchor-avoid-gap="8" .mapStyle=${LYRA_MAP_EMPTY_STYLE}
        ${ref(node => {
          const map = node as LyraMap | undefined;
          if (!map) return;
          map.anchorAvoidSides = search ? [{ element: search, side: 'block-end' }] : [];
          map.anchorLngLat = [0, 0];
        })}><div slot="anchor">Kept below the search results, not beside them</div></lr-map>
    </div>`;
  },
};

export const ControlsAvoidAndCornerInset: Story = {
  render: () => {
    let card: HTMLElement | undefined;
    return html`<div style="position: relative">
      <div ${ref(node => { card = node as HTMLElement | undefined; })} style="position: absolute; inset-block-start: 0.5rem; inset-inline-start: 0.5rem;
        z-index: 2; inline-size: 12rem; block-size: calc(100% - 1rem); padding: 0.75rem; background: var(--lr-color-surface-raised)">Floating side card</div>
      <lr-map label="Controls clear a side card and the zoom corner moves down" style="block-size: 22rem;
          --lr-map-controls-inset-inline-start: var(--lr-space-xs); --lr-map-controls-top-right-inset-block: 2.5rem"
        anchor-avoid-gap="12" .mapStyle=${LYRA_MAP_EMPTY_STYLE} .controls=${{ navigation: { position: 'top-right' }, scale: { position: 'bottom-left' } }}
        ${ref(node => {
          const map = node as LyraMap | undefined;
          if (!map) return;
          map.controlsAvoid = card ? [card] : [];
          map.anchorAvoid = card ? [card] : [];
          map.anchorLngLat = [0, 0];
        })}><div slot="anchor">Kept 12px clear of the card</div></lr-map>
    </div>`;
  },
};

export const AttributionAndInitializationTokens: Story = {
  render: () => html`<lr-map label="Compact attribution and a plain deferred surface" style="block-size: 22rem;
      --lr-map-attribution-padding: var(--lr-space-2xs) var(--lr-space-s); --lr-map-attribution-font-size: var(--lr-font-size-2xs);
      --lr-map-attribution-max-inline-size: 16rem; --lr-map-attribution-toggle-size: 2rem; --lr-map-attribution-toggle-radius: var(--lr-radius-xs);
      --lr-map-initialization-placeholder-bg: var(--lr-color-surface-raised); --lr-map-initialization-skeleton-display: none"
    initialization="interaction" .mapStyle=${LYRA_MAP_EMPTY_STYLE} .controls=${{ navigation: true, attribution: { compact: true } }}></lr-map>`,
};

export const AnchorBoundaryAndFocus: Story = {
  render: () => {
    let map: LyraMap | undefined;
    return html`
      <lr-button @click=${() => { if (map) { map.anchorLngLat = [0, 0]; map.anchorBoundary = map; } }}>Open within map boundary</lr-button>
      <lr-button @click=${() => { if (map) map.anchorClosable = !map.anchorClosable; }}>Toggle close affordance</lr-button>
      <lr-button @click=${() => map?.focusAnchor()}>Focus anchor</lr-button>
      <lr-button @click=${() => map?.closeAnchor()}>Close anchor</lr-button>
      <label><input type="checkbox" class="keep-anchor">Keep anchor open</label>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        @lr-map-anchor-close-request=${(event: Event) => {
          if ((event.currentTarget as HTMLElement).parentElement?.querySelector<HTMLInputElement>('.keep-anchor')?.checked) event.preventDefault();
        }}
        label="Bounded anchor" style="block-size: 22rem" .mapStyle=${LYRA_MAP_EMPTY_STYLE}
        .anchorSafeArea=${{ inlineStart: 24, blockEnd: 24 }}>
        <div slot="anchor"><p>Anchored details</p><button type="button">Inspect location</button></div>
      </lr-map>
    `;
  },
};

export const InitializationAndImageExport: Story = {
  render: () => {
    let map: LyraMap | undefined;
    let status: HTMLElement | undefined;
    return html`
      <p>The first map constructs when visible; the others request idle and eager construction.</p>
      <lr-button @click=${async () => {
        if (!map) return;
        try {
          const blob = await map.exportImage({ type: 'image/png', attribution: true });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a'); link.href = url; link.download = 'map.png'; link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          if (status) status.textContent = 'PNG exported with attribution';
        } catch { if (status) status.textContent = 'Image export unavailable'; }
      }}>Download PNG with attribution</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Visible initialization and image export" initialization="visible"
        style="block-size: 18rem" .mapStyle=${OFFLINE_RASTER_STYLE}></lr-map>
      <lr-map label="Idle initialization" initialization="idle" style="block-size: 12rem" .mapStyle=${LYRA_MAP_EMPTY_STYLE}></lr-map>
      <lr-map label="Eager initialization" initialization="eager" style="block-size: 12rem" .mapStyle=${LYRA_MAP_EMPTY_STYLE}></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>The export includes the native frame; DOM overlays are excluded.</p>
    `;
  },
};

export const CanvasSourceZoomAndOpacity: Story = {
  render: () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d')!;
    context.fillStyle = storyColor('brand');
    context.fillRect(0, 0, 64, 64);
    const layer: LyraMapCanvasDataLayer = {
      kind: 'canvas', sourceId: 'local-canvas', canvas, animate: false,
      coordinates: [[-5, 5], [5, 5], [5, -5], [-5, -5]],
      minZoom: 0, maxZoom: 12, opacity: 0.5, category: 'canvas', interactive: true, priority: 1,
    };
    return html`
      <p>The local canvas source has explicit zoom limits, opacity and category identity.</p>
      <lr-map label="Local canvas source options" style="block-size: 22rem" zoom="3"
        .mapStyle=${LYRA_MAP_EMPTY_STYLE} .dataLayers=${[layer]}></lr-map>
    `;
  },
};

/** A local "basemap" whose layers the selectors below address by source and type. */
const selectorBasemap = () => ({
  version: 8,
  sources: { places: { type: 'geojson', data: { type: 'FeatureCollection', features: [
    { type: 'Feature', id: 1, properties: { name: 'North square' }, geometry: { type: 'Polygon', coordinates: [[[-8, 2], [-2, 2], [-2, 8], [-8, 8], [-8, 2]]] } },
    { type: 'Feature', id: 2, properties: { name: 'South square' }, geometry: { type: 'Polygon', coordinates: [[[2, -8], [8, -8], [8, -2], [2, -2], [2, -8]]] } },
  ] } } },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': storyColor('surface') } },
    { id: 'places-fill', type: 'fill', source: 'places', paint: { 'fill-color': storyColor('quiet') } },
    { id: 'places-outline', type: 'line', source: 'places', paint: { 'line-color': storyColor('text') } },
  ],
});

/** `keyboard-activation` lets Enter or Space on the focused map activate the feature at the view centre. */
export const KeyboardCenterActivation: Story = {
  parameters: { docs: { description: { story: 'Tab to the map, pan with the arrow keys so a square sits under the centre, then press Enter or Space. The feature at the view centre is activated through the same hit query as a click, and `lr-map-click` carries `trigger: \'keyboard\'`. `getVisibleBounds({ padded: false })` reads the viewport box synchronously.' } } },
  render: () => {
    let status: HTMLElement | undefined;
    return html`
      <lr-map label="Map with keyboard activation" keyboard-activation style="block-size: 18rem" .mapStyle=${selectorBasemap()}
        .interactiveBasemapLayers=${[{ layerId: 'places-fill' }]} center="[0, 0]" zoom="2"
        @lr-map-click=${(event: CustomEvent<{ readonly hit?: { readonly properties: Record<string, unknown> }; readonly trigger?: 'keyboard' }>) => {
          const map = event.currentTarget as LyraMap;
          const box = map.getVisibleBounds({ padded: false });
          const name = event.detail.hit?.properties['name'];
          if (status) status.textContent = `${typeof name === 'string' ? name : 'No feature'}${event.detail.trigger === 'keyboard' ? ' (keyboard)' : ''}` +
            (box ? `, viewport ${box[0][0].toFixed(1)} to ${box[1][0].toFixed(1)}` : '');
        }}></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Nothing activated yet.</p>
    `;
  },
};

export const InteractionInitialization: Story = {
  parameters: { docs: { description: { story: 'Requested control outlines stay in place, decorative and non-interactive, after the map starts until each control finishes loading, so the corners do not empty and refill.' } } },
  render: () => html`
    <p>Each map shows its placeholder until the first press, touch, wheel or key on it. The second also starts by itself after three seconds.</p>
    <lr-map label="Starts on first input" initialization="interaction" style="block-size: 16rem" .mapStyle=${OFFLINE_RASTER_STYLE}
      .controls=${{ navigation: true }}></lr-map>
    <lr-map label="Starts on input or after a delay" initialization="interaction" initialization-delay="3000"
      style="block-size: 16rem" .mapStyle=${OFFLINE_RASTER_STYLE}></lr-map>
  `,
};

export const ThemedOverlayPaint: Story = {
  render: () => {
    let wrapper: HTMLElement | undefined;
    return html`
      <lr-button @click=${() => { wrapper?.style.setProperty('--story-overlay', wrapper.style.getPropertyValue('--story-overlay') ? '' : 'oklch(0.6 0.2 30)'); }}>
        Toggle the overlay token</lr-button>
      <div ${ref(node => { wrapper = node as HTMLElement | undefined; })}>
        <lr-map label="Theme tokens in overlay paint" style="block-size: 20rem" zoom="3" .mapStyle=${selectorBasemap()}
          .overlays=${{ layers: [{ layer: { id: 'places-highlight', type: 'line', source: 'places',
            paint: { 'line-color': 'var(--story-overlay, var(--lr-color-brand))', 'line-width': 5 } } }] }}></lr-map>
      </div>
      <p>The highlight layer reads the basemap's own <code>places</code> source; its color is a token that follows the theme.</p>
    `;
  },
};

export const BasemapSelectorsAndPointer: Story = {
  render: () => {
    let map: LyraMap | undefined;
    let catalog: HTMLElement | undefined;
    let pointer: HTMLElement | undefined;
    let hover: HTMLElement | undefined;
    return html`
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })} label="Basemap selectors" style="block-size: 20rem" zoom="3"
        .mapStyle=${selectorBasemap()}
        .styleOverrides=${[{ source: 'places', layerType: 'fill', paint: { 'fill-color': 'var(--lr-color-brand)' } }]}
        .interactiveBasemapLayers=${[{ source: 'places', layerType: 'fill' }]}
        @lr-map-style-load=${() => { if (catalog && map) catalog.textContent = map.styleLayers.map(layer => `${layer.id} (${layer.type})`).join(', '); }}
        @lr-map-pointer-move=${(event: CustomEvent<import('../../lr-map.js').LyraMapPointerDetail>) => {
          if (pointer) pointer.textContent = event.detail.lngLat.map(value => value.toFixed(3)).join(', ');
        }}
        @lr-map-pointer-leave=${() => { if (pointer) pointer.textContent = 'Outside the map'; }}
        @lr-map-feature-enter=${(event: CustomEvent<import('../../lr-map.js').LyraMapInteractionDetail>) => {
          if (hover) hover.textContent = `${String(event.detail.feature?.properties?.['name'])}: ${event.detail.feature?.geometry?.type ?? 'no geometry'}`;
        }}
        @lr-map-feature-leave=${() => { if (hover) hover.textContent = 'No feature'; }}
      ></lr-map>
      <p>Style layers: <span ${ref(node => { catalog = node as HTMLElement | undefined; })}>loading</span></p>
      <p>Pointer: <span ${ref(node => { pointer = node as HTMLElement | undefined; })}>Outside the map</span></p>
      <p>Hovered feature: <span ${ref(node => { hover = node as HTMLElement | undefined; })}>No feature</span></p>
    `;
  },
};

export const DrawingMeasurementsAndShortcuts: Story = {
  render: () => {
    let map: LyraMap | undefined;
    let status: HTMLElement | undefined;
    let raster = true;
    return html`
      <lr-button @click=${() => { if (map) map.drawMode = 'polygon'; }}>Draw polygon</lr-button>
      <lr-button @click=${() => { if (map) map.drawMode = 'line'; }}>Draw line</lr-button>
      <lr-button @click=${() => { raster = !raster; if (map) map.mapStyle = raster ? OFFLINE_RASTER_STYLE : LYRA_MAP_EMPTY_STYLE; }}>
        Swap the style while drawing</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })} label="Measured drawing" style="block-size: 22rem; --lr-map-drawing-color: var(--lr-color-danger)"
        zoom="3" drawing-measurements .mapStyle=${OFFLINE_RASTER_STYLE}
        @lr-map-draw-vertex-end=${(event: CustomEvent<import('../../lr-map.js').LyraMapDrawingVertexEndDetail>) => {
          if (status) status.textContent = `Vertex ${event.detail.index + 1} moved`;
        }}
        @lr-map-draw-complete=${(event: CustomEvent<import('../../lr-map.js').LyraMapDrawingSnapshot>) => {
          if (status) status.textContent = `Completed: ${JSON.stringify(event.detail.metrics)}`;
        }}
      ></lr-map>
      <p>Click near the first vertex to close a polygon. With the map focused, Enter finishes and Backspace removes the last vertex.</p>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Start a drawing.</p>
    `;
  },
};

export const GeolocationSuccess: Story = {
  render: () => {
    let status: HTMLElement | undefined;
    return html`
      <lr-map label="Geolocation" style="block-size: 18rem" .mapStyle=${OFFLINE_RASTER_STYLE} .controls=${{ geolocate: true }}
        @lr-map-geolocate=${(event: CustomEvent<import('../../lr-map.js').LyraMapGeolocateDetail>) => {
          if (status) status.textContent = `Located ${event.detail.lngLat.map(value => value.toFixed(4)).join(', ')} within ${Math.round(event.detail.accuracy)} m`;
        }}
        @lr-map-geolocate-error=${(event: CustomEvent) => { if (status) status.textContent = `Location failed: ${String(event.detail.code)}`; }}
      ></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Use the location button on the map.</p>
    `;
  },
};


export const CanvasRedrawAndLocalImage: Story = {
  render: () => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d')!;
    let map: LyraMap | undefined, revision = 0;
    const draw = () => { context.fillStyle = storyColor(revision % 2 ? 'danger' : 'brand'); context.fillRect(0, 0, 64, 64); };
    draw();
    const rows = () => [{ kind: 'canvas' as const, sourceId: 'drawing', canvas, animate: false, redrawRevision: revision,
      coordinates: [[-12, 6], [-2, 6], [-2, -6], [-12, -6]] as const },
      { kind: 'image' as const, sourceId: 'snapshot', url: canvas.toDataURL('image/png'),
        coordinates: [[2, 6], [12, 6], [12, -6], [2, -6]] as const }];
    return html`
      <p>Redraw the canvas and update its image snapshot.</p>
      <button type="button" @click=${() => { revision++; draw(); if (map) map.dataLayers = rows(); }}>Change colors</button>
      <lr-map label="Canvas drawing and image snapshot" style="block-size:22rem" zoom="3"
        ${ref(node => { map = node as LyraMap | undefined; })}
        .mapStyle=${LYRA_MAP_EMPTY_STYLE} .dataLayers=${rows()}></lr-map>
    `;
  },
};


/** Eight independent controllers publish through one application-owned aggregator. */
export const IndependentModules: Story = {
  render: () => {
    let map: LyraMap | undefined, status: HTMLElement | undefined;
    let modules = createMapModuleDemo(storyColor('brand'));
    const publish = createMapModulePublisher(value => { if (map) map.overlays = value; });
    return html`
      <p>Eight city layers. Click an area to highlight it; change the roads or remove alerts independently.</p>
      <lr-button @click=${() => {
        modules = Object.freeze({ ...modules, roads: createMapModule('roads', modules.roads!.sources[0]!.source['data'] as object, storyColor('warning')) });
        publish(modules);
      }}>Change roads</lr-button>
      <lr-button @click=${() => {
        const { alerts: _removed, ...remaining } = modules; modules = Object.freeze(remaining); publish(modules);
      }}>Remove alerts</lr-button>
      <lr-button @click=${() => {
        if (map) map.mapStyle = { ...LYRA_MAP_EMPTY_STYLE };
      }}>Reload base style</lr-button>
      <lr-button @click=${() => {
        try { publish({ ...modules, selection: modules.districts }); }
        catch { if (status) status.textContent = 'Duplicate layer rejected. The city layers are unchanged.'; }
      }}>Try conflicting module</lr-button>
      <lr-map ${ref(node => {
        map = node as LyraMap | undefined;
        if (map) publish(modules);
      })} label="Independent city layers" center="[0, 0]" zoom="4" style="block-size: 24rem"
        .mapStyle=${LYRA_MAP_EMPTY_STYLE}
        @lr-map-click=${(event: CustomEvent<{ sourceId?: string; hit?: { origin: string; id?: string | number } }>) => {
          const { sourceId, hit } = event.detail;
          if (map && hit?.origin === 'overlay' && sourceId && hit.id !== undefined) {
            map.setFeatureState({ origin: 'overlay', source: sourceId, id: hit.id }, { color: storyColor('danger') });
            if (status) status.textContent = `Selected ${sourceId}`;
          }
        }}></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Click a city area.</p>
    `;
  },
};


/** All four controls share one corner, retaining keyboard focus when their corner changes. */
export const OrderedLinkedControls: Story = {
  parameters: { docs: { description: { story: 'Geolocation order −1 puts it first in both visual and keyboard order. Corner, native icon and credit-link parts customize the controls; the scale token hides only the ruler. Moving corners retains the controls. Expanded-attribution tokens also reach the row containers.' } } },
  render: () => {
    let map: LyraMap | undefined;
    let top = false;
    const controls = () => {
      const position = top ? 'top-right' as const : 'bottom-left' as const;
      return { navigation: { position }, scale: { position }, geolocate: { position, order: -1 },
        attribution: { position, compact: false, customAttribution: [
          'Local survey', { label: 'Data contributors', url: 'https://www.openstreetmap.org/copyright' },
        ] } };
    };
    return html`<div style="display: grid; gap: var(--lr-space-s)">
      <style>
        lr-map.ordered-control-parts { --lr-map-scale-bar-display: none; }
        lr-map.ordered-control-parts::part(controls-bottom-left),
        lr-map.ordered-control-parts::part(controls-top-right) { gap: var(--lr-space-s); padding: var(--lr-space-xs); }
        lr-map.ordered-control-parts::part(navigation),
        lr-map.ordered-control-parts::part(scale),
        lr-map.ordered-control-parts::part(geolocate-control),
        lr-map.ordered-control-parts::part(attribution) { margin: 0; }
        lr-map.ordered-control-parts::part(compass-icon) { color: var(--lr-color-brand); }
        lr-map.ordered-control-parts::part(attribution-link) { padding-inline: var(--lr-space-xs); }
        lr-map.ordered-control-parts::part(attribution-toggle) { background: transparent; }
        lr-map.ordered-control-parts::part(controls-bottom controls-attribution-expanded),
        lr-map.ordered-control-parts::part(controls-top controls-attribution-expanded) { padding-block: var(--lr-space-xs); }
      </style>
      <lr-button @click=${() => { top = !top; if (map) map.controls = controls(); }}>Move controls</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        class="ordered-control-parts" style="block-size: 24rem" label="Map credits and navigation" center="[2.3522, 48.8566]" zoom="9"
        .controls=${controls()} .mapStyle=${OFFLINE_RASTER_STYLE}></lr-map>
    </div>`;
  },
};


export const GeoJsonRowBoundsAndOrder: Story = {
  render: () => {
    let map: LyraMap | undefined;
    let visible = true;
    const geojson = { type: 'FeatureCollection' as const, features: [{ type: 'Feature' as const, properties: {},
      geometry: { type: 'Polygon' as const, coordinates: [[[-8, -6], [8, -6], [8, 6], [-8, 6], [-8, -6]]] } }] };
    const rows = (): readonly LyraMapGeoJsonDataLayer[] => [{ sourceId: 'area', geojson,
      minZoom: 2, maxZoom: visible ? 8 : 2, before: 'reference-line', color: storyColor('brand') }];
    return html`
      <p>The area is visible from zoom 2 to zoom 8, below the reference outline.</p>
      <button type="button" @click=${() => { visible = !visible; if (map) map.dataLayers = rows(); }}>Toggle area</button>
      <lr-map label="Area visibility and layer order" style="block-size:22rem" zoom="3"
        ${ref(node => { map = node as LyraMap | undefined; })}
        .mapStyle=${LYRA_MAP_EMPTY_STYLE} .dataLayers=${rows()}
        .overlays=${{ sources: [{ id: 'reference', source: { type: 'geojson', data: geojson } }],
          layers: [{ layer: { id: 'reference-line', type: 'line', source: 'reference',
            paint: { 'line-color': storyColor('danger'), 'line-width': 4 } } }] }}></lr-map>
    `;
  },
};

/** Finite primary vector styling with row-owned opacity and a property filter. */
export const TypedVectorStyle: Story = {
  render: () => html`
    <p>Vector country polygons use a typed fill style. This example loads public demonstration tiles.</p>
    <lr-map label="Typed vector polygons" center="[0, 20]" zoom="1" style="block-size: 24rem"
      .mapStyle=${LYRA_MAP_EMPTY_STYLE}
      .dataLayers=${[{
        kind: 'vector', sourceId: 'countries', source: { url: 'https://demotiles.maplibre.org/tiles/tiles.json' },
        sourceLayer: 'countries', render: 'fill', opacity: 0.7,
        paint: { 'fill-color': storyColor('brand'), 'fill-outline-color': storyColor('border') },
        filter: ['has', 'name'],
      }]}>
    </lr-map>
  `,
};

export const BasemapPlacement: Story = {
  render: () => {
    let map: LyraMap | undefined;
    let raised = false;
    const shape = { type: 'Feature', properties: {}, geometry: { type: 'Polygon',
      coordinates: [[[-5, -5], [5, -5], [5, 5], [-5, 5], [-5, -5]]] } };
    return html`
      <p>Raise the existing boundary above the fill, then restore its original placement.</p>
      <lr-button @click=${() => {
        raised = !raised;
        if (map) map.styleOverrides = raised ? [{ layerId: 'boundary', before: null }] : [];
      }}>Toggle boundary placement</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Basemap boundary placement" center="[0, 0]" zoom="3" style="block-size: 22rem"
        .mapStyle=${{ version: 8, sources: { shape: { type: 'geojson', data: shape } }, layers: [
          { id: 'background', type: 'background', paint: { 'background-color': storyColor('surface') } },
          { id: 'boundary', type: 'line', source: 'shape', paint: { 'line-color': storyColor('danger'), 'line-width': 8 } },
          { id: 'area', type: 'fill', source: 'shape', paint: { 'fill-color': storyColor('brand') } },
        ] }}
      ></lr-map>
    `;
  },
};

/** A caller-owned, synthetic elevation tile; no provider or external request is required. */
function sceneElevationTile(): string {
  const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) return OFFLINE_RASTER_TILE;
  const image = context.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const distance = ((x - 64) ** 2 + (y - 64) ** 2) / 700;
    const encoded = Math.round((10_000 + 1800 * Math.exp(-distance)) * 10);
    const offset = (y * 128 + x) * 4;
    image.data[offset] = encoded >> 16 & 255; image.data[offset + 1] = encoded >> 8 & 255;
    image.data[offset + 2] = encoded & 255; image.data[offset + 3] = 255;
  }
  context.putImageData(image, 0, 0); return canvas.toDataURL('image/png');
}

export const GlobeAndTerrain: Story = {
  args: { lang: 'en', allowControlChanges: true },
  argTypes: { allowControlChanges: { control: 'boolean' }, lang: { control: 'select', options: ['en', 'fr', 'ar'] } },
  parameters: { docs: { description: { story: 'Typed projection and terrain settings with caller-owned controls and synthetic offline elevation. The scale slider is an example choice, not a limit of the terrain API. Missing elevation demonstrates the localized fallback; Retry restores the valid style. Component-owned globe and terrain toggles share the same properties with the surrounding controls.' } } },
  render: args => {
    const language = args['lang'] === 'fr' ? 'fr' : args['lang'] === 'ar' ? 'ar' : 'en';
    const messages = {
      en: { title: 'Globe and terrain', flat: 'Flat map', globe: 'Globe', terrain: 'Terrain', scale: 'Terrain exaggeration', fit: 'Overview', move: 'Explore the hill', reset: 'Use style defaults', missing: 'Try missing elevation', retry: 'Retry', loading: 'Applying map settings…', ready: 'Map ready', failure: 'Map unavailable. Retry with the valid elevation source.', description: 'Synthetic elevation for demonstration. Exaggeration changes appearance, not physical measurements.' },
      fr: { title: 'Globe et relief', flat: 'Carte plane', globe: 'Globe', terrain: 'Relief', scale: 'Exagération du relief', fit: 'Vue générale', move: 'Explorer la colline', reset: 'Réglages du style', missing: 'Tester une source absente', retry: 'Réessayer', loading: 'Application des réglages…', ready: 'Carte prête', failure: 'Carte indisponible. Réessayez avec la source valide.', description: 'Relief synthétique de démonstration. L’exagération modifie l’apparence, pas les mesures physiques.' },
      ar: { title: 'الكرة الأرضية والتضاريس', flat: 'خريطة مسطحة', globe: 'الكرة الأرضية', terrain: 'التضاريس', scale: 'تضخيم التضاريس', fit: 'نظرة عامة', move: 'استكشاف التل', reset: 'إعدادات النمط', missing: 'تجربة مصدر مفقود', retry: 'إعادة المحاولة', loading: 'جارٍ تطبيق الإعدادات…', ready: 'الخريطة جاهزة', failure: 'الخريطة غير متاحة. أعد المحاولة بالمصدر الصحيح.', description: 'تضاريس اصطناعية للعرض. يغيّر التضخيم المظهر وليس القياسات الفيزيائية.' },
    }[language];
    let map: LyraMap | undefined, status: HTMLElement | undefined;
    let projection: 'mercator' | 'globe' | undefined = 'globe';
    let enabled = false, scale = 1, request = 0;
    const sourceStyle = { ...OFFLINE_RASTER_STYLE, version: 8 as const, sources: {
      ...OFFLINE_RASTER_STYLE.sources,
      elevation: { type: 'raster-dem', tiles: [sceneElevationTile()], tileSize: 128, maxzoom: 0, encoding: 'mapbox' },
    } };
    const report = async () => {
      const owner = map, revision = ++request;
      if (!owner) return;
      if (status) status.textContent = messages.loading;
      try { await owner.updateComplete; await owner.whenIdle(); if (status && map === owner && request === revision) status.textContent = messages.ready; }
      catch { if (status && map === owner && request === revision) status.textContent = messages.failure; }
    };
    const apply = () => { if (map) { map.controls = { navigation: true, scale: true, globe: true, terrain: { source: 'elevation', exaggeration: scale }, attribution: false }; map.projection = projection; map.terrain = enabled ? { source: 'elevation', exaggeration: scale } : null; } void report(); };
    const propose = (event: Event) => { if (!args['allowControlChanges']) event.preventDefault(); };
    const controlChanged = () => {
      if (!map) return;
      projection = map.projection; enabled = map.terrain != null;
      const section = map.closest('section');
      section?.querySelectorAll('.projection-choice').forEach(button => { Reflect.set(button, 'pressed', button.getAttribute('data-projection') === projection); });
      const control = section?.querySelector('.terrain-choice'); if (control) Reflect.set(control, 'checked', enabled);
      void report();
    };
    const toggleProjection = (value: 'mercator' | 'globe', event: Event) => {
      projection = value; apply();
      const row = (event.currentTarget as HTMLElement).parentElement;
      row?.querySelectorAll('.projection-choice').forEach(button => { Reflect.set(button, 'pressed', button.getAttribute('data-projection') === value); });
    };
    return html`
      <section lang=${language} dir=${language === 'ar' ? 'rtl' : 'ltr'} style="display:grid;gap:var(--lr-space-m);min-inline-size:0">
        <h3>${messages.title}</h3><p>${messages.description}</p>
        <div style="display:flex;flex-wrap:wrap;gap:var(--lr-space-s)">
          <lr-button class="projection-choice" data-projection="mercator" .pressed=${false} @click=${(event: Event) => toggleProjection('mercator', event)}>${messages.flat}</lr-button>
          <lr-button class="projection-choice" data-projection="globe" .pressed=${true} @click=${(event: Event) => toggleProjection('globe', event)}>${messages.globe}</lr-button>
        </div>
        <lr-switch class="terrain-choice" @lr-change=${(event: Event) => { enabled = Boolean(Reflect.get(event.currentTarget as object, 'checked')); apply(); }}>${messages.terrain}</lr-switch>
        <lr-slider label=${messages.scale} min="0" max="4" step="0.25" .value=${1}
          @lr-change=${(event: Event) => { scale = Number(Reflect.get(event.currentTarget as object, 'value')); apply(); }}></lr-slider>
        <div style="display:flex;flex-wrap:wrap;gap:var(--lr-space-s)">
          <lr-button @click=${() => { map?.jumpTo({ center: [0, 0], zoom: 1 }); }}>${messages.fit}</lr-button>
          <lr-button @click=${() => { map?.flyTo({ center: [0, 0], zoom: 5 }); }}>${messages.move}</lr-button>
          <lr-button @click=${(event: Event) => { projection = undefined; enabled = false; if (map) { map.projection = undefined; map.terrain = undefined; } const section = (event.currentTarget as HTMLElement).closest('section'); section?.querySelectorAll('.projection-choice').forEach(button => { Reflect.set(button, 'pressed', false); }); const control = section?.querySelector('.terrain-choice'); if (control) Reflect.set(control, 'checked', false); void report(); }}>${messages.reset}</lr-button>
          <lr-button @click=${() => { if (map) map.terrain = { source: 'missing-elevation' }; void report(); }}>${messages.missing}</lr-button>
          <lr-button @click=${() => { if (map) { map.projection = projection; map.terrain = enabled ? { source: 'elevation', exaggeration: scale } : null; map.mapStyle = { ...sourceStyle }; } void report(); }}>${messages.retry}</lr-button>
        </div>
        <lr-map label=${messages.title} ${ref(element => { map = element as LyraMap | undefined; queueMicrotask(() => { if (map?.isConnected) void report(); }); })}
          style="block-size:24rem;inline-size:100%;min-inline-size:0" .mapStyle=${sourceStyle}
          .projection=${'globe'} .terrain=${null} .center=${[0, 0]} .zoom=${1}
          .markers=${[{ id: 'hill', lngLat: [0, 0], label: messages.move }]}
          .controls=${{ navigation: true, scale: true, globe: true, terrain: { source: 'elevation', exaggeration: scale }, attribution: false }}
          .strings=${{ mapGlobe: messages.globe, mapTerrain: messages.terrain }}
          @lr-map-projection-change-request=${propose} @lr-map-terrain-change-request=${propose}
          @lr-map-projection-change=${controlChanged} @lr-map-terrain-change=${controlChanged}
          @lr-map-style-load=${() => { void report(); }}></lr-map>
        <output ${ref(element => { status = element as HTMLElement | undefined; })} aria-live="polite">${messages.loading}</output>
      </section>`;
  },
};

type NetworkShowcaseState = 'ready' | 'loading' | 'empty' | 'failure';
type NetworkShowcaseLanguage = 'en' | 'fr' | 'ar';
const NETWORK_SHOWCASE_COPY = {
  en: {
    title: 'Synthetic network monitoring', map: 'Synthetic stations, relays and links', language: 'Language',
    dataState: 'Data state', ready: 'Ready', loading: 'Loading', empty: 'Empty', failure: 'Failure',
    loadingMessage: 'Loading synthetic observations…', emptyMessage: 'No observations in the selected range.',
    failureMessage: 'Observations could not be loaded.', retry: 'Retry', camera: 'Camera', save: 'Save view',
    restore: 'Restore view', tour: 'Play camera tour', follow: 'Follow', stop: 'Release camera', node: 'Node',
    status: 'Status', position: 'Position', source: 'Position source', history: 'Availability history', time: 'Time',
    free: 'Camera is free.', touring: 'Camera tour follows the playback clock.', following: 'Following {id}.',
    restoring: 'Restoring the saved view.', interrupted: 'Camera action ended: {reason}.', unavailable: 'Camera control is unavailable.',
    statuses: { available: 'Available', degraded: 'Degraded', unavailable: 'Unavailable', missing: 'No position' },
  },
  fr: {
    title: 'Supervision de réseau synthétique', map: 'Stations, relais et liaisons synthétiques', language: 'Langue',
    dataState: 'État des données', ready: 'Prêt', loading: 'Chargement', empty: 'Vide', failure: 'Échec',
    loadingMessage: 'Chargement des observations synthétiques…', emptyMessage: 'Aucune observation dans la plage choisie.',
    failureMessage: 'Les observations n’ont pas pu être chargées.', retry: 'Réessayer', camera: 'Caméra', save: 'Enregistrer la vue',
    restore: 'Restaurer la vue', tour: 'Lancer la visite', follow: 'Suivre', stop: 'Libérer la caméra', node: 'Nœud',
    status: 'État', position: 'Position', source: 'Origine de la position', history: 'Historique de disponibilité', time: 'Heure',
    free: 'La caméra est libre.', touring: 'La visite suit l’horloge de lecture.', following: 'Suivi de {id}.',
    restoring: 'Rétablissement de la vue enregistrée.', interrupted: 'Action de caméra terminée : {reason}.', unavailable: 'Le contrôle de la caméra est indisponible.',
    statuses: { available: 'Disponible', degraded: 'Dégradé', unavailable: 'Indisponible', missing: 'Sans position' },
  },
  ar: {
    title: 'مراقبة شبكة تجريبية', map: 'محطات ومرحلات وروابط تجريبية', language: 'اللغة',
    dataState: 'حالة البيانات', ready: 'جاهز', loading: 'جارٍ التحميل', empty: 'فارغ', failure: 'فشل',
    loadingMessage: 'جارٍ تحميل الملاحظات التجريبية…', emptyMessage: 'لا توجد ملاحظات في النطاق المحدد.',
    failureMessage: 'تعذر تحميل الملاحظات.', retry: 'إعادة المحاولة', camera: 'الكاميرا', save: 'حفظ العرض',
    restore: 'استعادة العرض', tour: 'تشغيل جولة الكاميرا', follow: 'تتبع', stop: 'تحرير الكاميرا', node: 'العقدة',
    status: 'الحالة', position: 'الموقع', source: 'مصدر الموقع', history: 'سجل التوفر', time: 'الوقت',
    free: 'الكاميرا حرة.', touring: 'جولة الكاميرا تتبع ساعة التشغيل.', following: 'تتبع {id}.',
    restoring: 'استعادة العرض المحفوظ.', interrupted: 'انتهى إجراء الكاميرا: {reason}.', unavailable: 'التحكم في الكاميرا غير متاح.',
    statuses: { available: 'متاح', degraded: 'متدهور', unavailable: 'غير متاح', missing: 'بلا موقع' },
  },
} as const;

/**
 * A reusable monitoring layout over synthetic data: one shared simulation clock drives sequence
 * playback, the map, a camera tour and the detail panel. Frame derivation lives with the example
 * data, outside the component library; the map only receives presentation inputs.
 */
export const NetworkMonitoringShowcase: Story = {
  name: 'Network monitoring showcase',
  parameters: { docs: { description: { story: 'Synthetic stations, two moving relays, scheduled links, advisory regions and availability history share one playback clock. Save and restore a viewpoint, play a camera tour bound to the same clock, or follow a relay; a drag, wheel or keyboard gesture ends the camera action and reports `lr-map-camera-interrupt`. Every control is a native button or select. Switch the data state to preview loading, empty and failure handling. Reduced motion holds relays at observed samples and turns camera transitions into jumps. No physical reachability or orbital calculation is implied.' } } },
  render: () => {
    let cleanup: (() => void) | undefined;
    let generation = 0;
    const attach = (element?: Element): void => {
      cleanup?.(); cleanup = undefined;
      const current = ++generation;
      if (!element) return;
      queueMicrotask(() => {
        if (current !== generation || !element.isConnected) return;
        const root = element as HTMLElement;
        const select = <T extends Element>(selector: string): T => root.querySelector<T>(selector)!;
        const map = select<LyraMap>('lr-map');
        const playback = select<LyraSequencePlayback>('lr-sequence-playback');
        const nodeSelect = select<HTMLSelectElement>('[data-node]');
        const languageSelect = select<HTMLSelectElement>('[data-language]');
        const abort = new AbortController();
        const fixture = createNetworkMonitoringFixture();
        const index = createTimeIndex(fixture.observations.map(observation => observation.instant));
        const first = index.instantAt(0), last = index.instantAt(index.length - 1);
        const reducedMotion = root.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)');
        let state: NetworkShowcaseState = 'ready';
        let language: NetworkShowcaseLanguage = 'en';
        let selected = 'relay-1';
        let frame: SyntheticNetworkFrame | undefined;
        let camera: MapCameraSession | undefined;
        let saved: MapViewpoint | undefined;
        let cameraMessage = '';
        let data: { release(): void } | undefined;
        let pendingLoad: ReturnType<typeof setTimeout> | undefined;
        const copy = () => NETWORK_SHOWCASE_COPY[language];
        const format = (instant: number): string => new Intl.DateTimeFormat(language, { timeZone: 'UTC', timeStyle: 'medium' }).format(instant);
        const statusColor = (status: SyntheticNodeStatus): string => status === 'available' ? storyColor('success')
          : status === 'degraded' ? storyColor('warning') : status === 'unavailable' ? storyColor('danger') : storyColor('noData');
        const setText = (selector: string, text: string): void => { select<HTMLElement>(selector).textContent = text; };
        const describeCamera = (): void => {
          const text = copy(), snapshot = camera?.snapshot;
          const summary = !camera ? text.unavailable : snapshot?.mode === 'tour' && snapshot.active ? text.touring
            : snapshot?.mode === 'follow' ? text.following.replace('{id}', snapshot.objectId)
              : snapshot?.mode === 'viewpoint' && snapshot.active ? text.restoring : text.free;
          setText('[data-camera-status]', cameraMessage ? `${summary} ${cameraMessage}` : summary);
          for (const button of root.querySelectorAll<HTMLButtonElement>('[data-camera]')) {
            button.disabled = !camera || state !== 'ready' || (button.dataset['camera'] === 'restore' && !saved);
          }
        };
        const present = (): void => {
          const text = copy();
          root.lang = language; root.dir = language === 'ar' ? 'rtl' : 'ltr';
          for (const node of root.querySelectorAll<HTMLElement>('[data-copy]')) {
            node.textContent = text[node.dataset['copy'] as Exclude<keyof typeof text, 'statuses'>];
          }
          for (const button of root.querySelectorAll<HTMLButtonElement>('[data-state]')) {
            button.setAttribute('aria-pressed', String(button.dataset['state'] === state));
          }
          map.label = text.map;
          const layout = select<HTMLElement>('[data-layout]');
          layout.hidden = state !== 'ready';
          layout.setAttribute('aria-busy', String(state === 'loading'));
          const message = select<HTMLElement>('[data-state-message]');
          message.hidden = state === 'ready';
          setText('[data-state-text]', state === 'loading' ? text.loadingMessage : state === 'empty' ? text.emptyMessage : state === 'failure' ? text.failureMessage : '');
          select<HTMLButtonElement>('[data-retry]').hidden = state !== 'failure';
          describeCamera();
          if (!frame || state !== 'ready') return;
          setText('[data-time]', `${text.time}: ${format(frame.instant)} · ${frame.location.lowerIndex + 1}/${index.length}`);
          const node = frame.nodes.find(candidate => candidate.id === selected) ?? frame.nodes[0]!;
          setText('[data-detail-status]', text.statuses[node.status]);
          setText('[data-detail-position]', node.position
            ? `${node.position.lngLat[1].toFixed(2)}°, ${node.position.lngLat[0].toFixed(2)}° · ${Math.round(node.position.altitude)} m` : text.statuses.missing);
          setText('[data-detail-source]', node.positionSource.kind);
          const history = frame.history.find(row => row.id === node.id)!;
          select<HTMLElement>('[data-history]').replaceChildren(...history.instants.map((instant, position) => {
            const row = root.ownerDocument.createElement('li');
            row.textContent = `${format(instant)} · ${text.statuses[history.statuses[position]!]}`;
            if (position === frame!.location.lowerIndex) row.setAttribute('aria-current', 'time');
            return row;
          }));
        };
        const render = (snapshot: ClockSnapshot): void => {
          frame = deriveNetworkFrame(fixture, snapshot.instant, { reducedMotion: reducedMotion?.matches === true });
          const text = copy();
          map.markers = frame.nodes.flatMap(node => node.position ? [{ id: node.id, lngLat: node.position.lngLat,
            color: statusColor(node.status), label: `${node.label} · ${text.statuses[node.status]}` }] : []);
          // Links are scene paths between the endpoints' 3D positions, drawn at their altitude through
          // the optional custom 3D layer bridge (ground tracks with `partial`/`altitude` without it).
          map.scene = { objects: [
            ...frame.nodes.flatMap(node => node.position ? [{ kind: 'marker' as const, id: node.id,
              label: `${node.label} · ${text.statuses[node.status]}`, position: { lngLat: node.position.lngLat } }] : []),
            ...frame.links.flatMap(link => link.visible && link.positions ? [{ kind: 'path' as const, id: link.id,
              label: `${link.label} · ${text.statuses[link.status]}`, interactive: false, width: 3,
              color: link.status === 'available' ? storyColor('success') : storyColor('danger'),
              positions: link.positions.map(position => ({ lngLat: position.lngLat, altitude: position.altitude,
                altitudeReference: position.altitudeReference })) }] : []),
          ] };
          const area = (region: SyntheticNetworkFrame['environment'][number]) => ({ type: 'Feature' as const, properties: { id: region.id },
            geometry: { type: 'Polygon' as const, coordinates: [region.ring.map(point => [...point])] } });
          map.dataLayers = [
            { sourceId: 'regions-clear', tone: 'neutral', geojson: { type: 'FeatureCollection', features: frame.environment.filter(region => region.category === 'clear').map(area) } },
            { sourceId: 'regions-advisory', tone: 'warning', geojson: { type: 'FeatureCollection', features: frame.environment.filter(region => region.category === 'advisory').map(area) } },
          ];
          present();
        };
        const tour: MapCameraTour = { keyframes: [
          { instant: first, view: { center: [-0.5, 49.2], zoom: 5.5, bearing: 0, pitch: 0 } },
          { instant: index.instantAt(2), view: { center: [-3.5, 48.4], zoom: 7, bearing: -20, pitch: 30 } },
          { instant: index.instantAt(5), view: { center: [-0.8, 49.3], zoom: 6.5, bearing: 0, pitch: 20 }, interpolation: 'hold' },
          { instant: index.instantAt(6), view: { center: [2.6, 48.6], zoom: 7, bearing: 25, pitch: 30 } },
          { instant: last, view: { center: [-0.5, 49.2], zoom: 5.5, bearing: 0, pitch: 0 } },
        ] };
        let clock: SimulationClock | undefined;
        const unload = (): void => {
          if (pendingLoad !== undefined) clearTimeout(pendingLoad);
          pendingLoad = undefined; camera?.stop(); data?.release(); data = undefined; clock = undefined; frame = undefined;
          map.markers = []; map.scene = undefined; map.dataLayers = [];
        };
        const load = (next: NetworkShowcaseState): void => {
          unload(); state = next; cameraMessage = '';
          if (next !== 'ready') { present(); return; }
          state = 'loading'; present();
          // Stands in for an application fetch; the library never loads monitoring data itself.
          pendingLoad = setTimeout(() => {
            pendingLoad = undefined;
            if (abort.signal.aborted) return;
            state = 'ready';
            const shared = createSimulationClock({ range: [first, last], instant: first, rate: 30 });
            const unbind = bindSequencePlayback(playback, shared, index, { signal: abort.signal });
            const unsubscribe = shared.subscribe(render, { signal: abort.signal });
            clock = shared;
            data = { release() { unsubscribe(); unbind(); shared.dispose(); } };
          }, 400);
        };
        const acquireCamera = async (): Promise<void> => {
          try { await map.whenStyleReady(); } catch { describeCamera(); return; }
          if (abort.signal.aborted || camera) return;
          try {
            camera = createMapCameraSession(map, { signal: abort.signal });
            camera.subscribe(() => describeCamera(), { signal: abort.signal });
          } catch { camera = undefined; }
          describeCamera();
        };
        const run = (operation: (session: MapCameraSession) => void): void => {
          if (!camera) return;
          cameraMessage = '';
          try { operation(camera); } catch { cameraMessage = copy().unavailable; }
          describeCamera();
        };
        root.addEventListener('click', event => {
          const button = (event.target as Element).closest<HTMLButtonElement>('button');
          if (!button || !root.contains(button)) return;
          const stateChoice = button.dataset['state'] as NetworkShowcaseState | undefined;
          if (stateChoice) { load(stateChoice); return; }
          if (button.hasAttribute('data-retry')) { load('ready'); return; }
          switch (button.dataset['camera']) {
            case 'save': run(session => { saved = session.capture(); }); break;
            case 'restore': run(session => { if (saved) session.restore(saved, { kind: 'fly', duration: 1200 }); }); break;
            case 'tour': run(session => { if (clock) { session.tour(clock, tour); clock.play(); } }); break;
            case 'follow': run(session => { session.follow({ objectId: selected, mode: 'ground', zoom: 7 }); }); break;
            case 'stop': run(session => { session.stop(); }); break;
            default: break;
          }
        }, { signal: abort.signal });
        map.addEventListener('lr-map-camera-interrupt', event => {
          cameraMessage = copy().interrupted.replace('{reason}', event.detail.reason); describeCamera();
        }, { signal: abort.signal });
        map.addEventListener('lr-map-marker-activate', event => {
          if (event.detail.id) { selected = event.detail.id; nodeSelect.value = selected; present(); }
        }, { signal: abort.signal });
        nodeSelect.addEventListener('change', () => { selected = nodeSelect.value; present(); }, { signal: abort.signal });
        languageSelect.addEventListener('change', () => {
          language = languageSelect.value as NetworkShowcaseLanguage;
          if (clock) render(clock.snapshot); else present();
        }, { signal: abort.signal });
        reducedMotion?.addEventListener('change', () => { if (clock) render(clock.snapshot); }, { signal: abort.signal });
        nodeSelect.replaceChildren(...fixture.nodes.map(node => new Option(node.label, node.id, false, node.id === selected)));
        load('ready');
        void acquireCamera();
        cleanup = () => { abort.abort(); unload(); camera?.dispose(); camera = undefined; };
      });
    };
    return html`
      <style>
        .lr-story-network { container-type: inline-size; display: grid; gap: var(--lr-space-m); min-inline-size: 0; }
        .lr-story-network [data-layout] { display: grid; gap: var(--lr-space-m); grid-template-columns: minmax(0, 1fr); }
        .lr-story-network [data-layout][hidden] { display: none; }
        .lr-story-network .toolbar { display: flex; flex-wrap: wrap; gap: var(--lr-space-s); align-items: center; }
        .lr-story-network aside { display: grid; gap: var(--lr-space-s); align-content: start; padding: var(--lr-space-m);
          border: 1px solid var(--lr-color-border); border-radius: var(--lr-radius); background: var(--lr-color-surface-raised); }
        .lr-story-network dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: var(--lr-space-2xs) var(--lr-space-s); margin: 0; }
        .lr-story-network dd { margin: 0; overflow-wrap: anywhere; }
        .lr-story-network ol { margin: 0; padding-inline-start: var(--lr-space-l); max-block-size: var(--lr-size-12rem); overflow: auto; }
        .lr-story-network ol:focus-visible { outline: var(--lr-focus-ring); outline-offset: var(--lr-focus-ring-offset); }
        .lr-story-network li[aria-current] { font-weight: var(--lr-font-weight-semibold); }
        @container (min-width: 48rem) {
          .lr-story-network [data-layout] { grid-template-columns: minmax(0, 2fr) minmax(16rem, 1fr); }
        }
      </style>
      <section class="lr-story-network" aria-labelledby="network-showcase-title" ${ref(attach)}>
        <h3 id="network-showcase-title" data-copy="title">Synthetic network monitoring</h3>
        <div class="toolbar">
          <label><span data-copy="language">Language</span> <select data-language>
            <option value="en">English</option><option value="fr">Français</option><option value="ar">العربية</option>
          </select></label>
          <div class="toolbar" role="group" aria-labelledby="network-showcase-state">
            <span id="network-showcase-state" data-copy="dataState">Data state</span>
            <button type="button" data-state="ready" data-copy="ready" aria-pressed="true">Ready</button>
            <button type="button" data-state="loading" data-copy="loading" aria-pressed="false">Loading</button>
            <button type="button" data-state="empty" data-copy="empty" aria-pressed="false">Empty</button>
            <button type="button" data-state="failure" data-copy="failure" aria-pressed="false">Failure</button>
          </div>
        </div>
        <div data-state-message role="status" hidden>
          <span data-state-text></span>
          <button type="button" data-retry data-copy="retry" hidden>Retry</button>
        </div>
        <div data-layout hidden>
          <div style="display: grid; gap: var(--lr-space-s); min-inline-size: 0">
            <lr-sequence-playback></lr-sequence-playback>
            <p data-time style="margin: 0"></p>
            <div class="toolbar" role="toolbar" aria-labelledby="network-showcase-camera">
              <span id="network-showcase-camera" data-copy="camera">Camera</span>
              <button type="button" data-camera="save" data-copy="save" disabled>Save view</button>
              <button type="button" data-camera="restore" data-copy="restore" disabled>Restore view</button>
              <button type="button" data-camera="tour" data-copy="tour" disabled>Play camera tour</button>
              <button type="button" data-camera="follow" data-copy="follow" disabled>Follow</button>
              <button type="button" data-camera="stop" data-copy="stop" disabled>Release camera</button>
            </div>
            <lr-map label="Synthetic stations, relays and links" style="block-size: var(--lr-size-24rem); min-inline-size: 0"
              .mapStyle=${LYRA_MAP_EMPTY_STYLE} .center=${[-0.5, 49.2]} .zoom=${5.5}
              .controls=${{ navigation: true, attribution: false }}></lr-map>
            <p data-camera-status role="status" style="margin: 0"></p>
          </div>
          <aside aria-labelledby="network-showcase-node-label">
            <label id="network-showcase-node-label"><span data-copy="node">Node</span> <select data-node></select></label>
            <dl>
              <dt data-copy="status">Status</dt><dd data-detail-status></dd>
              <dt data-copy="position">Position</dt><dd data-detail-position></dd>
              <dt data-copy="source">Position source</dt><dd data-detail-source></dd>
            </dl>
            <h4 id="network-showcase-history" data-copy="history" style="margin: 0">Availability history</h4>
            <ol data-history tabindex="0" aria-labelledby="network-showcase-history"></ol>
          </aside>
        </div>
      </section>
    `;
  },
};

/** The canvas paints the full panel; the smaller host is the camera's usable allocation. */
export const FullBleedCanvas: StoryObj = {
  parameters: { docs: { description: { story: 'Assign a containing ancestor to canvasTarget. The map paints behind translucent chrome while its host keeps controls, legend and camera framing in the uncovered region. No native engine measurements or container-part positioning are needed.' } } },
  render: () => html`
    <style>
      .canvas-extent-demo { position: relative; isolation: isolate; inline-size: 100%; block-size: 26rem; overflow: hidden; }
      .canvas-extent-demo > lr-map { position: absolute; inset: 4rem 1rem 1rem 6rem; width: auto; height: auto; }
      .canvas-extent-header, .canvas-extent-rail {
        position: absolute; z-index: 2; display: grid; place-items: center;
        color: var(--lr-color-text); background: color-mix(in srgb, var(--lr-color-surface) 75%, transparent);
        backdrop-filter: blur(var(--lr-space-s)); border: var(--lr-border-width-thin) solid var(--lr-color-border);
      }
      .canvas-extent-header { inset: 0 0 auto; block-size: 3rem; }
      .canvas-extent-rail { inset: 3rem auto 0 0; inline-size: 5rem; }
    </style>
    <section class="canvas-extent-demo" aria-label="Map behind application chrome">
      <lr-map label="Full bleed map" .mapStyle=${OFFLINE_RASTER_STYLE} .center=${[6.13, 49.61]} .zoom=${5}
        ${ref(node => { if (node instanceof HTMLElement) (node as LyraMap).canvasTarget = node.parentElement ?? undefined; })}>
        <span slot="legend">The legend and controls stay inside the usable map region.</span>
      </lr-map>
      <header class="canvas-extent-header">Area overview</header>
      <aside class="canvas-extent-rail" aria-label="Map context">Places</aside>
    </section>
  `,
};

/** Play time-stamped GPS observations and use the original sample index to show a field note. */
export const RoutePlayback: Story = {
  render: () => {
    const notes = ['Departed', 'Crossed the river', 'Arrived'];
    const track = [
      { time: 0, longitude: 2.32, latitude: 48.85 },
      { time: 3000, longitude: 2.34, latitude: 48.86 },
      { time: 8000, longitude: 2.37, latitude: 48.87 },
    ];
    let note: HTMLElement | undefined;
    return html`<div>
      <lr-map playback-controls .mapStyle=${LYRA_MAP_EMPTY_STYLE}
        .center=${[2.345, 48.86]} .zoom=${12} .playbackTrack=${track}
        .playbackFollowDuration=${80} .playbackFollowMinZoom=${13}
        .playbackPaint=${{ trailWidth: 5, trailOpacity: 0.8, headRadius: 8, headStrokeWidth: 3 }}
        @lr-map-playback-progress=${(event: LyraMapEventMap['lr-map-playback-progress']) => {
          if (note) note.textContent = notes[event.detail.index] ?? '';
        }}
        @lr-map-playback-ended=${() => { if (note) note.textContent = 'Playback complete'; }}></lr-map>
      <p ${ref(node => { note = node as HTMLElement | undefined; })}>${notes[0]}</p>
    </div>`;
  },
};

export const HoverReadout: Story = {
  render: () => {
    const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
    const sample: LyraMapHoverReadoutFormatter = ({ lngLat: [longitude, latitude] }) => {
      if (Math.abs(longitude) > 30 || Math.abs(latitude - 45) > 20) return null;
      const temperature = 18 - (latitude - 45) / 2 + longitude / 6;
      return `Sample temperature: ${number.format(temperature)} °C`;
    };
    return html`<lr-map .mapStyle=${LYRA_MAP_EMPTY_STYLE} .center=${[0, 45]} .zoom=${4}
      .hoverReadoutFormatter=${sample}></lr-map>`;
  },
};

export const CoordinateMenu: Story = {
  render: () => html`<lr-map coordinate-menu maps-url-template="https://www.openstreetmap.org/?mlat={lat}&mlon={lng}"
    .mapStyle=${LYRA_MAP_EMPTY_STYLE} .center=${[2.35, 48.86]} .zoom=${12}></lr-map>`,
};
