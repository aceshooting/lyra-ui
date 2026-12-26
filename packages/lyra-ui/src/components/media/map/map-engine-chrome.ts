import { isElementNode } from '../../../internal/dom-guards.js';
import { syncMapControlRows } from './map-control-chrome.js';
import type { MapHost, MapServices } from './map-session-context.js';

const PEER_CHROME_PARTS: ReadonlyArray<readonly [string, string]> = [
  ['.maplibregl-marker', 'marker'],
  ['.maplibregl-popup', 'popup'],
  ['.maplibregl-popup-content', 'popup-content'],
  ['.maplibregl-popup-close-button', 'popup-close-button'],
  ['.maplibregl-control-container', 'controls'],
  ['.map-control-row-top', 'controls-top'],
  ['.map-control-row-bottom', 'controls-bottom'],
  ['.maplibregl-ctrl-top-left', 'controls-top-left'],
  ['.maplibregl-ctrl-top-right', 'controls-top-right'],
  ['.maplibregl-ctrl-bottom-left', 'controls-bottom-left'],
  ['.maplibregl-ctrl-bottom-right', 'controls-bottom-right'],
  ['.maplibregl-ctrl-attrib', 'attribution'],
  ['.maplibregl-ctrl-attrib a', 'attribution-link'],
  ['.maplibregl-ctrl-attrib-button', 'attribution-toggle'],
  ['.maplibregl-ctrl-attrib-inner', 'attribution-content'],
  ['.maplibregl-ctrl-group:has(.maplibregl-ctrl-zoom-in, .maplibregl-ctrl-compass)', 'navigation'],
  ['.maplibregl-ctrl-zoom-in', 'zoom-in'],
  ['.maplibregl-ctrl-zoom-out', 'zoom-out'],
  ['.maplibregl-ctrl-compass', 'compass'],
  ['.maplibregl-ctrl-scale', 'scale'],
  ['.maplibregl-ctrl:has(.maplibregl-ctrl-geolocate)', 'geolocate-control'],
  ['.maplibregl-ctrl-geolocate', 'geolocate'],
  ['.maplibregl-ctrl-zoom-in .maplibregl-ctrl-icon', 'zoom-in-icon'],
  ['.maplibregl-ctrl-zoom-out .maplibregl-ctrl-icon', 'zoom-out-icon'],
  ['.maplibregl-ctrl-compass .maplibregl-ctrl-icon', 'compass-icon'],
  ['.maplibregl-ctrl-geolocate .maplibregl-ctrl-icon', 'geolocate-icon'],
  ['.map-scene-globe-control', 'globe-control'],
  ['.map-scene-globe-control button', 'globe-button'],
  ['.map-scene-globe-control .map-scene-control-icon', 'globe-icon'],
  ['.map-scene-terrain-control', 'terrain-control'],
  ['.map-scene-terrain-control button', 'terrain-button'],
  ['.map-scene-terrain-control .map-scene-control-icon', 'terrain-icon'],
];

const PEER_CHROME_SELECTOR = PEER_CHROME_PARTS.map(([selector]) => selector).join(', ');

/** Rendered credit visibility: a compact peer shows credits only with compact-show, and a details
 *  root additionally only while open (native drag minimization removes compact-show alone). */
function attributionExpanded(element: Element): boolean {
  const shown = !element.classList.contains('maplibregl-compact') || element.classList.contains('maplibregl-compact-show');
  return element.localName === 'details' ? shown && element.hasAttribute('open') : shown;
}

declare module './map-session-context.js' {
  interface MapServices { readonly chrome: MapEngineChrome; }
}

type Session = Pick<MapServices, 'map' | 'anchors' | 'controls' | 'legend' | 'markers' | 'pointer'
  | 'view'>;

export class MapEngineChrome {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  /** Whether a non-camera update is pending, so `syncMapSemantics()` has work to do. */
  semanticsStale = true;
  markerSemanticsStale = true;
  #peerChromeObserver?: MutationObserver;
  #observedPeerContainer?: HTMLElement;

  stopObservingPeerChrome(): void {
    const pending = this.#peerControlsResizeFrame;
    this.#peerControlsResizeFrame = undefined;
    if (pending) pending.view.cancelAnimationFrame(pending.handle);
    this.#peerControlsResizeObserver?.disconnect();
    this.#peerControlsResizeObserver = undefined;
    this.#peerChromeObserver?.disconnect();
    this.#peerChromeObserver = undefined;
    this.#observedPeerContainer = undefined;
  }

