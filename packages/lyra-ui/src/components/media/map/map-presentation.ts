import { html, nothing, type TemplateResult } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { keyed } from 'lit/directives/keyed.js';
import { safeDocumentNavigationUrl } from '../../../internal/safe-url.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { normalizeMapControlOptions } from './map-control-options.js';
import { wrapLongitude } from './map-fit.js';
import type { LyraMapInteractionDetail } from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';

declare module './map-session-context.js' {
  interface MapServices { readonly presentation: MapPresentation; }
}

type Session = Pick<MapServices, 'map' | 'anchors' | 'controls' | 'drawing' | 'engine' | 'legend'
  | 'playback' | 'pointer' | 'scene' | 'view'>;

export class MapPresentation {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  render(): TemplateResult {
    const { host, session } = this;
    const { view, engine, pointer, anchors, legend } = session;
    const drawing = session.drawing.controller;
    const summary = host.drawingMeasurements ? session.drawing.summary(drawing?.snapshot) : undefined;
    const placeholder = !view.failure && !view.loading && !session.map;
    // Before construction every requested control is outlined; afterwards only pending installations.
    const initializationControls = placeholder
      ? [...normalizeMapControlOptions(host.controls).controls.values()].sort((a, b) => a.order - b.order)
      : !view.failure && !view.loading && session.map ? view.controlOutlines : [];
    // Flush template: no formatting text sits between rendered nodes, so an inherited
    // `white-space: pre*` cannot turn indentation into blank lines or shift the chrome.
    const outlines = html`<div class="initialization-controls" part="initialization-controls controls" aria-hidden="true" inert>${
      (['top', 'bottom'] as const).map(row => html`<div class="initialization-row initialization-row-${row}" part=${row === 'top' ? 'controls-top' : 'controls-bottom'}>${
        (['left', 'right'] as const).map(side => html`<div class="initialization-corner initialization-corner-${side}" part=${{
          'top-left': 'initialization-corner controls-top-left', 'top-right': 'initialization-corner controls-top-right',
          'bottom-left': 'initialization-corner controls-bottom-left', 'bottom-right': 'initialization-corner controls-bottom-right',
        }[`${row}-${side}`]}>${
          initializationControls.filter(control => control.position === `${row}-${side}`).map(control => html`<span part=${{
            navigation: 'initialization-control initialization-navigation', scale: 'initialization-control initialization-scale',
            geolocate: 'initialization-control initialization-geolocate', attribution: 'initialization-control initialization-attribution',
            globe: 'initialization-control initialization-globe', terrain: 'initialization-control initialization-terrain',
          }[control.kind]} data-control=${control.kind}></span>`)}</div>`)}</div>`)}</div>`;
    const hasLegendCard = Boolean(
      host.legend.length ||
      host.legendProjection.truncated ||
      host.legendGradient.length ||
      legend.hasDerivedLegend() ||
      anchors.slotPresence.hasResolved('legend') ||
      anchors.slotPresence.hasResolved('legend-start'),
    );
    const hasLegendStack =
      anchors.slotPresence.hasResolved('legend-before') ||
      anchors.slotPresence.hasResolved('legend-after');
    const legendCard = hasLegendCard
      ? html`<div
          part="legend"
          id="map-legend"
          role="group"
          aria-label=${legend.legendLabel()}
          aria-controls=${view.failure || view.loading ? nothing : 'map-container'}
          data-truncated=${String(host.legendProjection.truncated)}
          data-placement=${host.legendPlacement}
          data-clearance=${host.legendClearance}
        ><slot name="legend-start"></slot><div class="glass-scroll-layer" aria-hidden="true"></div>${
          legend.renderDisclosure()}${
          legend.renderLegendGradient()}<div
            class="legend-list"
            role=${host.legend.length > 0 && !legend.grouped ? 'list' : nothing}
            id=${host.legendCollapsible ? 'map-legend-list' : nothing}
            ?hidden=${legend.collapsed}
          >${legend.renderRows()}</div>${
          legend.renderDerivedRows()}${
          host.legendProjection.truncated
            ? html`<div id="map-legend-limit" part="legend-limit" ?hidden=${legend.collapsed}>${legend.limitText()}</div>`
            : nothing}<slot name="legend" ?hidden=${legend.collapsed}></slot></div>`
      : nothing;
    const legendRegion = hasLegendStack
      ? html`<div
          part="legend-stack"
          data-placement=${host.legendPlacement}
          data-clearance=${host.legendClearance}
        ><slot name="legend-before"></slot>${legendCard}<slot name="legend-after"></slot></div>`
      : legendCard;
    // Omit empty legends explicitly because Lit template nodes defeat :empty. Drop aria-controls
    // whenever loading or failure removes the map container.
    return html`<div part="base" aria-busy=${String(engine.constructionBusy)}>${
        view.failure
          ? html`<div part="error">${engine.failureMessage()}</div>`
          : view.loading
            ? html`<span class="sr-only">${view.localize('loading')}</span><lr-skeleton shape="rect" .announce=${false} .strings=${host.strings}></lr-skeleton>`
            : html`<div part="container" id="map-container" tabindex="-1" lang=${view.effectiveLocale}></div>`}${
        placeholder ? html`<div part="initialization-placeholder">${
          engine.awaitingActivation
            ? html`<button type="button" part="initialization-activate" aria-label=${view.localize('mapActivate')}><span class="activate-label" part="initialization-activate-label">${view.localize('mapActivate')}</span></button>`
            : html`<span class="sr-only">${view.localize('loading')}</span>`}<lr-skeleton class="initialization-skeleton" part="initialization-skeleton" shape="rect" .announce=${false} .strings=${host.strings}></lr-skeleton>${
          outlines}</div>` : initializationControls.length ? outlines : nothing}${
        session.scene.render()}${
        view.hashIssue || view.controlIssue || view.sceneControlIssue || view.exportIssue || view.dataLayerIssue || view.styleIssue || view.featureStateIssue || view.drawingIssue ? html`<div class="configuration-errors">${
          view.hashIssue || view.controlIssue || view.sceneControlIssue ? html`<div part="configuration-error">${session.controls.configurationMessage(view.hashIssue ?? view.controlIssue ?? 'mapControlUnavailable')}</div>` : nothing}${
          view.exportIssue ? html`<div part="configuration-error">${view.localize('mapExportUnavailable')}</div>` : nothing}${
          view.dataLayerIssue || view.styleIssue ? html`<div part="configuration-error">${view.localize('mapInitializationFailed')}</div>` : nothing}${
          view.featureStateIssue ? html`<div part="configuration-error">${view.localize('mapFeatureStateUnavailable')}</div>` : nothing}${
          view.drawingIssue ? html`<div part="configuration-error">${session.drawing.errorMessage()}</div>` : nothing}</div>` : nothing}${
        host.pickMode && !view.failure && !view.loading ? html`<div part="pick-controls"><button type="button" part="pick-center" ?disabled=${view.interactionBlocked} @click=${pointer.pickMapCenter}>${view.localize('mapPickAtCenter')}</button><button
          type="button" part="pick-cancel" ?disabled=${view.interactionBlocked} @click=${pointer.cancelMapPick}>${view.localize('mapCancelPick')}</button></div>` : nothing}${
        (host.drawMode === 'line' || host.drawMode === 'polygon' || drawing?.editing) && !host.pickMode && !view.failure && !view.loading ? html`<div part="drawing-controls" role="group" aria-label=${view.localize('mapDrawingControls')}><button
          type="button" part="drawing-add" ?disabled=${view.interactionBlocked || !drawing?.active || drawing.editing} @click=${session.drawing.drawMapCenter}>${view.localize('mapDrawAtCenter')}</button><button
          type="button" part="drawing-undo" ?disabled=${view.interactionBlocked || !drawing?.snapshot?.vertices.length || drawing.editing} @click=${() => host.undoDrawing()}>${view.localize('mapUndoDrawing')}</button><button
          type="button" part="drawing-complete" ?disabled=${view.interactionBlocked || !drawing?.active} @click=${() => host.completeDrawing()}>${view.localize('mapCompleteDrawing')}</button><button
          type="button" part="drawing-cancel" ?disabled=${view.interactionBlocked} @click=${() => host.cancelDrawing()}>${view.localize('mapCancelDrawing')}</button><span
          part="drawing-status">${view.localize('mapDrawingVertices', undefined, { count: view.formatLocaleNumber(drawing?.snapshot?.vertices.length ?? 0) })}</span>${
          summary ? html`<span part="drawing-summary">${summary}</span>` : nothing}</div>` : nothing}${
        host.drawingMeasurements && drawing?.labels.length ? html`<div part="drawing-measurements" aria-hidden="true">${drawing.labels.map(label => html`<span
          part="drawing-measurement" data-kind=${label.kind} style=${styleMap({ left: `${label.x}px`, top: `${label.y}px` })}
          >${session.drawing.labelText(label.kind, label.value)}</span>`)}</div>` : nothing}${
        drawing?.handles.length ? html`<span id="drawing-edit-instructions" class="sr-only">${view.localize('mapDrawingEditInstructions')}</span><div
          part="drawing-handles">${drawing.handles.map(handle => html`<button type="button" part="drawing-vertex"
            style=${styleMap({ left: `${handle.x}px`, top: `${handle.y}px` })} tabindex=${handle.index === drawing.selected ? '0' : '-1'}
            aria-label=${view.localize('mapDrawingVertex', undefined, { index: view.formatLocaleNumber(handle.index + 1) })} aria-describedby="drawing-edit-instructions"
            ?disabled=${view.interactionBlocked} @focus=${() => { drawing.select(handle.index); }}
            @pointerdown=${(event: PointerEvent) => { session.drawing.suppressDrawingClick = false; drawing.begin(event, handle.index); }}
            @keydown=${(event: KeyboardEvent) => drawing.vertexKey(event, handle.index)}
            @click=${(event: MouseEvent) => { event.preventDefault(); event.stopPropagation(); }}><span class="drawing-vertex-dot" aria-hidden="true"></span></button>`)}</div>` : nothing}${
        host.coordinateMenu && view.coordinateTarget ? keyed(view.coordinateTarget, this.#renderCoordinateMenu(view.coordinateTarget)) : nothing}${
        host.hoverReadoutFormatter ? view.hoverReadout.render(view.containerEl, () => view.effectiveDirection) : nothing}<div
        class="anchor-boundary" aria-hidden="true"></div><div part="anchor" hidden @focusin=${anchors.onFocus}><div part="anchor-body"><slot
          name="anchor" @slotchange=${anchors.onSlotChange}></slot></div>${host.anchorClosable ? anchors.renderClose() : nothing}</div>${
        anchors.slotPresence.has('anchors') ? html`<slot name="anchors" @slotchange=${anchors.onChildrenChange}></slot>` : nothing}${
        legendRegion}</div>${host.playbackControls ? session.playback.renderPlaybackControls() : nothing}`;
  }

