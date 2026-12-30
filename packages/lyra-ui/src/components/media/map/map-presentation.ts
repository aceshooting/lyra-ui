import { html, nothing, type TemplateResult } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { loadMapDrawingRuntime } from './map-feature-loader.js';
import type { LyraMapInteractionDetail } from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';
import { renderItemLimit } from '../../../internal/item-limit-notice.js';
import { MAX_MAP_MARKERS } from './map-marker-projection.js';

type ActionBarsStylesModule = typeof import('./map-action-bars.styles.js');
let actionBarsStylesModule: ActionBarsStylesModule | undefined;
let actionBarsStylesPromise: Promise<ActionBarsStylesModule | undefined> | undefined;

function ensureActionBarStyles(host: MapHost, session: Pick<MapServices, 'trackUiLoad' | 'view'>, wanted: () => boolean): void {
  const root = host.shadowRoot;
  if (!root) return;
  const needed = wanted();
  if (!needed || actionBarsStylesModule) session.view.lazyParts.forget('action-bar-styles');
  if (!needed) return;
  if (actionBarsStylesModule) {
    actionBarsStylesModule.adoptMapActionBarStyles(root);
    return;
  }
  if (!actionBarsStylesPromise) {
    actionBarsStylesPromise = import('./map-action-bars.styles.js').then(
      mod => { actionBarsStylesModule = mod; return mod; },
      () => { actionBarsStylesPromise = undefined; return undefined; },
    );
  }
  session.trackUiLoad(session.view.lazyPart('action-bar-styles', actionBarsStylesPromise, wanted).then(mod => {
    if (mod && host.isConnected && host.shadowRoot) mod.adoptMapActionBarStyles(host.shadowRoot);
  }));
}

type CoordinateMenuModule = typeof import('./map-coordinate-menu.js');
let coordinateMenuModule: CoordinateMenuModule | undefined;
let coordinateMenuPromise: Promise<CoordinateMenuModule | undefined> | undefined;

type HoverReadoutModule = typeof import('./map-hover-readout.js');
let hoverReadoutModule: HoverReadoutModule | undefined;
let hoverReadoutPromise: Promise<HoverReadoutModule | undefined> | undefined;

type LayersControlModule = typeof import('./map-layers-control.js');
let layersControlModule: LayersControlModule | undefined;
let layersControlPromise: Promise<LayersControlModule | undefined> | undefined;

export function loadCoordinateMenuModule(): Promise<CoordinateMenuModule | undefined> {
  if (coordinateMenuModule) return Promise.resolve(coordinateMenuModule);
  if (!coordinateMenuPromise) {
    coordinateMenuPromise = import('./map-coordinate-menu.js').then(
      mod => { coordinateMenuModule = mod; return mod; },
      () => { coordinateMenuPromise = undefined; return undefined; },
    );
  }
  return coordinateMenuPromise;
}

export function loadedHoverReadoutModule(): HoverReadoutModule | undefined {
  return hoverReadoutModule;
}

export function loadHoverReadoutModule(): Promise<HoverReadoutModule | undefined> {
  if (hoverReadoutModule) return Promise.resolve(hoverReadoutModule);
  if (!hoverReadoutPromise) {
    hoverReadoutPromise = import('./map-hover-readout.js').then(
      mod => { hoverReadoutModule = mod; return mod; },
      () => { hoverReadoutPromise = undefined; return undefined; },
    );
  }
  return hoverReadoutPromise;
}

export function loadedLayersControlModule(): LayersControlModule | undefined {
  return layersControlModule;
}

export function loadLayersControlModule(): Promise<LayersControlModule | undefined> {
  if (layersControlModule) return Promise.resolve(layersControlModule);
  if (!layersControlPromise) {
    layersControlPromise = import('./map-layers-control.js').then(
      mod => { layersControlModule = mod; return mod; },
      () => { layersControlPromise = undefined; return undefined; },
    );
  }
  return layersControlPromise;
}

declare module './map-session-context.js' {
  interface MapServices { readonly presentation: MapPresentation; }
}

type Session = Pick<MapServices, 'map' | 'anchors' | 'connection' | 'controls' | 'drawing' | 'engine' | 'legend'
  | 'playback' | 'pointer' | 'scene' | 'trackUiLoad' | 'view'>;

