import { html, nothing, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { createGroundFollowScene } from '../../../internal/map-camera-ground-follow-scene.js';
import { registerSceneAttachmentProvider } from '../../../internal/map-scene-session-registry.js';
import type { MapSceneSessionFacade } from '../../../internal/map-scene-contract.js';
import type {
  MapCustomLayerActivation,
  MapCustomLayerCallbacks,
  MapCustomLayerLease,
} from '../../../internal/map-custom-layer-attachment.js';
import { createMapSceneOwner, type SceneOwnerView } from './map-scene-owner.js';
import type { MapSceneRenderController } from './map-scene-render-controller.js';
import { countSceneMembers, summarizeSceneRender, type SceneDrawOutcome } from './map-scene-status.js';
import type { AdmittedSceneObject } from './map-scene-admission.js';
import type { LyraMapScene, LyraMapSceneActivateDetail } from './map-scene-types.js';
import { loadMapSceneRenderRuntime, loadMapSceneBridge } from './map-feature-loader.js';
import { activeElementIn } from '../../../internal/active-element.js';
import { TONE_TOKEN } from './map-paint-color.js';
import type { MapHost, MapServices } from './map-session-context.js';

declare module './map-session-context.js' {
  interface MapServices { readonly scene: MapGeographicScene; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'pendingLoads' | 'styleLoaded' | 'pointer' | 'view'>;

export class MapGeographicScene {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  value?: LyraMapScene;
  geographicSceneOwner?: ReturnType<typeof createMapSceneOwner>;
  private facade?: MapSceneSessionFacade;
  document?: Document;
  #unregister?: () => void;
  renderer?: MapSceneRenderController;
  #renderAttempt?: object;
  #renderFailure?: number;
  private published?: SceneOwnerView['status'];
  repairFocus = false;

  connect(): void {
    this.close();
    const connection = Object.freeze({});
    this.document = this.host.ownerDocument;
    this.connection = connection;
    this.#unregister = registerSceneAttachmentProvider(this.host, create => {
      if (!this.facade) {
        const facade = create({ connection });
        this.facade = facade;
        if (this.geographicSceneOwner && !facade.bindState(this.geographicSceneOwner.state)) {
          this.close();
          return undefined;
        }
      }
      return this.facade.attachment;
    }, objectId => {
      if (!this.geographicSceneOwner) this.start();
      return this.geographicSceneOwner && createGroundFollowScene(this.geographicSceneOwner.state, objectId);
    });
    if (this.value !== undefined) this.start();
  }

  connection?: object;

  start(): void {
    const document = this.host.ownerDocument, generation = this.session.connection;
    const owner = createMapSceneOwner({ element: this.host, connection: this.connection!,
      isCurrentConnection: () => this.host.isConnected && this.host.ownerDocument === document &&
        this.session.connection === generation && this.geographicSceneOwner === owner,
      changed: () => this.changed(owner),
    });
    this.geographicSceneOwner = owner;
    if (this.facade && !this.facade.bindState(owner.state)) { this.close(); return; }
    if (this.value !== undefined) owner.assign(this.value);
  }

  close(): void {
    const { view } = this.session;
    this.stopRender();
    const owner = this.geographicSceneOwner, facade = this.facade;
    const unregister = this.#unregister;
    this.geographicSceneOwner = undefined; this.facade = undefined;
    this.connection = undefined;
    this.document = undefined; this.#unregister = undefined;
    this.published = undefined; this.repairFocus = false;
    view.scenePanelOpen = false; view.scenePage = 0;
    facade?.close(); unregister?.(); owner?.close();
  }

  private changed(owner: ReturnType<typeof createMapSceneOwner>): void {
    const { host, session } = this;
    if (!host.isConnected || this.geographicSceneOwner !== owner) return;
    const view = owner.captureView();
    this.syncRender();
    if (this.geographicSceneOwner !== owner || owner.captureView() !== view) return;
    const focusedId = activeElementIn(host.shadowRoot)?.getAttribute('data-scene-id');
    session.view.scenePage = Math.min(session.view.scenePage, Math.max(0, Math.ceil(view.accepted.objects.length / 100) - 1));
    if (focusedId && !view.accepted.objects.slice(session.view.scenePage * 100, (session.view.scenePage + 1) * 100)
      .some(object => object.id === focusedId && object.interactive)) this.repairFocus = true;
    // A keyed task can survive reconnect; resolve both the current owner and its latest view.
    session.view.scheduleAfterUpdate(() => {
      const currentOwner = this.geographicSceneOwner;
      if (!host.isConnected || !currentOwner) return;
      const latest = currentOwner.captureView(), status = latest.status;
      if (!status || this.published === status) return;
      this.published = status;
      // Renderer progress changes the status text without a property assignment; this runs
      // after the update that observed it, never inside one.
      host.requestUpdate('sceneStatusRevision', null);
      session.view.emit('lr-map-scene-state', status);
      if (!host.isConnected || this.geographicSceneOwner !== currentOwner || currentOwner.captureView() !== latest) return;
      // Progress and success are visible state, not interruptions.
      if (!latest.active || status.state === 'loading' || status.state === 'ready') return;
      if (status.state === 'partial') session.view.announcements.announcePolite(this.#statusMessage(status));
      else session.view.announcements.announceAssertive(this.#statusMessage(status));
    }, 'map-geographic-scene-status');
  }

  stopRender(): void {
    const controller = this.renderer, owner = this.geographicSceneOwner;
    this.renderer = undefined; this.#renderAttempt = undefined;
    this.#renderFailure = undefined;
    owner?.setViewport(undefined);
    controller?.dispose();
  }

  /** Publishes renderer progress for the accepted revision; the owner ignores stale or rejected reports. */
  syncStatus(): void {
    const owner = this.geographicSceneOwner;
    if (!owner || !this.host.isConnected) return;
    const accepted = owner.captureAccepted();
    if (accepted.objects.length === 0) return;
    const counts = countSceneMembers(accepted.objects), controller = this.renderer;
    let outcomes: { readonly markers: SceneDrawOutcome; readonly lines: SceneDrawOutcome };
    if (controller) outcomes = controller.captureOutcomes();
    else {
      // Models are never drawn, so a model-only scene settles without a renderer.
      const failed = this.session.view.failure !== undefined || this.#renderFailure === accepted.acceptedSceneRevision;
      const outcome: SceneDrawOutcome = counts.markers + counts.lines === 0 ? { state: 'none' } :
        failed ? { state: 'failed', code: 'engine' } : { state: 'pending' };
      outcomes = { markers: outcome, lines: outcome };
    }
    owner.reportRenderStatus(accepted.acceptedSceneRevision, summarizeSceneRender(counts, outcomes.markers, outcomes.lines));
  }

  syncRender(): void {
    this.#syncRenderer();
    this.syncStatus();
  }

  #syncRenderer(): void {
    const host = this.host;
    const { view } = this.session;
    const owner = this.geographicSceneOwner, map = this.session.map, container = view.containerEl;
    if (!owner || !map || !container || !host.isConnected ||
      !owner.captureAccepted().objects.some(row => row.kind === 'marker' || row.kind === 'path' || row.kind === 'arc')) {
      this.stopRender(); return;
    }
    if (this.renderer) { this.renderer.sync(); return; }
    if (this.#renderAttempt || this.#renderFailure === owner.captureAccepted().acceptedSceneRevision) return;
    const attempt = Object.freeze({}), document = host.ownerDocument;
    this.#renderAttempt = attempt;
    const current = () => host.isConnected && host.ownerDocument === document && this.session.map === map &&
      view.containerEl === container && this.geographicSceneOwner === owner && this.#renderAttempt === attempt;
    const start = (runtime: NonNullable<typeof loadMapSceneRenderRuntime.loaded>): void => {
      if (!current()) return;
      let controller: MapSceneRenderController | undefined;
      try {
        controller = runtime.createMapSceneRenderController({ element: host, map, container, owner,
          accentToken: TONE_TOKEN.accent, loadBridge: loadMapSceneBridge, isCurrent: current,
          styleLoaded: () => this.session.styleLoaded, onStatusChange: () => { if (current()) this.syncStatus(); } });
        if (!current()) { controller.dispose(); return; }
        this.renderer = controller;
      } catch {
        controller?.dispose();
        if (current()) {
          this.#renderFailure = owner.captureAccepted().acceptedSceneRevision;
          this.#renderAttempt = undefined;
        }
      }
      if (this.geographicSceneOwner === owner) this.syncStatus();
    };
    const runtime = loadMapSceneRenderRuntime.loaded;
    if (runtime) start(runtime);
    else this.session.pendingLoads.observe(
      loadMapSceneRenderRuntime(),
      start,
      () => {
        if (!current()) return;
        this.#renderFailure = owner.captureAccepted().acceptedSceneRevision;
        this.#renderAttempt = undefined;
        this.syncStatus();
      },
      () => { if (this.#renderAttempt === attempt) this.#renderAttempt = undefined; },
    );
  }

  notifyCustomLayers(notify: (callbacks: MapCustomLayerCallbacks) => void): void {
    for (const callbacks of [...this.customLayerCallbacks]) {
      try { notify(callbacks); } catch { /* One custom layer cannot block another or the map lifecycle. */ }
    }
  }

  acquireCustomLayer(callbacks: MapCustomLayerCallbacks): MapCustomLayerLease {
    const session = this.session;
    const connection = session.connection;
    this.customLayerCallbacks.add(callbacks);
    const current = (): boolean => this.host.isConnected && connection === session.connection && this.customLayerCallbacks.has(callbacks);
    return {
      nativeMap: () => current() && session.styleLoaded ? session.map : undefined,
      reducedMotion: () => prefersReducedMotion(this.host),
      activate: (detail: MapCustomLayerActivation, event: object) => {
        if (!current() || session.pointer.blocked() || this.#customLayerActivations.has(event)) return;
        this.#customLayerActivations.add(event);
        const activation: LyraMapSceneActivateDetail = Object.freeze({ id: detail.id, kind: 'custom', layerId: detail.layerId,
          source: 'pointer', ...(detail.position ? { position: detail.position } : {}) });
        session.view.emit('lr-map-scene-activate', activation);
      },
      release: () => { this.customLayerCallbacks.delete(callbacks); },
    };
  }

  #statusMessage(status: NonNullable<SceneOwnerView['status']>): string {
    const { view } = this.session;
    if (status.state === 'empty') return view.localize('mapSceneEmpty');
    if (status.state === 'loading') return view.localize('loading');
    if (status.state === 'partial') return view.localize('mapScenePartial');
    if (status.code === 'limit') return view.localize('mapSceneLimit');
    if (status.code === 'invalid') return view.localize('mapSceneInvalid');
    return view.localize('mapSceneUnavailable');
  }

  #interactionAllowed(owner: ReturnType<typeof createMapSceneOwner>): boolean {
    return this.host.isConnected && this.geographicSceneOwner === owner && !this.session.pointer.blocked();
  }

  #activateSceneObject(owner: ReturnType<typeof createMapSceneOwner>, revision: number,
    object: AdmittedSceneObject, event: MouseEvent): void {
    if (!this.#interactionAllowed(owner) || !object.interactive) return;
    const accepted = owner.captureAccepted();
    if (accepted.acceptedSceneRevision !== revision || !accepted.objects.includes(object)) return;
    const detail: LyraMapSceneActivateDetail = Object.freeze({ id: object.id, kind: object.kind,
      source: event.detail === 0 ? 'keyboard' : 'pointer',
      ...((object.kind === 'marker' || object.kind === 'model') ? { position: object.position } : {}),
    });
    this.session.view.emit('lr-map-scene-activate', detail);
  }

  render(): TemplateResult | typeof nothing {
    const session = this.session;
    const owner = this.geographicSceneOwner, view = owner?.captureView();
    if (!owner || !view?.active) return nothing;
    const { objects, acceptedSceneRevision } = view.accepted;
    const blocked = session.view.interactionBlocked;
    const pages = Math.max(1, Math.ceil(objects.length / 100)), page = Math.min(session.view.scenePage, pages - 1);
    const kindLabel = (kind: AdmittedSceneObject['kind']): string => {
      switch (kind) {
        case 'marker': return session.view.localize('mapSceneMarker');
        case 'path': return session.view.localize('mapScenePath');
        case 'arc': return session.view.localize('mapSceneArc');
        case 'model': return session.view.localize('mapSceneModel');
      }
    };
    return html`<section part="scene-panel" aria-label=${session.view.localize('mapScene')}>
      <button type="button" part="scene-toggle" aria-expanded=${String(session.view.scenePanelOpen)} aria-controls="scene-objects-list"
        ?disabled=${blocked}
        @click=${() => { if (this.#interactionAllowed(owner)) session.view.scenePanelOpen = !session.view.scenePanelOpen; }}>${session.view.localize('mapScene')}</button>
      ${view.status && view.status.state !== 'ready' ? html`<div part="scene-status">${this.#statusMessage(view.status)}</div>` : nothing}
      <div id="scene-objects-list" ?hidden=${!session.view.scenePanelOpen}>
        <ul part="scene-list">${repeat(objects.slice(page * 100, (page + 1) * 100), object => object.id, object => html`<li>
          ${object.interactive ? html`<button type="button" part="scene-item" data-scene-id=${object.id} ?disabled=${blocked}
            @click=${(event: MouseEvent) => this.#activateSceneObject(owner, acceptedSceneRevision, object, event)}><span>${object.label}</span><span class="scene-kind">${kindLabel(object.kind)}</span></button>` :
            html`<div part="scene-item"><span>${object.label}</span><span class="scene-kind">${kindLabel(object.kind)}</span></div>`}
        </li>`)}</ul>
        ${pages > 1 ? html`<div part="scene-pagination">
          <button type="button" ?disabled=${blocked || page === 0} @click=${() => { if (this.#interactionAllowed(owner)) session.view.scenePage = Math.max(0, page - 1); }}>${session.view.localize('mapScenePrevious')}</button>
          <span>${session.view.localize('mapScenePage', undefined, { page: session.view.formatLocaleNumber(page + 1), pages: session.view.formatLocaleNumber(pages) })}</span>
          <button type="button" ?disabled=${blocked || page + 1 === pages} @click=${() => { if (this.#interactionAllowed(owner)) session.view.scenePage = Math.min(pages - 1, page + 1); }}>${session.view.localize('mapSceneNext')}</button>
        </div>` : nothing}
      </div>
    </section>`;
  }
  unregisterCustomLayers?: () => void;
  /** Custom layers added through `addMapCustomLayer()`, in insertion order. */
  readonly customLayerCallbacks = new Set<MapCustomLayerCallbacks>();
  readonly #customLayerActivations = new WeakSet<object>();
}