  /** The private coordinate menu's lifecycle events are internal to the map. */
  readonly #stopCoordinateMenuEvent = (event: Event): void => { event.stopPropagation(); };

  #renderCoordinateMenu(target: LyraMapInteractionDetail): TemplateResult {
    const { host } = this;
    const { pointer, view } = this.session;
    const lng = wrapLongitude(target.lngLat[0]), lat = target.lngLat[1];
    const url = typeof host.mapsUrlTemplate === 'string' && safeDocumentNavigationUrl(host.mapsUrlTemplate
      .replaceAll('{lat}', lat.toFixed(6)).replaceAll('{lng}', lng.toFixed(6)));
    const format = getNumberFormat(view.effectiveLocale, { minimumFractionDigits: 6, maximumFractionDigits: 6 });
    const stop = this.#stopCoordinateMenuEvent;
    return html`<lr-context-menu data-coordinate-menu top-layer exportparts="popup:coordinate-menu-popup" .strings=${host.strings}
      @lr-show=${stop} @lr-after-show=${stop} @lr-hide=${stop}
      @lr-after-hide=${(event: Event) => { event.stopPropagation(); if (view.coordinateTarget === target) pointer.dismissCoordinateMenu(); }}
      @lr-select=${(event: CustomEvent<{ item: HTMLElement }>) => {
        event.stopPropagation();
        if (event.detail.item.hasAttribute('data-copy-coordinates')) {
          event.preventDefault();
          void pointer.copyMapCoordinates(target);
        }
      }}>
      <lr-menu-item data-copy-coordinates>${view.coordinateFeedback || view.localize('mapCopyCoordinates', undefined, { lat: format.format(lat), lng: format.format(lng) })}</lr-menu-item>
      ${url ? html`<lr-menu-item href=${url} target="_blank" rel="noopener noreferrer">${view.localize('mapOpenInMaps')}</lr-menu-item>` : nothing}
    </lr-context-menu>`;
  }
}
