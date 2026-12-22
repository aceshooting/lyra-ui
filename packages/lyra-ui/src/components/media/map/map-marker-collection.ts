import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { getOwnDataDescriptor } from '../../../internal/data-descriptors.js';
import type { MapLibreMarkerCapability, MapLibrePopupCapability, MaplibreModule } from './map-loader.js';
import { activeElementIn, deepActiveElementIn } from '../../../internal/active-element.js';
import { MAX_MAP_MARKERS, type CanonicalMapMarker } from './map-marker-projection.js';
import type { LyraMapMarker, LyraMapMarkerActivationSource, LyraMapMarkerActivationDetail } from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';

/** MarkerOptions.color's documented default in both renderers, retained for invalid authored paint. */
const MAPLIBRE_DEFAULT_MARKER_COLOR = '#3fb1ce';

/** Use per-anchor geometry for the default 27×41 px pin (center 14 px above its coordinate, radius 13.5
 * px). Add 6 px to clear the 4 px selection and focus rings. A scalar offset would cover the pin. */
const MARKER_POPUP_OFFSET = (() => {
  const clear = 6, head = 13.5, diagonal = head / Math.SQRT2, top = 34.5, bottom = 6.5, centre = 24.6;
  return Object.freeze({
    top: [0, bottom + clear], 'top-left': [0, bottom + clear], 'top-right': [0, bottom + clear],
    bottom: [0, -(top + clear)],
    'bottom-left': [diagonal + clear, -(centre + diagonal + clear)],
    'bottom-right': [-(diagonal + clear), -(centre + diagonal + clear)],
    left: [head + clear, -centre], right: [-(head + clear), -centre],
  } satisfies Record<string, [number, number]>);
})();

/** How a dispatched marker activation lets the popup toggle that follows it proceed. */
interface MarkerToggleDecision {
  /** False when a listener canceled the activation. */
  readonly open: boolean;
  /** Deeply focused element before dispatch, checked again when the peer toggles the popup. */
  readonly focusBefore: Element | null;
}

/** Extracts a marker name from trusted popup markup without attaching or executing it. Elements
 * whose text is not exposed as visible content are excluded before whitespace is normalized. */
function popupText(host: Element, markup: string): string {
  const template = host.ownerDocument.createElement('template');
  template.innerHTML = markup;
  for (const hidden of template.content.querySelectorAll(
    'script, style, template, [hidden], [aria-hidden="true"]',
  )) hidden.remove();
  return template.content.textContent.replace(/\s+/gu, ' ').trim();
}

function markerPopupText(host: Element, markup: unknown): string {
  return typeof markup === 'string' && markup ? popupText(host, markup) : '';
}

/**
 * Both supported engines (MapLibre GL and the modular engine) accept per-anchor popup offsets.
 * `MaplibreModule` publishes only the scalar form, so the anchored form is reached through this
 * narrower constructor view instead of widening that public interface.
 */
type AnchoredOffsetPopupConstructor = new (options?: { offset?: typeof MARKER_POPUP_OFFSET }) => MapLibrePopupCapability;

function createMarkerPopup(mod: MaplibreModule): MapLibrePopupCapability {
  return new (mod.Popup as unknown as AnchoredOffsetPopupConstructor)({ offset: MARKER_POPUP_OFFSET });
}

/** Sets popup content without MapLibre moving focus into an already open popup. */
function setPopupContent(popup: MapLibrePopupCapability, marker: CanonicalMapMarker): MapLibrePopupCapability {
  const options = popup.options;
  const focus = options?.focusAfterOpen;
  if (options) options.focusAfterOpen = false;
  try {
    if (marker.unsafeHtml) popup.setHTML(marker.unsafeHtml as string);
    else popup.setText(marker.label!);
  } finally {
    if (options) options.focusAfterOpen = focus;
  }
  return popup;
}

declare module './map-session-context.js' {
  interface MapServices { readonly markers: MapMarkerCollection; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'library' | 'model' | 'pointer'
  | 'view'>;

export class MapMarkerCollection {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  elementById(id: unknown): HTMLElement | undefined {
    const normalized = typeof id === 'string' ? id.trim() : '';
    return normalized ? this.instances.get(`id:${normalized}`)?.getElement?.() : undefined;
  }

  focusMarker(id: string): boolean {
    const element = this.elementById(id);
    if (!this.host.isConnected || !element?.isConnected) return false;
    element.focus({ preventScroll: true });
    return activeElementIn(this.host.shadowRoot) === element;
  }

