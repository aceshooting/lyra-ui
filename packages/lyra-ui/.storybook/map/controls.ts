import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import type {
  LyraMap,
  LyraMapDrawingSnapshot,
  LyraMapDrawingVertexEndDetail,
  LyraMapGeolocateDetail,
} from '../../src/components/lr-map.js';
import { LYRA_MAP_EMPTY_STYLE as emptyStyle } from '../../src/components/lr-map.js';
import { storyColor } from '../../../../.storybook/theme-contract.js';
import { offlineStyle, legend } from './basemaps.js';

export const compactCredits = () => html`
    <style>
      lr-map.compact-attribution::part(attribution) { --lr-icon-button-size: var(--lr-size-24px); }
    </style>
    <lr-map class="compact-attribution" label="Map attribution" .mapStyle=${offlineStyle}
      style="inline-size: min(100%, 24rem); block-size: 18rem"></lr-map>
  `;

export const roundCredits = () => html`
    <lr-map label="Map with a round credits button" .mapStyle=${offlineStyle}
      .controls=${{ scale: true, attribution: { compact: true, initialExpanded: false, customAttribution: ['Local survey contributors', 'Regional elevation data'] } }}
      style="inline-size: min(100%, 32rem); block-size: 18rem; --lr-map-attribution-toggle-size: 2.25rem; --lr-map-attribution-radius: 1.125rem; --lr-map-attribution-compact-padding: 0; --lr-map-attribution-expanded-padding: var(--lr-space-xs) var(--lr-space-s); --lr-map-attribution-max-inline-size: 20rem; --lr-map-scale-bar-display: none; --lr-map-scale-radius: var(--lr-radius-pill)"></lr-map>
  `;

export const creditOrder = () => html`
    <lr-map label="Map with ordered credits" .mapStyle=${offlineStyle}
      .controls=${{ attribution: { compact: false, attributionOrder: 'declared', customAttribution: [
        { label: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' }, 'Survey team',
      ] } }}
      style="inline-size: min(100%, 32rem); block-size: 18rem"></lr-map>
  `;

export const collapsedCredits = () => {
  let status: HTMLElement | undefined;
  return html`
      <lr-map label="Map with collapsed credits" .mapStyle=${offlineStyle}
        .controls=${{ attribution: { compact: true, initialExpanded: false, customAttribution: 'Local survey contributors' } }}
        @lr-map-attribution-toggle=${(event: CustomEvent<{ expanded: boolean }>) => {
          if (status) status.textContent = event.detail.expanded ? 'Credits shown.' : 'Credits hidden.';
        }}
        style="inline-size: min(100%, 24rem); block-size: 18rem"></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Credits start hidden.</p>
    `;
};

export const parts = () => html`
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
    <lr-map class="independent-control-parts" label="Independent map control layout" .mapStyle=${offlineStyle}
      .controls=${{ geolocate: true, attribution: { compact: true, customAttribution: [
        'Local survey contributors. Detailed licensing information is retained with these credits. '.repeat(6),
      ] } }} style="inline-size: min(100%, 20rem); block-size: 18rem"></lr-map>
  `;

export const navigationAndScale = () => html`<lr-map label="Map with navigation controls"
    style="--lr-map-scale-shadow: var(--lr-shadow-s); --lr-map-scale-block-size: 2rem; --lr-map-scale-font-family: var(--lr-font-mono)"
    .mapStyle=${offlineStyle}
    .legendGradient=${[[0, storyColor('brand')], [100, storyColor('danger')]]}
    @lr-map-load=${async (event: Event) => {
      const el = event.currentTarget as LyraMap;
      const map = el.map as import('@aceshooting/lyra-map').Map | undefined;
      if (!map) return;
      const [{ NavigationControl }, { ScaleControl }] = await Promise.all([
        import('@aceshooting/lyra-map/controls/navigation'),
        import('@aceshooting/lyra-map/controls/scale'),
      ]);
      if (!el.isConnected || el.map !== map) return;
      map.addControl(new NavigationControl(), 'bottom-right');
      map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left');
    }}></lr-map>`;

