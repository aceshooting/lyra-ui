import { html, nothing, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { adoptMapActionBarStyles } from './map-action-bars.styles.js';
import type { createMapSceneOwner, SceneOwnerView } from './map-scene-owner.js';
import type { AdmittedSceneObject } from './map-scene-admission.js';
import type { LyraMapSceneActivateDetail } from './map-scene-types.js';
import { mapScenePanelStyles } from './map-scene-panel.styles.js';
import type { MapHost, MapServices } from './map-session-context.js';

interface MapScenePanelOwner {
  readonly geographicSceneOwner?: ReturnType<typeof createMapSceneOwner>;
}

type SceneSession = Pick<MapServices, 'pointer' | 'view'>;

export function sceneStatusMessage(session: SceneSession, status: NonNullable<SceneOwnerView['status']>): string {
  const { view } = session;
  if (status.state === 'empty') return view.localize('mapSceneEmpty');
  if (status.state === 'loading') return view.localize('loading');
  if (status.state === 'partial') return view.localize('mapScenePartial');
  if (status.code === 'limit') return view.localize('mapSceneLimit');
  if (status.code === 'invalid') return view.localize('mapSceneInvalid');
  return view.localize('mapSceneUnavailable');
}

export function renderScenePanel(
  scene: MapScenePanelOwner,
  session: SceneSession,
  host: MapHost,
): TemplateResult | typeof nothing {
  const owner = scene.geographicSceneOwner, view = owner?.captureView();
  if (!owner || !view?.active) return nothing;
  if (host.shadowRoot) {
    adoptMapActionBarStyles(host.shadowRoot);
    adoptStyles(host.shadowRoot, mapScenePanelStyles.cssText);
  }
  const { objects, acceptedSceneRevision } = view.accepted;
  const blocked = session.view.interactionBlocked;
  const pages = Math.max(1, Math.ceil(objects.length / 100)), page = Math.min(session.view.scenePage, pages - 1);
  const interactionAllowed = (): boolean => host.isConnected && scene.geographicSceneOwner === owner && !session.pointer.blocked();
  const activate = (object: AdmittedSceneObject, event: MouseEvent): void => {
    if (!interactionAllowed() || !object.interactive) return;
    const accepted = owner.captureAccepted();
    if (accepted.acceptedSceneRevision !== acceptedSceneRevision || !accepted.objects.includes(object)) return;
    const detail: LyraMapSceneActivateDetail = Object.freeze({ id: object.id, kind: object.kind,
      source: event.detail === 0 ? 'keyboard' : 'pointer',
      ...((object.kind === 'marker' || object.kind === 'model') ? { position: object.position } : {}),
    });
    session.view.emit('lr-map-scene-activate', detail);
  };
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
      @click=${() => { if (interactionAllowed()) session.view.scenePanelOpen = !session.view.scenePanelOpen; }}>${session.view.localize('mapScene')}</button>
    ${view.status && view.status.state !== 'ready' ? html`<div part="scene-status">${sceneStatusMessage(session, view.status)}</div>` : nothing}
    <div id="scene-objects-list" ?hidden=${!session.view.scenePanelOpen}>
      <ul part="scene-list">${repeat(objects.slice(page * 100, (page + 1) * 100), object => object.id, object => html`<li>
        ${object.interactive ? html`<button type="button" part="scene-item" data-scene-id=${object.id} ?disabled=${blocked}
          @click=${(event: MouseEvent) => activate(object, event)}><span>${object.label}</span><span class="scene-kind">${kindLabel(object.kind)}</span></button>` :
          html`<div part="scene-item"><span>${object.label}</span><span class="scene-kind">${kindLabel(object.kind)}</span></div>`}
      </li>`)}</ul>
      ${pages > 1 ? html`<div part="scene-pagination">
        <button type="button" ?disabled=${blocked || page === 0} @click=${() => { if (interactionAllowed()) session.view.scenePage = Math.max(0, page - 1); }}>${session.view.localize('mapScenePrevious')}</button>
        <span>${session.view.localize('mapScenePage', undefined, { page: session.view.formatLocaleNumber(page + 1), pages: session.view.formatLocaleNumber(pages) })}</span>
        <button type="button" ?disabled=${blocked || page + 1 === pages} @click=${() => { if (interactionAllowed()) session.view.scenePage = Math.min(pages - 1, page + 1); }}>${session.view.localize('mapSceneNext')}</button>
      </div>` : nothing}
    </div>
  </section>`;
}