  get markersTruncated(): boolean {
    const descriptor = getOwnDataDescriptor(this.host.markers, 'length');
    return typeof descriptor !== 'symbol' && typeof descriptor.value === 'number' && descriptor.value > MAX_MAP_MARKERS;
  }
  instances = new Map<string, MapLibreMarkerCapability>();
  labels = new Map<string, string | undefined>();
  #popupIds = new Map<string, string>();
  private readonly activationDetails = new WeakMap<
    HTMLElement,
    Omit<LyraMapMarkerActivationDetail, 'source'>
  >();
  /** The marker owning each activation element whose popup toggle this component gates. */
  readonly #markerByElement = new WeakMap<HTMLElement, MapLibreMarkerCapability>();
  /** One activation's outcome, consumed by the popup toggle that follows it in the same input. */
  readonly #toggleDecisions = new WeakMap<HTMLElement, MarkerToggleDecision>();
  #configuredPopups = new WeakSet<object>();
  #nextPopupId = 0;
  /** The canonical marker each live instance last rendered, keyed like `instances`. */
  private sources = new Map<string, CanonicalMapMarker>();

  /** Markers belong to the engine instance they were added to; a replacement engine re-adds them. */
  clear(): void {
    for (const marker of this.instances.values()) {
      try {
        const markerElement = marker.getElement?.();
        if (markerElement) this.activationDetails.delete(markerElement);
        marker.remove();
      } catch {
        // Best-effort: a marker of a peer that failed partway may not remove cleanly.
      }
    }
    this.instances.clear();
    this.labels.clear();
    this.#popupIds.clear();
    this.sources.clear();
  }

  // Re-awaiting the loader would open a window between the
  // `map` check and the marker mutations below where a disconnect (which
  // synchronously clears `map`) could resume into a torn-down map -- staying
  // synchronous closes that window by construction instead of re-checking
  // after the fact.
  apply(): void {
    const map = this.session.map;
    const mod = this.session.library;
    if (!map || !mod) return;
    const visible = new Set<string>();
    // An occurrence index (reset per render, per
    // coordinate) makes same-coordinate id-less markers distinct while
    // staying stable/consistent across re-renders as long as their relative
    // order in the accepted marker sequence doesn't change.
    const coordCounts = new Map<string, number>();
    const explicitIds = new Set<string>();
    for (const m of this.session.model.canonicalMarkers) {
      const lngLat = m.lngLat;
      const mapLngLat: [number, number] = [lngLat[0], lngLat[1]];
      let key: string;
      let id: string | undefined;
      if (m.id !== undefined) {
        id = m.id;
        if (explicitIds.has(id)) continue;
        explicitIds.add(id);
        key = `id:${id}`;
      } else {
        const coordKey = `${lngLat[0]},${lngLat[1]}`;
        const occurrence = coordCounts.get(coordKey) ?? 0;
        coordCounts.set(coordKey, occurrence + 1);
        key = `coordinate:${coordKey}#${occurrence}`;
      }
      visible.add(key);
      const existing = this.instances.get(key);
      const previous = this.sources.get(key);
      this.sources.set(key, m);
      const sameContent = previous !== undefined && previous.label === m.label &&
        Object.is(previous.unsafeHtml, m.unsafeHtml);
      if (existing && previous?.color === m.color && sameContent && previous.lngLat[0] === lngLat[0] &&
        previous.lngLat[1] === lngLat[1]) continue;
      if (!existing) {
        const marker = new mod.Marker({ color: 'currentColor' }).setLngLat(mapLngLat);
        if (m.unsafeHtml || m.label) {
          const popup = setPopupContent(createMarkerPopup(mod), m);
          marker.setPopup(popup);
          this.#configurePopupSemantics(key, marker, popup);
        }
        marker.addTo(map);
        this.#gatePopupToggle(marker);
        this.instances.set(key, marker);
      } else {
        existing.setLngLat(mapLngLat);
        const popup = existing.getPopup();
        if (!m.unsafeHtml && !m.label) {
          if (popup) existing.setPopup(undefined);
        } else if (!popup) {
          const nextPopup = setPopupContent(createMarkerPopup(mod), m);
          existing.setPopup(nextPopup);
          this.#configurePopupSemantics(key, existing, nextPopup);
        } else if (!sameContent) {
          setPopupContent(popup, m);
        }
      }
      const markerLabel = m.label?.trim() || markerPopupText(this.host, m.unsafeHtml);
      this.labels.set(key, markerLabel || undefined);
      const markerElement = (this.instances.get(key) as { getElement?: () => HTMLElement } | undefined)
        ?.getElement?.();
      if (markerElement) {
        markerElement.part.add('marker');
        // The peer SVG inherits the marker's themed color unless its own paint was supplied.
        const paint = m.color === undefined ? '' : sanitizeCssColor(m.color) ?? MAPLIBRE_DEFAULT_MARKER_COLOR;
        markerElement.style.setProperty('--_marker-color', paint);
        if (id !== undefined && typeof this.host.selectedMarkerId === 'string' && id === this.host.selectedMarkerId.trim()) {
          markerElement.setAttribute('aria-current', 'location');
        }
        const currentMarker = this.instances.get(key);
        this.configureMarkerInteraction(markerElement, {
          id,
          lngLat,
          marker: m as LyraMapMarker,
        }, markerLabel);
        const popup = currentMarker?.getPopup();
        if (popup && currentMarker) {
          this.#configurePopupSemantics(key, currentMarker, popup);
          this.syncPopupSemantics(key, currentMarker, popup);
        } else {
          markerElement.removeAttribute('aria-controls');
          markerElement.removeAttribute('aria-expanded');
          markerElement.removeAttribute('aria-haspopup');
        }
      }
    }
    for (const [key, marker] of this.instances) {
      if (!visible.has(key)) {
        const markerElement = marker.getElement?.();
        if (markerElement) this.activationDetails.delete(markerElement);
        marker.remove();
        this.instances.delete(key);
        this.labels.delete(key);
        this.#popupIds.delete(key);
        this.sources.delete(key);
      }
    }
  }