export const declarative = () => {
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
          .mapStyle=${offlineStyle}
        ></lr-map>
      </div>
    `;
};

export const editing = () => {
  let map: LyraMap | undefined;
  let completed: LyraMapDrawingSnapshot | undefined;
  let status: HTMLElement | undefined;
  return html`
      <lr-button @click=${() => { if (map) map.drawMode = 'line'; }}>Draw line</lr-button>
      <lr-button @click=${() => { if (map) map.drawMode = 'polygon'; }}>Draw polygon</lr-button>
      <lr-button @click=${() => map?.undoDrawing()}>Undo</lr-button>
      <lr-button @click=${() => map?.completeDrawing()}>Finish</lr-button>
      <lr-button @click=${() => map?.cancelDrawing()}>Cancel</lr-button>
      <lr-button @click=${() => { if (completed) map?.editDrawing(completed); }}>Edit completed shape</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Line and polygon drawing" style="block-size: 22rem" .mapStyle=${emptyStyle}
        @lr-map-draw-complete=${(event: CustomEvent<LyraMapDrawingSnapshot>) => {
          completed = event.detail; if (status) status.textContent = JSON.stringify(event.detail);
        }}
        @lr-map-draw-cancel=${(event: CustomEvent) => { if (status) status.textContent = JSON.stringify(event.detail); }}
      ></lr-map>
      <p>Use pointer vertices or the map's keyboard center controls. Editing begins only with the explicit edit action.</p>
      <pre role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Complete a shape to inspect geometry and metrics.</pre>
    `;
};

export const tokens = () => html`
    <lr-map label="Branded controls and a top-end legend" legend-placement="top-end" style="block-size: 22rem;
      --lr-map-control-size: 2.75rem; --lr-map-control-radius: var(--lr-radius-pill); --lr-map-control-hover-bg: var(--lr-color-brand-quiet);
      --lr-map-controls-inset-inline-start: 4rem; --lr-map-legend-font-size: var(--lr-font-size-sm); --lr-map-legend-columns: 2"
      .mapStyle=${emptyStyle} .controls=${{ navigation: true, scale: true }} .legend=${legend()}>
      <section slot="legend">A second, application-owned key card stacks below.</section>
    </lr-map>`;

export const stickyEditing = () => html`<lr-map label="Sticky polygon drawing" style="block-size: 22rem" draw-mode="polygon" drawing-sticky
    drawing-complete-behavior="edit" .mapStyle=${emptyStyle}></lr-map>
    <p>Finish a polygon to refine it at once; finishing the edit re-arms polygon drawing.</p>`;

export const stickyDrawing = () => html`<lr-map label="Sticky polygon drawing that keeps the finished shape" style="block-size: 22rem" draw-mode="polygon"
    drawing-sticky drawing-complete-behavior="edit" drawing-finish-behavior="keep" .mapStyle=${emptyStyle}></lr-map>
    <p>Finish commits the edit and keeps the shape on the map; cancel or Escape ends it and re-arms polygon drawing.</p>`;

export const groupedPill = () => html`<lr-map label="Pill-shaped control groups and scale" style="block-size: 22rem;
      --lr-map-control-group-radius: var(--lr-radius-pill); --lr-map-control-button-radius: 0;
      --lr-map-control-divider: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
      --lr-map-scale-radius: var(--lr-radius-pill); --lr-map-scale-padding-inline: var(--lr-space-s);
      --lr-map-scale-border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle)"
    .mapStyle=${emptyStyle} .controls=${{ navigation: true, geolocate: true, scale: true }}></lr-map>`;

export const cornerLegendClearance = () => html`<lr-map label="A start-corner legend beside a tall end control column" style="block-size: 22rem;
      --lr-map-legend-max-inline-size: 60%; --lr-map-legend-row-gap: var(--lr-space-2xs)" legend-clearance="corner"
    .mapStyle=${emptyStyle} .controls=${{ navigation: true, geolocate: true }} .legend=${legend()}></lr-map>`;

export const footerLaneLegend = () => html`<lr-map label="A legend in a footer lane placed from the map edge" style="block-size: 22rem;
      --lr-map-legend-inset-block: 3rem; --lr-map-legend-group-columns: 2; --lr-map-legend-border: none" legend-clearance="none"
    .mapStyle=${emptyStyle} .controls=${{ navigation: true, geolocate: true }} .legend=${legend()}></lr-map>`;

export const anchorFillCard = () => html`<lr-map label="An anchored card with its own scrolling details" style="block-size: 22rem;
      --lr-map-anchor-close-reservation: 2.75rem" anchor-closable anchor-fill .mapStyle=${emptyStyle}
    ${ref(node => { const map = node as LyraMap | undefined; if (map) map.anchorLngLat = [0, 0]; })}>
    <article slot="anchor" style="display: flex; flex-direction: column; min-block-size: 0; max-inline-size: 18rem">
      <h3 style="margin: 0; padding-inline-end: var(--lr-map-anchor-close-reservation)">Station 12</h3>
      <div style="flex: 1 1 auto; min-block-size: 0; overflow: auto">${Array.from({ length: 30 }, (_, i) => html`<p>Reading ${i + 1}</p>`)}</div>
    </article>
  </lr-map>`;

export const anchorIconClose = () => html`<lr-map label="An anchored note with an icon close button" style="block-size: 22rem"
    anchor-closable anchor-close-appearance="icon" .mapStyle=${emptyStyle}
    ${ref(node => { const map = node as LyraMap | undefined; if (map) map.anchorLngLat = [0, 0]; })}>
    <p slot="anchor" style="margin: 0; max-inline-size: 16rem">Station 12 reports normal readings.</p>
  </lr-map>`;

export const overlayGroups = () => {
  const header = (node?: Element) => node as HTMLElement | undefined;
  let bar: HTMLElement | undefined;
  return html`<div style="position: relative">
      <div ${ref(node => { bar = header(node); })} style="position: absolute; inset-block-start: 0; inset-inline: 0; z-index: 2; padding: 0.75rem;
        background: var(--lr-color-surface-raised)">Floating application header</div>
      <lr-map label="Modules and an avoided header" style="block-size: 22rem" .mapStyle=${emptyStyle}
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
};