// @renderHelper renderDrawingOverlays from ./map-drawing-ui.js
export class MapPresentation {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  render(): TemplateResult {
    const { host, session } = this;
    const { view, engine, pointer, anchors, legend } = session;
    const drawing = session.drawing.controller;
    const shown = !!session.map && !view.failure && !view.loading;
    const markerLimit = shown && host.markersTruncated ? MAX_MAP_MARKERS : undefined;
    const anchorLimit = shown ? anchors.childAnchors?.limit : undefined;
    const summary = host.drawingMeasurements ? session.drawing.summary(drawing?.snapshot) : undefined;
    const placeholder = !view.failure && !view.loading && !session.map;
    const initializationControls = placeholder
      ? session.controls.placeholderOutlines()
      : !view.failure && !view.loading && session.map ? view.controlOutlines : [];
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
    const hasLegendCard = (): boolean => Boolean(
      host.legend.length ||
      host.legendProjection.truncated ||
      host.legendGradient.length ||
      legend.hasDerivedLegend() ||
      anchors.slotPresence.hasResolved('legend') ||
      anchors.slotPresence.hasResolved('legend-start'),
    );
    const hasLegendStack = (): boolean =>
      anchors.slotPresence.hasResolved('legend-before') ||
      anchors.slotPresence.hasResolved('legend-after');
    const legendRegion = legend.renderRegion(hasLegendCard, hasLegendStack);
    const drawingOverlays = drawing && (drawing.labels.length > 0 || drawing.handles.length > 0)
      ? loadMapDrawingRuntime.loaded!.renderDrawingOverlays(this.session, this.host, drawing)
      : nothing;
    const wantsPickBar = (): boolean => host.pickMode && !view.failure && !view.loading;
    const wantsDrawingBar = (): boolean => Boolean(host.drawMode === 'line' || host.drawMode === 'polygon' || session.drawing.controller?.editing) && !host.pickMode && !view.failure && !view.loading;
    const showPickBar = wantsPickBar(), showDrawingBar = wantsDrawingBar();
    ensureActionBarStyles(host, session, () => wantsPickBar() || wantsDrawingBar());
    if (!host.playbackControls) view.lazyParts.forget('playback-styles');
    return html`<div part="base" aria-busy=${String(engine.constructionBusy)}>${
        view.failure
          ? html`<div part="error">${engine.failureMessage()}</div>`
          : view.loading
            ? html`<span class="sr-only">${view.localize('loading')}</span><lr-skeleton shape="rect" .announce=${false} .strings=${host.strings}></lr-skeleton>`
            : keyed(
                session.connection,
                html`<div part="container" id="map-container" tabindex="-1" lang=${view.effectiveLocale}></div>`,
              )}${
        placeholder ? html`<div part="initialization-placeholder">${
          engine.awaitingActivation
            ? html`<button type="button" part="initialization-activate" aria-label=${view.localize('mapActivate')}><span class="activate-label" part="initialization-activate-label">${view.localize('mapActivate')}</span></button>`
            : html`<span class="sr-only">${view.localize('loading')}</span>`}<lr-skeleton class="initialization-skeleton" part="initialization-skeleton" shape="rect" .announce=${false} .strings=${host.strings}></lr-skeleton>${
          outlines}</div>` : initializationControls.length ? outlines : nothing}${
        session.scene.render()}${
        engine.contextUnavailable || view.hashIssue || view.controlIssue || view.sceneControlIssue || view.imageBudgetIssue || view.exportIssue || view.dataLayerIssue || view.styleIssue || view.featureStateIssue || view.drawingIssue || view.lazyParts.any || markerLimit || anchorLimit ? html`<div class="configuration-errors">${
          engine.contextUnavailable ? html`<div part="error">${engine.failureMessage('webgl-unavailable')}</div>` : nothing}${
          view.hashIssue || view.controlIssue || view.sceneControlIssue ? html`<div part="configuration-error">${session.controls.configurationMessage(view.hashIssue ?? view.controlIssue ?? 'mapControlUnavailable')}</div>` : nothing}${
          view.imageBudgetIssue ? html`<div part="configuration-error">${view.localize('imageViewerFailedToLoad')}</div>` : nothing}${
          view.exportIssue ? html`<div part="configuration-error">${view.localize('mapExportUnavailable')}</div>` : nothing}${
          view.dataLayerIssue || view.styleIssue ? html`<div part="configuration-error">${view.localize('mapInitializationFailed')}</div>` : nothing}${
          view.featureStateIssue ? html`<div part="configuration-error">${view.localize('mapFeatureStateUnavailable')}</div>` : nothing}${
          view.drawingIssue ? html`<div part="configuration-error">${session.drawing.errorMessage()}</div>` : nothing}${view.lazyParts.render('configuration-error')}${
          renderItemLimit(view, markerLimit)}${renderItemLimit(view, anchorLimit)}</div>` : nothing}${
        showPickBar ? html`<div part="pick-controls"><button type="button" part="pick-center" ?disabled=${view.interactionBlocked} @click=${pointer.pickMapCenter}>${view.localize('mapPickAtCenter')}</button><button
          type="button" part="pick-cancel" ?disabled=${view.interactionBlocked} @click=${pointer.cancelMapPick}>${view.localize('mapCancelPick')}</button></div>` : nothing}${
        showDrawingBar ? html`<div part="drawing-controls" role="group" aria-label=${view.localize('mapDrawingControls')}><button
          type="button" part="drawing-add" ?disabled=${view.interactionBlocked || !drawing?.active || drawing.editing} @click=${session.drawing.drawMapCenter}>${view.localize('mapDrawAtCenter')}</button><button
          type="button" part="drawing-undo" ?disabled=${view.interactionBlocked || !drawing?.snapshot?.vertices.length || drawing.editing} @click=${() => host.undoDrawing()}>${view.localize('mapUndoDrawing')}</button><button
          type="button" part="drawing-complete" ?disabled=${view.interactionBlocked || !drawing?.active} @click=${() => host.completeDrawing()}>${view.localize('mapCompleteDrawing')}</button><button
          type="button" part="drawing-cancel" ?disabled=${view.interactionBlocked} @click=${() => host.cancelDrawing()}>${view.localize('mapCancelDrawing')}</button><span
          part="drawing-status">${view.localize('mapDrawingVertices', undefined, { count: view.formatLocaleNumber(drawing?.snapshot?.vertices.length ?? 0) })}</span>${
          summary ? html`<span part="drawing-summary">${summary}</span>` : nothing}</div>` : nothing}${
        drawingOverlays}${
        host.coordinateMenu && view.coordinateTarget ? this.#renderCoordinateMenu(view.coordinateTarget) : nothing}${
        host.hoverReadoutFormatter ? (view.hoverReadout?.render(view.containerEl, () => view.effectiveDirection) ?? nothing) : nothing}<div
        class="anchor-boundary" aria-hidden="true"></div><div part="anchor" hidden @focusin=${anchors.onFocus}><div part="anchor-body"><slot
          name="anchor" @slotchange=${anchors.onSlotChange}></slot></div>${host.anchorClosable ? anchors.renderClose() : nothing}</div>${
        anchors.slotPresence.has('anchors') ? html`<slot name="anchors" @slotchange=${anchors.onChildrenChange}></slot>` : nothing}${
        legendRegion}</div>${host.playbackControls ? session.playback.renderPlaybackControls() : nothing}`;
  }