  readonly #configuredMarkerElements = new WeakSet<HTMLElement>();

  private configureMarkerInteraction(
    markerElement: HTMLElement,
    activation: Omit<LyraMapMarkerActivationDetail, 'source'>,
    markerLabel = activation.marker.label?.trim() || markerPopupText(this.host, activation.marker.unsafeHtml),
  ): void {
    const { view } = this.session;
    this.activationDetails.set(markerElement, activation);
    markerElement.setAttribute('role', 'button');
    markerElement.tabIndex = 0;
    markerElement.setAttribute('aria-label', markerLabel || view.localize('mapMarker'));
    markerElement.setAttribute('lang', view.effectiveLocale);
    if (this.#configuredMarkerElements.has(markerElement)) return;
    this.#configuredMarkerElements.add(markerElement);
    markerElement.addEventListener('click', (event) => {
      this.#toggleDecisions.delete(markerElement);
      // A click canceled before activation leaves the peer's own toggle untouched.
      if (event.defaultPrevented) return;
      // The peer toggles the popup from this same click once it reaches the map container; the
      // gated toggle consumes the decision there. A disabled or inert map delivers no activation
      // and must not toggle the popup either.
      const decision = this.#emitMarkerActivation(markerElement, 'pointer');
      this.#toggleDecisions.set(markerElement, decision ?? { open: false, focusBefore: null });
    });
    markerElement.addEventListener('keydown', (event) => {
      if (
        (event.key !== ' ' && event.key !== 'Enter') ||
        event.repeat || event.isComposing || event.keyCode === 229 ||
        event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      ) return;
      // Activation owns the keyboard popup toggle. Canceling the keydown suppresses Space's page
      // scroll and the peer's own keypress toggle (propagation is preserved), so the popup toggles
      // exactly once, synchronously, after the activation event has been dispatched.
      event.preventDefault();
      this.#toggleDecisions.delete(markerElement);
      const decision = this.#emitMarkerActivation(markerElement, 'keyboard');
      const marker = this.#markerByElement.get(markerElement);
      if (!decision || !marker?.togglePopup) return;
      this.#toggleDecisions.set(markerElement, decision);
      marker.togglePopup();
      this.#toggleDecisions.delete(markerElement);
    }, { capture: true });
    // An engine that still delivers keypress after a canceled keydown must not toggle a second time.
    markerElement.addEventListener('keypress', (event) => {
      if ((event.key === ' ' || event.key === 'Enter') && this.#markerByElement.has(markerElement)) {
        event.stopImmediatePropagation();
      }
    }, { capture: true });
  }

  /**
   * Routes the peer's own popup toggle (its map-click handler) through the activation outcome:
   * a canceled activation neither opens nor closes the popup, and an activation whose listener
   * moved focus elsewhere opens the popup without the peer pulling focus into it.
   */
  #gatePopupToggle(marker: MapLibreMarkerCapability): void {
    const element = marker.getElement?.();
    const toggle = marker.togglePopup;
    if (!element || typeof toggle !== 'function') return;
    this.#markerByElement.set(element, marker);
    marker.togglePopup = () => {
      const decision = this.#toggleDecisions.get(element);
      this.#toggleDecisions.delete(element);
      if ((decision && !decision.open) || !this.host.isConnected || this.session.pointer.blocked()) return marker;
      const popup = marker.getPopup();
      // A trusted click can run the listener's queued render and focus work before the
      // map container receives the bubbling click and opens the popup.
      const focusMoved = decision && deepActiveElementIn(this.host.ownerDocument) !== decision.focusBefore;
      const options = focusMoved && popup && !popup.isOpen?.() ? popup.options : undefined;
      if (!options) return toggle.call(marker);
      const focusAfterOpen = options.focusAfterOpen;
      options.focusAfterOpen = false;
      try {
        return toggle.call(marker);
      } finally {
        options.focusAfterOpen = focusAfterOpen;
      }
    };
  }

