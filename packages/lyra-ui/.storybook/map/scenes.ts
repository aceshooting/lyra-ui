import type { StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import type {
  LyraMap,
  LyraMapScene,
  LyraMapSceneActivateDetail,
  LyraMapSceneStateDetail,
} from '../../src/components/lr-map.js';
import { LYRA_MAP_EMPTY_STYLE as emptyStyle } from '../../src/components/lr-map.js';
import { storyColor } from '../../../../.storybook/theme-contract.js';
import {
  addMapCustomLayer,
  type LyraMapCustomLayer,
  type LyraMapCustomLayerHandle,
  type LyraMapGeographicShader,
} from '../../src/map-custom-layers.js';
import { offlineStyle, offlineTile } from './basemaps.js';

export const textFallback = () => {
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
      <lr-map label="Station and park scene" .mapStyle=${emptyStyle}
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

export const coverage = () => {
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
      <lr-map label="Station coverage" .mapStyle=${emptyStyle} .center=${[6.13, 49.61]} .zoom=${10.5}
        @lr-map-scene-activate=${(event: CustomEvent<LyraMapSceneActivateDetail>) => {
          if (activation && event.detail.kind === 'custom') activation.textContent = `Activated ${event.detail.id} on ${event.detail.layerId}.`;
        }}
        style="block-size: var(--lr-size-24rem)" ${ref(node => { void attach(node); })}></lr-map>
      <p ${ref(node => { status = node as HTMLElement | undefined; })}>Coverage layer loading.</p>
      <p role="status" ${ref(node => { activation = node as HTMLElement | undefined; })}>Nothing activated.</p>
    `;
};

/** A caller-owned, synthetic elevation tile; no provider or external request is required. */
function sceneElevationTile(): string {
  const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) return offlineTile;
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

export const globeAndTerrain: NonNullable<StoryObj['render']> = args => {
  const language = args['lang'] === 'fr' ? 'fr' : args['lang'] === 'ar' ? 'ar' : 'en';
  const messages = {
    en: { title: 'Globe and terrain', flat: 'Flat map', globe: 'Globe', terrain: 'Terrain', scale: 'Terrain exaggeration', fit: 'Overview', move: 'Explore the hill', reset: 'Use style defaults', missing: 'Try missing elevation', retry: 'Retry', loading: 'Applying map settings…', ready: 'Map ready', failure: 'Map unavailable. Retry with the valid elevation source.', description: 'Synthetic elevation for demonstration. Exaggeration changes appearance, not physical measurements.' },
    fr: { title: 'Globe et relief', flat: 'Carte plane', globe: 'Globe', terrain: 'Relief', scale: 'Exagération du relief', fit: 'Vue générale', move: 'Explorer la colline', reset: 'Réglages du style', missing: 'Tester une source absente', retry: 'Réessayer', loading: 'Application des réglages…', ready: 'Carte prête', failure: 'Carte indisponible. Réessayez avec la source de relief de démonstration.', description: 'Le relief est simulé. L’exagération accentue les pentes à l’écran sans modifier les altitudes.' },
    ar: { title: 'الكرة الأرضية والتضاريس', flat: 'خريطة مسطحة', globe: 'الكرة الأرضية', terrain: 'التضاريس', scale: 'تضخيم التضاريس', fit: 'نظرة عامة', move: 'استكشاف التل', reset: 'إعدادات النمط', missing: 'تجربة مصدر مفقود', retry: 'إعادة المحاولة', loading: 'جارٍ تطبيق الإعدادات…', ready: 'الخريطة جاهزة', failure: 'الخريطة غير متاحة. أعد المحاولة بالمصدر الصحيح.', description: 'تضاريس اصطناعية للعرض. يغيّر التضخيم المظهر وليس القياسات الفيزيائية.' },
  }[language];
  let map: LyraMap | undefined, status: HTMLElement | undefined;
  let projection: 'mercator' | 'globe' | undefined = 'globe';
  let enabled = false, scale = 1, request = 0;
  const sourceStyle = { ...offlineStyle, version: 8 as const, sources: {
    ...offlineStyle.sources,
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
};