export const anchorSide = () => {
  let search: HTMLElement | undefined;
  return html`<div style="position: relative; max-inline-size: 20rem">
      <div ${ref(node => { search = node as HTMLElement | undefined; })} style="position: absolute; inset-block-start: 0.5rem;
        inset-inline: 4rem 1rem; z-index: 2; padding: 0.5rem; background: var(--lr-color-surface-raised)">
        <div>Search places</div>
        <ul style="margin: 0; padding-inline-start: 1rem">${Array.from({ length: 8 }, (_, i) => html`<li>Result ${i + 1}</li>`)}</ul>
      </div>
      <lr-map label="An anchor kept below an open search list" style="block-size: 28rem" anchor-avoid-gap="8" .mapStyle=${emptyStyle}
        ${ref(node => {
          const map = node as LyraMap | undefined;
          if (!map) return;
          map.anchorAvoidSides = search ? [{ element: search, side: 'block-end' }] : [];
          map.anchorLngLat = [0, 0];
        })}><div slot="anchor">Kept below the search results, not beside them</div></lr-map>
    </div>`;
};

export const cornerInset = () => {
  let card: HTMLElement | undefined;
  return html`<div style="position: relative">
      <div ${ref(node => { card = node as HTMLElement | undefined; })} style="position: absolute; inset-block-start: 0.5rem; inset-inline-start: 0.5rem;
        z-index: 2; inline-size: 12rem; block-size: calc(100% - 1rem); padding: 0.75rem; background: var(--lr-color-surface-raised)">Floating side card</div>
      <lr-map label="Controls clear a side card and the zoom corner moves down" style="block-size: 22rem;
          --lr-map-controls-inset-inline-start: var(--lr-space-xs); --lr-map-controls-top-right-inset-block: 2.5rem"
        anchor-avoid-gap="12" .mapStyle=${emptyStyle} .controls=${{ navigation: { position: 'top-right' }, scale: { position: 'bottom-left' } }}
        ${ref(node => {
          const map = node as LyraMap | undefined;
          if (!map) return;
          map.controlsAvoid = card ? [card] : [];
          map.anchorAvoid = card ? [card] : [];
          map.anchorLngLat = [0, 0];
        })}><div slot="anchor">Kept 12px clear of the card</div></lr-map>
    </div>`;
};