  #peerControlsResizeObserver?: ResizeObserver;
  #peerControlsResizeFrame?: { view: Window; handle: number };

  #schedulePeerControlInsets(observer: ResizeObserver | undefined, container: HTMLElement): void {
    if (
      this.#peerControlsResizeObserver !== observer ||
      this.#observedPeerContainer !== container ||
      this.session.view.containerEl !== container ||
      !this.host.isConnected ||
      this.#peerControlsResizeFrame
    ) return;
    const view = container.ownerDocument.defaultView;
    if (!view) return;
    // Updating the legend from a deeper corner observer would resize a shallower observed
    // surface during the same delivery. Measure after that delivery has finished instead.
    const pending = { view, handle: 0 };
    this.#peerControlsResizeFrame = pending;
    pending.handle = view.requestAnimationFrame(() => {
      if (this.#peerControlsResizeFrame !== pending) return;
      this.#peerControlsResizeFrame = undefined;
      if (
        this.#peerControlsResizeObserver !== observer ||
        this.#observedPeerContainer !== container ||
        this.session.view.containerEl !== container ||
        container.ownerDocument.defaultView !== view ||
        !this.host.isConnected
      ) return;
      this.measurePeerControlInsets(container);
    });
  }

  private measurePeerControlInsets(container: HTMLElement): void {
    if (!this.host.isConnected || this.session.view.containerEl !== container) return;
    // Phase 1: Pure read phase — collect all scale widths, edge heights, and corner heights before
    // any CSSOM write invalidates layout.
    const scaleWrites: Array<readonly [HTMLElement, string]> = [];
    for (const scale of container.querySelectorAll<HTMLElement>('.maplibregl-ctrl-scale')) {
      // The native distance width belongs to the ruler; a wider localized label can own its
      // background without stretching that geographic measurement.
      const width = scale.style.width;
      if (width && scale.style.getPropertyValue('--_lr-map-scale-width') !== width) {
        scaleWrites.push([scale, width]);
      }
    }
    const base = container.parentElement;
    const baseWrites: Array<readonly [string, string]> = [];
    if (base) {
      for (const edge of ['top', 'bottom'] as const) {
        // These CSS insets need layout pixels, including when an ancestor scales the map.
        const height = Math.max(0, ...[...container.querySelectorAll<HTMLElement>(
          `.maplibregl-ctrl-${edge}-left, .maplibregl-ctrl-${edge}-right`,
        )].map((corner) => corner.offsetHeight));
        const name = `--_lr-map-controls-${edge}`;
        const value = `${height}px`;
        if (base.style.getPropertyValue(name) !== value) baseWrites.push([name, value]);
        // Per corner as well, for legendClearance = 'corner'. Both corners of a row stretch to the
        // taller one, so a corner's own extent is the margin-box span of its rendered controls.
        for (const side of ['left', 'right'] as const) {
          const corner = container.querySelector<HTMLElement>(`.maplibregl-ctrl-${edge}-${side}`);
          const cornerName = `--_lr-map-controls-${edge}-${side}`;
          const cornerValue = `${corner ? this.#cornerContentHeight(corner) : 0}px`;
          if (base.style.getPropertyValue(cornerName) !== cornerValue) baseWrites.push([cornerName, cornerValue]);
        }
      }
    }
    // Phase 2: Pure write phase — apply all changed CSS custom properties without interleaved reads.
    for (const [scale, width] of scaleWrites) scale.style.setProperty('--_lr-map-scale-width', width);
    if (base) {
      for (const [name, value] of baseWrites) base.style.setProperty(name, value);
    }
  }

