import { adoptStyles } from '../../../internal/adopted-styles.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import type { MapLibreMarkerCapability, MapLibrePopupCapability, MaplibreModule } from './map-loader.js';
import type { CanonicalMapMarker } from './map-marker-projection.js';
import type { LyraMapMarker, LyraMapMarkerActivationSource, LyraMapMarkerActivationDetail } from './map-types.js';
import { mapMarkerRuntimeStyles } from './map-marker-runtime.styles.js';
import type { MapHost, MapServices } from './map-session-context.js';

interface MapMarkerCollectionOwner {
  readonly instances: Map<string, MapLibreMarkerCapability>;
  readonly labels: Map<string, string | undefined>;
  readonly popupIds: Map<string, string>;
  readonly activationDetails: WeakMap<HTMLElement, Omit<LyraMapMarkerActivationDetail, 'source'>>;
  readonly sources: Map<string, CanonicalMapMarker>;
  readonly effectiveMapLabel: string;
}

const MAPLIBRE_DEFAULT_MARKER_COLOR = '#3fb1ce';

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

interface MarkerToggleDecision {
  readonly open: boolean;
  readonly focusBefore: Element | null;
}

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

type AnchoredOffsetPopupConstructor = new (options?: { offset?: typeof MARKER_POPUP_OFFSET }) => MapLibrePopupCapability;

function createMarkerPopup(mod: MaplibreModule): MapLibrePopupCapability {
  return new (mod.Popup as unknown as AnchoredOffsetPopupConstructor)({ offset: MARKER_POPUP_OFFSET });
}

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

type MarkerSession = Pick<MapServices, 'connection' | 'map' | 'library' | 'model' | 'pointer' | 'view'>;

export class MapMarkerRuntime {
  readonly #markerByElement = new WeakMap<HTMLElement, MapLibreMarkerCapability>();
  readonly #toggleDecisions = new WeakMap<HTMLElement, MarkerToggleDecision>();
  readonly #configuredPopups = new WeakSet<object>();
  readonly #configuredMarkerElements = new WeakSet<HTMLElement>();
  #nextPopupId = 0;

  constructor(
    private readonly owner: MapMarkerCollectionOwner,
    private readonly session: MarkerSession,
    private readonly host: MapHost,
  ) {}