  #renderCoordinateMenu(target: LyraMapInteractionDetail): TemplateResult | typeof nothing {
    const mod = coordinateMenuModule;
    if (!mod) {
      const load = this.session.view.lazyPart('coordinate-menu', loadCoordinateMenuModule(), () => this.host.coordinateMenu).then(loaded => {
        if (loaded && this.host.isConnected && this.session.view.coordinateTarget === target) {
          this.host.requestUpdate('coordinateMenuRevision', null);
        }
      });
      this.session.trackUiLoad(load);
      return nothing;
    }
    const { pointer, view } = this.session;
    const { copyLabel, url } = mod.prepareCoordinateMenuData(view, this.host, target);
    return mod.keyed(target, html`<lr-context-menu data-coordinate-menu top-layer exportparts="popup:coordinate-menu-popup" .strings=${this.host.strings}
      @lr-show=${mod.stopCoordinateMenuEvent} @lr-after-show=${mod.stopCoordinateMenuEvent} @lr-hide=${mod.stopCoordinateMenuEvent}
      @lr-after-hide=${(event: Event) => { event.stopPropagation(); if (view.coordinateTarget === target) pointer.dismissCoordinateMenu(); }}
      @lr-select=${(event: CustomEvent<{ item: HTMLElement }>) => {
        event.stopPropagation();
        if (event.detail.item.hasAttribute('data-copy-coordinates')) {
          event.preventDefault();
          void mod.copyMapCoordinates(this.session, this.host, target);
        }
      }}>
      <lr-menu-item data-copy-coordinates>${view.coordinateFeedback || copyLabel}</lr-menu-item>
      ${url ? html`<lr-menu-item href=${url} target="_blank" rel="noopener noreferrer">${view.localize('mapOpenInMaps')}</lr-menu-item>` : nothing}
    </lr-context-menu>`) as TemplateResult;
  }
}