  #emitMarkerActivation(
    markerElement: HTMLElement,
    source: LyraMapMarkerActivationSource,
  ): MarkerToggleDecision | undefined {
    if (!this.host.isConnected || this.session.pointer.blocked()) return undefined;
    const activation = this.activationDetails.get(markerElement);
    if (!activation) return undefined;
    const before = deepActiveElementIn(this.host.ownerDocument);
    const event = this.session.view.emit('lr-map-marker-activate', { ...activation, source }, { cancelable: true });
    return { open: !event.defaultPrevented, focusBefore: before };
  }

  get effectiveMapLabel(): string {
    return hostAriaLabel(this.host) ?? normalizeLabel(this.host.label) ?? (this.host.label === '' ? '' : this.session.view.localize('map'));
  }

  private popupId(key: string): string {
    let id = this.#popupIds.get(key);
    if (!id) {
      id = `map-popup-${this.session.connection}-${++this.#nextPopupId}`;
      this.#popupIds.set(key, id);
    }
    return id;
  }

  #configurePopupSemantics(
    key: string,
    marker: MapLibreMarkerCapability,
    popup: MapLibrePopupCapability,
  ): void {
    if (!popup || typeof popup !== 'object' || this.#configuredPopups.has(popup)) return;
    this.#configuredPopups.add(popup);
    popup.on?.('open', () => this.syncPopupSemantics(key, marker, popup));
    popup.on?.('close', () => {
      marker.getElement?.()?.setAttribute('aria-expanded', 'false');
    });
  }

  syncPopupSemantics(
    key: string,
    marker: MapLibreMarkerCapability,
    popup: MapLibrePopupCapability,
  ): void {
    const { view } = this.session;
    const markerElement = marker?.getElement?.() as HTMLElement | undefined;
    if (!markerElement) return;
    const id = this.popupId(key);
    markerElement.setAttribute('aria-controls', id);
    markerElement.setAttribute('aria-haspopup', 'dialog');
    markerElement.setAttribute('aria-expanded', popup?.isOpen?.() ? 'true' : 'false');
    const popupElement = popup?.getElement?.() as HTMLElement | undefined;
    if (!popupElement) return;
    markerElement.part.add('marker');
    popupElement.part.add('popup');
    popupElement.id = id;
    popupElement.setAttribute('role', 'dialog');
    popupElement.setAttribute('lang', view.effectiveLocale);
    popupElement.setAttribute(
      'aria-label',
      this.labels.get(key) || this.effectiveMapLabel,
    );
    const popupContent = popupElement.querySelector('.maplibregl-popup-content');
    if (popupContent) popupContent.part.add('popup-content');
    const closeButton = popupElement.querySelector('.maplibregl-popup-close-button');
    if (closeButton) closeButton.part.add('popup-close-button');
    const markerLabel = this.labels.get(key);
    closeButton?.setAttribute('aria-label', markerLabel
      ? view.localize('mapCloseWithLabel', undefined, { label: markerLabel })
      : view.localize('close'));
  }
}