export const attributionTokens = () => html`<lr-map label="Compact attribution and a plain deferred surface" style="block-size: 22rem;
      --lr-map-attribution-padding: var(--lr-space-2xs) var(--lr-space-s); --lr-map-attribution-font-size: var(--lr-font-size-2xs);
      --lr-map-attribution-max-inline-size: 16rem; --lr-map-attribution-toggle-size: 2rem; --lr-map-attribution-toggle-radius: var(--lr-radius-xs);
      --lr-map-initialization-placeholder-bg: var(--lr-color-surface-raised); --lr-map-initialization-skeleton-display: none"
    initialization="interaction" .mapStyle=${emptyStyle} .controls=${{ navigation: true, attribution: { compact: true } }}></lr-map>`;

export const anchorFocus = () => {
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
        label="Bounded anchor" style="block-size: 22rem" .mapStyle=${emptyStyle}
        .anchorSafeArea=${{ inlineStart: 24, blockEnd: 24 }}>
        <div slot="anchor"><p>Anchored details</p><button type="button">Inspect location</button></div>
      </lr-map>
    `;
};

export const initialization = () => html`
    <p>Each map shows its placeholder until the first press, touch, wheel or key on it. The second also starts by itself after three seconds.</p>
    <lr-map label="Starts on first input" initialization="interaction" style="block-size: 16rem" .mapStyle=${offlineStyle}
      .controls=${{ navigation: true }}></lr-map>
    <lr-map label="Starts on input or after a delay" initialization="interaction" initialization-delay="3000"
      style="block-size: 16rem" .mapStyle=${offlineStyle}></lr-map>
  `;

export const measurements = () => {
  let map: LyraMap | undefined;
  let status: HTMLElement | undefined;
  let raster = true;
  return html`
      <lr-button @click=${() => { if (map) map.drawMode = 'polygon'; }}>Draw polygon</lr-button>
      <lr-button @click=${() => { if (map) map.drawMode = 'line'; }}>Draw line</lr-button>
      <lr-button @click=${() => { raster = !raster; if (map) map.mapStyle = raster ? offlineStyle : emptyStyle; }}>
        Swap the style while drawing</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })} label="Measured drawing" style="block-size: 22rem; --lr-map-drawing-color: var(--lr-color-danger)"
        zoom="3" drawing-measurements .mapStyle=${offlineStyle}
        @lr-map-draw-vertex-end=${(event: CustomEvent<LyraMapDrawingVertexEndDetail>) => {
          if (status) status.textContent = `Vertex ${event.detail.index + 1} moved`;
        }}
        @lr-map-draw-complete=${(event: CustomEvent<LyraMapDrawingSnapshot>) => {
          if (status) status.textContent = `Completed: ${JSON.stringify(event.detail.metrics)}`;
        }}
      ></lr-map>
      <p>Click near the first vertex to close a polygon. With the map focused, Enter finishes and Backspace removes the last vertex.</p>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Start a drawing.</p>
    `;
};

export const geolocation = () => {
  let status: HTMLElement | undefined;
  return html`
      <lr-map label="Geolocation" style="block-size: 18rem" .mapStyle=${offlineStyle} .controls=${{ geolocate: true }}
        @lr-map-geolocate=${(event: CustomEvent<LyraMapGeolocateDetail>) => {
          if (status) status.textContent = `Located ${event.detail.lngLat.map(value => value.toFixed(4)).join(', ')} within ${Math.round(event.detail.accuracy)} m`;
        }}
        @lr-map-geolocate-error=${(event: CustomEvent) => { if (status) status.textContent = `Location failed: ${String(event.detail.code)}`; }}
      ></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Use the location button on the map.</p>
    `;
};

export const ordering = () => {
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
        .controls=${controls()} .mapStyle=${offlineStyle}></lr-map>
    </div>`;
};
