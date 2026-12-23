import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { getOwnDataDescriptor } from '../../../internal/data-descriptors.js';
import type { MapLibreMarkerCapability, MapLibrePopupCapability } from './map-loader.js';
import { activeElementIn } from '../../../internal/active-element.js';
import { MAX_MAP_MARKERS, type CanonicalMapMarker } from './map-marker-projection.js';
import type { MapMarkerRuntime } from './map-marker-runtime.js';
import type { LyraMapMarkerActivationDetail } from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';

type MarkerRuntimeModule = typeof import('./map-marker-runtime.js');
let markerRuntimeModule: MarkerRuntimeModule | undefined;
let markerRuntimePromise: Promise<MarkerRuntimeModule | undefined> | undefined;

declare module './map-session-context.js' {
  interface MapServices { readonly markers: MapMarkerCollection; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'library' | 'model' | 'pointer'
  | 'trackUiLoad' | 'view'>;

export class MapMarkerCollection {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  private runtime?: MapMarkerRuntime;
  instances = new Map<string, MapLibreMarkerCapability>();
  labels = new Map<string, string | undefined>();
  readonly popupIds = new Map<string, string>();
  readonly activationDetails = new WeakMap<
    HTMLElement,
    Omit<LyraMapMarkerActivationDetail, 'source'>
  >();
  readonly sources = new Map<string, CanonicalMapMarker>();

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

  get effectiveMapLabel(): string {
    return hostAriaLabel(this.host) ?? normalizeLabel(this.host.label) ?? (this.host.label === '' ? '' : this.session.view.localize('map'));
  }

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
    this.popupIds.clear();
    this.sources.clear();
  }

  #loadRuntime(): Promise<MarkerRuntimeModule | undefined> {
    if (markerRuntimeModule) return Promise.resolve(markerRuntimeModule);
    if (!markerRuntimePromise) {
      markerRuntimePromise = import('./map-marker-runtime.js').then(
        loaded => { markerRuntimeModule = loaded; return loaded; },
        () => { markerRuntimePromise = undefined; return undefined; },
      );
    }
    return markerRuntimePromise;
  }

  apply(): void {
    const map = this.session.map;
    const mod = this.session.library;
    if (!map || !mod) return;
    if (this.instances.size === 0 && this.session.model.canonicalMarkers.length === 0) return;
    if (markerRuntimeModule) {
      (this.runtime ??= new markerRuntimeModule.MapMarkerRuntime(this, this.session, this.host)).apply();
      return;
    }
    const connection = this.session.connection;
    const load = this.#loadRuntime().then(loaded => {
      if (!loaded || !this.host.isConnected || this.session.map !== map || this.session.connection !== connection) return;
      (this.runtime ??= new loaded.MapMarkerRuntime(this, this.session, this.host)).apply();
    });
    this.session.trackUiLoad(load);
  }

  syncPopupSemantics(
    key: string,
    marker: MapLibreMarkerCapability,
    popup: MapLibrePopupCapability,
  ): void {
    this.runtime?.syncPopupSemantics(key, marker, popup);
  }

  syncSemantics(): void {
    if (this.instances.size === 0) return;
    if (this.runtime) { this.runtime.syncSemantics(); return; }
    if (markerRuntimeModule) {
      (this.runtime = new markerRuntimeModule.MapMarkerRuntime(this, this.session, this.host)).syncSemantics();
      return;
    }
    const load = this.#loadRuntime().then(loaded => {
      if (loaded && this.host.isConnected && this.instances.size > 0) {
        (this.runtime ??= new loaded.MapMarkerRuntime(this, this.session, this.host)).syncSemantics();
      }
    });
    this.session.trackUiLoad(load);
  }
}
