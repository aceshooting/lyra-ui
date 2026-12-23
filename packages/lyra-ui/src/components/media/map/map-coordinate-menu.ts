import { keyed } from 'lit/directives/keyed.js';
import { loadLazyChildren } from '../../../internal/lazy-children.js';
import { writeAcceptedClipboardText } from '../../../internal/clipboard.js';
import { safeDocumentNavigationUrl } from '../../../internal/safe-url.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { wrapLongitude } from './map-fit.js';
import type { LyraMapInteractionDetail } from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';

export { keyed };

type MenuSession = Pick<MapServices, 'map' | 'pointer' | 'view'>;

export const stopCoordinateMenuEvent = (event: Event): void => { event.stopPropagation(); };

export async function openCoordinateMenu(
  session: MenuSession,
  host: MapHost,
  target: LyraMapInteractionDetail,
): Promise<void> {
  const { view, pointer } = session;
  let shown = false;
  try {
    await host.updateComplete;
    await loadLazyChildren('map', view.renderRoot);
    const menu = view.renderRoot.querySelector<HTMLElement & {
      updateComplete: Promise<boolean>;
      showAt(point: { x: number; y: number; contextElement: HTMLElement }, options: { returnFocusTo: HTMLElement }): void;
    }>('[data-coordinate-menu]');
    await menu?.updateComplete;
    if (view.coordinateTarget !== target || !host.coordinateMenu || !pointer.allowed() || typeof menu?.showAt !== 'function') return;
    const canvas = session.map?.getCanvas();
    if (!canvas) return;
    menu.showAt({ x: target.clientX, y: target.clientY, contextElement: canvas }, { returnFocusTo: canvas });
    shown = true;
  } catch {
    // A menu that could not load or open is dismissed below like one that was superseded.
  } finally {
    if (!shown && view.coordinateTarget === target) pointer.dismissCoordinateMenu();
  }
}

export async function copyMapCoordinates(
  session: MenuSession,
  host: MapHost,
  target: LyraMapInteractionDetail,
): Promise<void> {
  const { view, pointer } = session;
  if (pointer.coordinateWriting) return;
  pointer.coordinateWriting = true;
  const menu = view.renderRoot.querySelector<HTMLElement & { open: boolean }>('[data-coordinate-menu]');
  const accepted = (): boolean => !!menu?.open && host.coordinateMenu && host.isConnected &&
    view.coordinateTarget === target && !pointer.blocked();
  const lngLat = Object.freeze([wrapLongitude(target.lngLat[0]), target.lngLat[1]] as const);
  const text = `${lngLat[1].toFixed(6)}, ${lngLat[0].toFixed(6)}`;
  const outcome = await writeAcceptedClipboardText(host.ownerDocument.defaultView, text, accepted);
  if (!outcome || !accepted()) return;
  pointer.coordinateWriting = false;
  view.coordinateFeedback = view.localize(outcome.ok ? 'copiedToClipboard' : 'copyFailed');
  view.announcements.announcePolite(view.coordinateFeedback);
  view.emit('lr-map-coordinate-copy', Object.freeze({ lngLat, text, success: outcome.ok }));
}

export function prepareCoordinateMenuData(
  view: MenuSession['view'],
  host: MapHost,
  target: LyraMapInteractionDetail,
): { readonly copyLabel: string; readonly url: string | false | null } {
  const lng = wrapLongitude(target.lngLat[0]), lat = target.lngLat[1];
  const url = typeof host.mapsUrlTemplate === 'string' && safeDocumentNavigationUrl(host.mapsUrlTemplate
    .replaceAll('{lat}', lat.toFixed(6)).replaceAll('{lng}', lng.toFixed(6)));
  const format = getNumberFormat(view.effectiveLocale, { minimumFractionDigits: 6, maximumFractionDigits: 6 });
  return {
    copyLabel: view.localize('mapCopyCoordinates', undefined, { lat: format.format(lat), lng: format.format(lng) }),
    url,
  };
}
