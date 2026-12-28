import { html, nothing, type TemplateResult } from 'lit';
import { repeatWindow } from '../../../internal/keyed-window.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { adoptMapActionBarStyles } from './map-action-bars.styles.js';
import { styleMap } from '../../../internal/style-map.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { chartValueFractionDigits } from '../../../internal/chart-number-format.js';
import { measureDrawing, type LyraMapDrawingSnapshot } from './map-drawing.js';
import { mapDrawingUiStyles } from './map-drawing-ui.styles.js';
import type { MapHost, MapServices } from './map-session-context.js';

/** A projected, viewport-clipped vertex edit handle, positioned inside the element's base part. */
export interface MapDrawingHandle { readonly index: number; readonly x: number; readonly y: number; }
/** A projected on-map measurement label: a segment, the closing segment, the area or the total length. */
export interface MapDrawingLabel { readonly kind: 'segment' | 'closing' | 'area' | 'length'; readonly value: number; readonly x: number; readonly y: number; }

interface DrawingUiController {
  readonly snapshot?: LyraMapDrawingSnapshot;
  readonly labels: readonly MapDrawingLabel[];
  readonly handles: readonly MapDrawingHandle[];
  readonly selected: number;
  select(index: number): void;
  begin(event: PointerEvent, index: number): void;
  vertexKey(event: KeyboardEvent, index: number): void;
}

type DrawingUiSession = Pick<MapServices, 'drawing' | 'view'>;

function formatDistance(session: DrawingUiSession, metres: number): string {
  const { view } = session;
  return metres < 1000
    ? getNumberFormat(view.effectiveLocale, { style: 'unit', unit: 'meter', unitDisplay: 'short', maximumFractionDigits: chartValueFractionDigits(metres, 0, 2) }).format(metres)
    : getNumberFormat(view.effectiveLocale, { style: 'unit', unit: 'kilometer', unitDisplay: 'short', maximumFractionDigits: metres < 10_000 ? 2 : 1 }).format(metres / 1000);
}

function formatArea(session: DrawingUiSession, squareMetres: number): string {
  const { view } = session;
  return squareMetres < 1_000_000
    ? view.localize('mapSquareMeters', undefined, { value: getNumberFormat(view.effectiveLocale, { maximumFractionDigits: chartValueFractionDigits(squareMetres, 0, 2) }).format(squareMetres) })
    : view.localize('mapSquareKilometers', undefined, { value: getNumberFormat(view.effectiveLocale, { maximumFractionDigits: 2 }).format(squareMetres / 1_000_000) });
}

export function drawingSummary(session: DrawingUiSession, snapshot: LyraMapDrawingSnapshot | undefined): string | undefined {
  const { view } = session;
  if (!snapshot || snapshot.vertices.length < 2) return undefined;
  const metrics = measureDrawing(snapshot.mode, snapshot.vertices);
  if (snapshot.mode === 'line') return view.localize('mapDrawingLength', undefined, { value: formatDistance(session, metrics.length) });
  return metrics.area === undefined ? undefined : view.localize('mapDrawingArea', undefined, { value: formatArea(session, metrics.area) });
}

export function drawingLabelText(session: DrawingUiSession, kind: 'segment' | 'closing' | 'area' | 'length', value: number): string {
  const { view } = session;
  return kind === 'area' ? view.localize('mapDrawingArea', undefined, { value: formatArea(session, value) })
    : kind === 'length' ? view.localize('mapDrawingLength', undefined, { value: formatDistance(session, value) })
      : formatDistance(session, value);
}

export function drawingErrorMessage(session: DrawingUiSession, host: MapHost, controller: Pick<DrawingUiController, 'snapshot'> | undefined): string {
  const { view } = session;
  switch (view.drawingIssue) {
    case 'invalid-coordinate': return view.localize('mapDrawingInvalidCoordinate');
    case 'duplicate-vertex': return view.localize('mapDrawingDuplicateVertex');
    case 'vertex-limit': return view.localize('mapDrawingVertexLimit', undefined, { count: view.formatLocaleNumber(512) });
    case 'empty':
    case 'too-few-vertices': return view.localize('mapDrawingTooFewVertices', undefined, {
      count: view.formatLocaleNumber((controller?.snapshot?.mode ?? host.drawMode) === 'polygon' ? 3 : 2),
    });
    case 'inactive': return view.localize('mapDrawingUnavailable');
    default: return view.localize('mapDrawingInvalidGeometry');
  }
}

export function adoptDrawingUiStyles(host: MapHost): void {
  if (host.shadowRoot) {
    adoptMapActionBarStyles(host.shadowRoot);
    adoptStyles(host.shadowRoot, mapDrawingUiStyles.cssText);
  }
}

export function renderDrawingOverlays(
  session: DrawingUiSession,
  host: MapHost,
  drawing: DrawingUiController | undefined,
): TemplateResult | typeof nothing {
  if (!drawing || (!drawing.labels.length && !drawing.handles.length)) return nothing;
  adoptDrawingUiStyles(host);
  const { view } = session;
  return html`${host.drawingMeasurements && drawing.labels.length ? html`<div part="drawing-measurements" aria-hidden="true">${drawing.labels.map(label => html`<span
    part="drawing-measurement" data-kind=${label.kind} style=${styleMap({ left: `${label.x}px`, top: `${label.y}px` })}
    >${drawingLabelText(session, label.kind, label.value)}</span>`)}</div>` : nothing}${
    drawing.handles.length ? html`<span id="drawing-edit-instructions" class="sr-only">${view.localize('mapDrawingEditInstructions')}</span><div
      part="drawing-handles">${repeatWindow(drawing.handles, handle => handle.index, handle => html`<button type="button" part="drawing-vertex"
        style=${styleMap({ left: `${handle.x}px`, top: `${handle.y}px` })} tabindex=${handle.index === drawing.selected ? '0' : '-1'}
        aria-label=${view.localize('mapDrawingVertex', undefined, { index: view.formatLocaleNumber(handle.index + 1) })} aria-describedby="drawing-edit-instructions"
        ?disabled=${view.interactionBlocked} @focus=${() => { drawing.select(handle.index); }}
        @pointerdown=${(event: PointerEvent) => { session.drawing.suppressDrawingClick = false; drawing.begin(event, handle.index); }}
        @keydown=${(event: KeyboardEvent) => drawing.vertexKey(event, handle.index)}
        @click=${(event: MouseEvent) => { event.preventDefault(); event.stopPropagation(); }}><span class="drawing-vertex-dot" aria-hidden="true"></span></button>`)}</div>` : nothing}`;
}