  /** The layout-pixel span of a control corner's rendered children, margins included. Its own
   * inset padding is left out; the legend's corner clearance adds that token in CSS, because a
   * padding change on a stretched corner resizes nothing an observer could see. */
  #cornerContentHeight(corner: HTMLElement): number {
    const view = corner.ownerDocument.defaultView;
    let start = Infinity, end = -Infinity;
    for (const node of corner.children) {
      // offsetParent also skips undisplayed controls; an SVG child has none. Realm-safe, unlike instanceof.
      const child = node as HTMLElement;
      if (!view || child.offsetParent !== corner) continue;
      const style = view.getComputedStyle(child);
      start = Math.min(start, child.offsetTop - (Number.parseFloat(style.marginTop) || 0));
      end = Math.max(end, child.offsetTop + child.offsetHeight + (Number.parseFloat(style.marginBottom) || 0));
    }
    return end > start ? Math.round(end - start) : 0;
  }

  /** Projects stable Lyra parts onto peer-owned nodes without erasing existing part tokens. */
  syncPeerChromeParts(root: ParentNode = this.session.view.containerEl ?? this.session.view.renderRoot): void {
    const { controls } = this.session;
    const elements = root.childElementCount ? [...root.querySelectorAll(PEER_CHROME_SELECTOR)] : [];
    if (isElementNode(root)) elements.unshift(root);
    for (const element of elements) {
      if (element.classList.contains('maplibregl-marker')) {
        element.part.add('marker');
        continue;
      }
      for (const [selector, part] of PEER_CHROME_PARTS) {
        if (!element.matches(selector)) continue;
        element.part.add(part);
        if (part.endsWith('-icon')) element.setAttribute('aria-hidden', 'true');
        if (part === 'geolocate') {
          for (const [state, statePart] of [
            ['waiting', 'geolocate-waiting'], ['active', 'geolocate-active'],
            ['background', 'geolocate-background'], ['error', 'geolocate-error'],
          ] as const) {
            const present = state === 'error'
              ? element.classList.contains('maplibregl-ctrl-geolocate-active-error') || element.classList.contains('maplibregl-ctrl-geolocate-background-error')
              : element.classList.contains(`maplibregl-ctrl-geolocate-${state}`);
            element.part.toggle(statePart, present);
          }
        }
        if (part === 'attribution' || part === 'attribution-toggle' || part === 'attribution-content') {
          const attribution = element.closest('.maplibregl-ctrl-attrib');
          element.part.toggle('attribution-expanded', !!attribution && attributionExpanded(attribution));
        }
        if (part === 'scale') {
          const text = element.textContent;
          const units = [...controls.scaleLabels.keys()].sort((a, b) => b.length - a.length);
          const unit = units.find(value => text.endsWith(` ${value}`) || text.endsWith(`\u00a0${value}`));
          if (unit) {
            const key = controls.scaleLabels.get(unit)!;
            const translated = controls.scaleUnits()[key]; controls.scaleLabels.set(translated, key);
            const next = text.slice(0, -unit.length) + translated;
            if (next !== text) element.textContent = next;
          }
        }
        const label = part === 'attribution-toggle' ? this.session.view.localize('mapToggleAttribution')
          : part === 'zoom-in' ? this.session.view.localize('zoomIn')
          : part === 'zoom-out' ? this.session.view.localize('zoomOut')
          : part === 'compass' ? this.session.view.localize('mapResetNorth')
          : part === 'geolocate' ? this.session.view.localize((element as HTMLButtonElement).disabled ? 'mapGeolocateUnavailable' : 'mapGeolocateFindLocation') : undefined;
        if (label !== undefined) {
          if (element.getAttribute('aria-label') !== label) element.setAttribute('aria-label', label);
          if (element.getAttribute('title') !== label) element.setAttribute('title', label);
        }
      }
    }
  }

  /** The exact owned attribution root and its last reported credit visibility. */
  attributionState?: { readonly root: HTMLElement; expanded: boolean };

  /** Installation and the first seeded compact layout set a silent baseline for later transitions. */
  syncAttributionState(): void {
    const { controls, view } = this.session;
    const root = controls.controlLifecycle?.ownedRoot('attribution');
    const container = view.containerEl;
    if (!root || !container || !this.host.isConnected || !container.contains(root)) { this.attributionState = undefined; return; }
    const seeded = controls.controlLifecycle?.applyAttributionSeed();
    const expanded = attributionExpanded(root);
    const previous = this.attributionState;
    if (seeded || previous?.root !== root) { this.attributionState = { root, expanded }; return; }
    if (previous.expanded === expanded) return;
    previous.expanded = expanded;
    view.emit('lr-map-attribution-toggle', { expanded });
  }

  #syncPeerAttributionExpansion(container: HTMLElement): void {
    for (const controls of container.querySelectorAll('.maplibregl-control-container')) {
      const expanded = [...controls.querySelectorAll('.maplibregl-ctrl-attrib')].some(attributionExpanded);
      for (const node of [controls, ...controls.querySelectorAll(
        '.map-control-row, .maplibregl-ctrl-top-left, .maplibregl-ctrl-top-right, .maplibregl-ctrl-bottom-left, .maplibregl-ctrl-bottom-right',
      )]) node.part.toggle('controls-attribution-expanded', expanded);
    }
  }

  observePeerChrome(): void {
    const host = this.host;
    const { view } = this.session;
    const container = view.containerEl;
    if (!container) return;
    syncMapControlRows(container, () => host.isConnected && view.containerEl === container);
    if (!host.isConnected || view.containerEl !== container) return;
    this.syncPeerChromeParts(container);
    this.#syncPeerAttributionExpansion(container);
    if (this.#observedPeerContainer === container && this.#peerChromeObserver) return;
    this.stopObservingPeerChrome();
    const MutationObserverCtor = container.ownerDocument.defaultView?.MutationObserver;
    if (!MutationObserverCtor) return;
    this.#observedPeerContainer = container;
    const ResizeObserverCtor = container.ownerDocument.defaultView?.ResizeObserver;
    if (ResizeObserverCtor) {
      const observer = new ResizeObserverCtor(() => this.#schedulePeerControlInsets(observer, container));
      this.#peerControlsResizeObserver = observer;
      // The border box, so a corner inset token that only changes padding is measured too.
      for (const corner of container.querySelectorAll<HTMLElement>(
        '.maplibregl-ctrl-top-left, .maplibregl-ctrl-top-right, .maplibregl-ctrl-bottom-left, .maplibregl-ctrl-bottom-right',
      )) this.#peerControlsResizeObserver.observe(corner, { box: 'border-box' });
    }
    this.measurePeerControlInsets(container);
    const observer = new MutationObserverCtor((records) => {
      if (!host.isConnected || view.containerEl !== container || this.#peerChromeObserver !== observer) return;
      const roots = new Set<Element>();
      let elementsChanged = false;
      let attributionChanged = false;
      for (const record of records) {
        if (!container.contains(record.target)) continue;
        if (record.type === 'attributes' && isElementNode(record.target)) {
          if (record.attributeName === 'class' && !record.target.matches('.maplibregl-ctrl-geolocate, .maplibregl-ctrl-attrib')) continue;
          roots.add(record.target);
          if (record.target.matches('.maplibregl-ctrl-attrib')) attributionChanged = true;
        }
        if (record.type === 'characterData') roots.add(record.target.parentElement!);
        if (record.type === 'childList' && isElementNode(record.target) && record.target.matches('.maplibregl-ctrl-scale')) roots.add(record.target);
        for (const node of record.removedNodes) {
          if (node.nodeType === 1 && !(node as Element).classList.contains('maplibregl-marker')) elementsChanged = true;
        }
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1 || !container.contains(node)) continue;
          const element = node as Element;
          if (element.classList.contains('maplibregl-marker')) {
            if (!element.part.contains('marker')) element.part.add('marker');
            continue;
          }
          elementsChanged = true;
          roots.add(element);
        }
      }
      for (const root of roots) this.syncPeerChromeParts(root);
      if (elementsChanged) syncMapControlRows(container, () => host.isConnected && view.containerEl === container && this.#peerChromeObserver === observer);
      if (!host.isConnected || view.containerEl !== container || this.#peerChromeObserver !== observer) return;
      if (elementsChanged || attributionChanged) {
        this.#syncPeerAttributionExpansion(container);
        this.syncAttributionState();
      }
      if (elementsChanged) this.#schedulePeerControlInsets(this.#peerControlsResizeObserver, container);
    });
    this.#peerChromeObserver = observer;
    observer.observe(container, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'class', 'open'] });
  }

  syncMapCanvasDescription(canvas = this.session.map?.getCanvas?.() as HTMLCanvasElement | undefined): void {
    const { pointer, view, anchors } = this.session;
    pointer.hoverReadoutDescribed = view.hoverReadout?.keyboardActive === true;
    if (canvas) {
      const ids: string[] = [];
      if (this.host.legend.length || this.host.legendGradient.length >= 2 || anchors.slotPresence.hasResolved('legend') ||
        anchors.slotPresence.hasResolved('legend-start') || this.host.legendProjection.truncated || this.session.legend.hasDerivedLegend()) ids.push('map-legend');
      if (pointer.hoverReadoutDescribed) ids.push('map-hover-readout');
      if (ids.length) canvas.setAttribute('aria-describedby', ids.join(' '));
      else canvas.removeAttribute('aria-describedby');
    }
    view.hostDescription.refresh();
  }

  syncMapSemantics(markers = true): void {
    const session = this.session;
    const { view } = session;
    const canvas = session.map?.getCanvas?.() as HTMLCanvasElement | undefined;
    if (canvas) {
      canvas.setAttribute('aria-label', session.markers.effectiveMapLabel);
      canvas.setAttribute('lang', view.effectiveLocale);
    }
    this.syncMapCanvasDescription(canvas);
    this.syncPeerChromeParts();
    if (markers) session.markers.syncSemantics();
  }
}