  apply(): void {
    if (this.host.shadowRoot) adoptStyles(this.host.shadowRoot, mapMarkerRuntimeStyles.cssText);
    const map = this.session.map;
    const mod = this.session.library;
    if (!map || !mod) return;
    const owner = this.owner;
    const visible = new Set<string>();
    const coordCounts = new Map<string, number>();
    const selectedId = typeof this.host.selectedMarkerId === 'string' ? this.host.selectedMarkerId.trim() : '';
    const { view } = this.session;
    let defaultLabel: string | undefined;
    const effectiveLocale = view.effectiveLocale;
    for (const m of this.session.model.canonicalMarkers) {
      const lngLat = m.lngLat;
      const mapLngLat: [number, number] = [lngLat[0], lngLat[1]];
      let key: string;
      let id: string | undefined;
      if (m.id !== undefined) {
        id = m.id;
        key = `id:${id}`;
        if (visible.has(key)) continue;
      } else {
        const coordKey = `${lngLat[0]},${lngLat[1]}`;
        const occurrence = coordCounts.get(coordKey) ?? 0;
        coordCounts.set(coordKey, occurrence + 1);
        key = `coordinate:${coordKey}#${occurrence}`;
      }
      visible.add(key);
      const existing = owner.instances.get(key);
      const previous = owner.sources.get(key);
      owner.sources.set(key, m);
      const sameContent = previous !== undefined && previous.label === m.label &&
        Object.is(previous.unsafeHtml, m.unsafeHtml);
      if (existing && previous?.color === m.color && sameContent) {
        if (previous.lngLat[0] === lngLat[0] && previous.lngLat[1] === lngLat[1]) continue;
        // Only the position changed: the element, its name and its popup already show the rest.
        const element = existing.getElement?.();
        if (element) {
          existing.setLngLat(mapLngLat);
          owner.activationDetails.set(element, { id, lngLat, marker: m as LyraMapMarker });
          continue;
        }
      }
      let currentMarker: MapLibreMarkerCapability;
      if (!existing) {
        currentMarker = new mod.Marker({ color: 'currentColor' }).setLngLat(mapLngLat);
        if (m.unsafeHtml || m.label) {
          const popup = setPopupContent(createMarkerPopup(mod), m);
          currentMarker.setPopup(popup);
          this.#configurePopupSemantics(key, currentMarker, popup);
        }
        currentMarker.addTo(map);
        this.#gatePopupToggle(currentMarker);
        owner.instances.set(key, currentMarker);
      } else {
        currentMarker = existing;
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
      owner.labels.set(key, markerLabel || undefined);
      const markerElement = currentMarker.getElement?.();
      if (markerElement) {
        markerElement.part.add('marker');
        const paint = m.color === undefined ? '' : sanitizeCssColor(m.color) ?? MAPLIBRE_DEFAULT_MARKER_COLOR;
        if (markerElement.style.getPropertyValue('--_marker-color') !== paint) {
          markerElement.style.setProperty('--_marker-color', paint);
        }
        if (id !== undefined && selectedId && id === selectedId) {
          markerElement.setAttribute('aria-current', 'location');
        }
        this.configureMarkerInteraction(markerElement, {
          id,
          lngLat,
          marker: m as LyraMapMarker,
        }, markerLabel, markerLabel ? undefined : (defaultLabel ??= view.localize('mapMarker')), effectiveLocale);
        const popup = currentMarker.getPopup();
        if (popup) {
          this.#configurePopupSemantics(key, currentMarker, popup);
          this.syncPopupSemantics(key, currentMarker, popup);
        } else {
          markerElement.removeAttribute('aria-controls');
          markerElement.removeAttribute('aria-expanded');
          markerElement.removeAttribute('aria-haspopup');
        }
      }
    }
    for (const [key, marker] of owner.instances) {
      if (!visible.has(key)) {
        const markerElement = marker.getElement?.();
        if (markerElement) owner.activationDetails.delete(markerElement);
        marker.remove();
        owner.instances.delete(key);
        owner.labels.delete(key);
        owner.popupIds.delete(key);
        owner.sources.delete(key);
      }
    }
  }

  configureMarkerInteraction(
    markerElement: HTMLElement,
    activation: Omit<LyraMapMarkerActivationDetail, 'source'>,
    markerLabel?: string,
    defaultLabel?: string,
    effectiveLocale?: string,
  ): void {
    const resolvedLabel = markerLabel ?? (activation.marker.label?.trim() || markerPopupText(this.host, activation.marker.unsafeHtml));
    this.owner.activationDetails.set(markerElement, activation);
    markerElement.setAttribute('role', 'button');
    markerElement.tabIndex = 0;
    markerElement.setAttribute('aria-label', resolvedLabel || defaultLabel || this.session.view.localize('mapMarker'));
    markerElement.setAttribute('lang', effectiveLocale ?? this.session.view.effectiveLocale);
    if (this.#configuredMarkerElements.has(markerElement)) return;
    this.#configuredMarkerElements.add(markerElement);
    markerElement.addEventListener('click', (event) => {
      this.#toggleDecisions.delete(markerElement);
      if (event.defaultPrevented) return;
      const decision = this.#emitMarkerActivation(markerElement, 'pointer');
      this.#toggleDecisions.set(markerElement, decision ?? { open: false, focusBefore: null });
    });
    markerElement.addEventListener('keydown', (event) => {
      if (
        (event.key !== ' ' && event.key !== 'Enter') ||
        event.repeat || event.isComposing || event.keyCode === 229 ||
        event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      ) return;
      event.preventDefault();
      this.#toggleDecisions.delete(markerElement);
      const decision = this.#emitMarkerActivation(markerElement, 'keyboard');
      const marker = this.#markerByElement.get(markerElement);
      if (!decision || !marker?.togglePopup) return;
      this.#toggleDecisions.set(markerElement, decision);
      marker.togglePopup();
      this.#toggleDecisions.delete(markerElement);
    }, { capture: true });
    markerElement.addEventListener('keypress', (event) => {
      if ((event.key === ' ' || event.key === 'Enter') && this.#markerByElement.has(markerElement)) {
        event.stopImmediatePropagation();
      }
    }, { capture: true });
  }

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
      const focusMoved = decision && activeFocusFromHost(this.host) !== decision.focusBefore;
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
    const activation = this.owner.activationDetails.get(markerElement);
    if (!activation) return undefined;
    const before = activeFocusFromHost(this.host);
    const event = this.session.view.emit('lr-map-marker-activate', { ...activation, source }, { cancelable: true });
    return { open: !event.defaultPrevented, focusBefore: before };
  }

  #popupId(key: string): string {
    let id = this.owner.popupIds.get(key);
    if (!id) {
      id = `map-popup-${this.session.connection}-${++this.#nextPopupId}`;
      this.owner.popupIds.set(key, id);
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
    const id = this.#popupId(key);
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
      this.owner.labels.get(key) || this.owner.effectiveMapLabel,
    );
    const popupContent = popupElement.querySelector('.maplibregl-popup-content');
    if (popupContent) popupContent.part.add('popup-content');
    const closeButton = popupElement.querySelector('.maplibregl-popup-close-button');
    if (closeButton) closeButton.part.add('popup-close-button');
    const markerLabel = this.owner.labels.get(key);
    closeButton?.setAttribute('aria-label', markerLabel
      ? view.localize('mapCloseWithLabel', undefined, { label: markerLabel })
      : view.localize('close'));
  }

  syncSemantics(): void {
    if (this.host.shadowRoot) adoptStyles(this.host.shadowRoot, mapMarkerRuntimeStyles.cssText);
    const { view } = this.session;
    for (const [key, marker] of this.owner.instances) {
      const markerElement = marker.getElement?.() as HTMLElement | undefined;
      if (!markerElement) continue;
      markerElement.part.add('marker');
      markerElement.setAttribute('role', 'button');
      markerElement.tabIndex = 0;
      markerElement.setAttribute(
        'aria-label',
        this.owner.labels.get(key) || view.localize('mapMarker'),
      );
      markerElement.setAttribute('lang', view.effectiveLocale);
      const popup = marker.getPopup?.();
      if (popup) this.syncPopupSemantics(key, marker, popup);
      else {
        markerElement.removeAttribute('aria-controls');
        markerElement.removeAttribute('aria-expanded');
        markerElement.removeAttribute('aria-haspopup');
      }
    }
  }
}
