import { admitMapHashOption, readMapHash, replaceMapHash, type MapHashReadResult } from './map-hash.js';
import type { MapLibreMapCapability } from './map-loader.js';
import { readPeerCamera } from './map-fit.js';
import type { MapHost, MapServices } from './map-session-context.js';

export interface MapHashWindow {
  readonly location: { hash: string; readonly pathname: string; readonly search: string };
  readonly history: { readonly state: unknown; replaceState(data: unknown, unused: string, url?: string | URL | null): void };
  addEventListener(type: 'hashchange' | 'popstate', listener: () => void): void;
  removeEventListener(type: 'hashchange' | 'popstate', listener: () => void): void;
}
export type MapHashOwnerStatus = 'enabled' | 'disabled' | 'invalid' | 'conflict';
const owners = new WeakMap<MapHashWindow, Map<string, object>>();
/** Owns one named fragment field, or the leading unnamed camera token, without changing the URL
 * on release or taking over another owner. */
export class MapHashOwner {
  private view?: MapHashWindow;
  private option: unknown;
  private status: MapHashOwnerStatus = 'disabled';
  private cleanup?: () => void;
  private epoch = 0;
  private onNavigation?: () => void;
  configure(view: MapHashWindow | null, option: unknown, onNavigation: () => void): MapHashOwnerStatus {
    if (this.view === view && Object.is(this.option, option)) { this.onNavigation = onNavigation; return this.status; }
    const nextEpoch = this.epoch + 1;
    this.dispose();
    if (this.epoch !== nextEpoch) return this.status;
    this.view = view ?? undefined; this.option = option; this.onNavigation = onNavigation;
    const admitted = admitMapHashOption(option);
    if (admitted.status !== 'enabled' || !view) return this.status = admitted.status === 'invalid' ? 'invalid' : 'disabled';
    let registry = owners.get(view); if (!registry) owners.set(view, registry = new Map());
    if (registry.has(admitted.key)) return this.status = 'conflict';
    const token = {}, epoch = this.epoch;
    registry.set(admitted.key, token);
    const current = () => this.epoch === epoch && this.view === view && registry.get(admitted.key) === token;
    const listener = () => { if (current()) this.onNavigation?.(); };
    let registering = false, retired = false;
    const attempted: ('hashchange' | 'popstate')[] = [];
    const retire = () => {
      retired = true;
      if (registry.get(admitted.key) === token) registry.delete(admitted.key);
      if (registering) return;
      for (const type of attempted.splice(0)) {
        try { view.removeEventListener(type, listener); } catch { /* Retire the remaining listener independently. */ }
      }
    };
    this.cleanup = retire;
    try {
      for (const type of ['hashchange', 'popstate'] as const) {
        attempted.push(type); registering = true;
        try { view.addEventListener(type, listener); }
        finally { registering = false; if (retired) retire(); }
        if (!current()) { retire(); return 'disabled'; }
      }
    } catch {
      const owned = current();
      retire();
      if (owned && this.epoch === epoch) { this.dispose(); this.status = 'invalid'; }
      return 'invalid';
    }
    return this.status = 'enabled';
  }
  read(): MapHashReadResult {
    if (this.status !== 'enabled' || !this.view) return { status: 'disabled' };
    try { return readMapHash(this.view.location.hash, this.option); } catch { return { status: 'invalid' }; }
  }
  write(camera: unknown): boolean {
    const view = this.view, epoch = this.epoch;
    if (this.status !== 'enabled' || !view) return false;
    try {
      const result = replaceMapHash(view.location.hash, this.option, camera);
      if (result.status !== 'written' || this.epoch !== epoch) return false;
      if (result.fragment !== view.location.hash) view.history.replaceState(view.history.state, '', `${view.location.pathname}${view.location.search}${result.fragment}`);
      return true;
    } catch { return false; }
  }
  dispose(): void {
    const cleanup = this.cleanup; this.cleanup = undefined; this.epoch++;
    this.view = undefined; this.option = undefined; this.status = 'disabled'; this.onNavigation = undefined;
    cleanup?.();
  }
}

type HashSession = Pick<MapServices, 'connection' | 'map' | 'updating' | 'view'>;

interface MapHashCameraHost {
  readonly hashOption: unknown;
  readonly hashOwner?: MapHashOwner;
  applyingHash: boolean;
  applyHash(): void;
  applyCommand(
    map: MapLibreMapCapability,
    kind: 'jumpTo',
    target: { readonly center: [number, number]; readonly zoom: number; readonly bearing: number; readonly pitch: number },
    animate: boolean,
  ): boolean;
}

export function applyMapHash(camera: MapHashCameraHost, session: HashSession, host: MapHost): void {
  if (session.updating) {
    session.view.scheduleAfterUpdate(() => camera.applyHash(), 'map-apply-hash');
    return;
  }
  const map = session.map, connection = session.connection, option = camera.hashOption;
  const current = () => host.isConnected && session.map === map && session.connection === connection && camera.hashOption === option;
  const owner = camera.hashOwner;
  if (!owner) return;
  const result = owner.read();
  if (!map || !current() || camera.applyingHash) return;
  if (result.status === 'none') { writeMapHash(camera, session, host, map); return; }
  if (result.status !== 'camera') return;
  const hashCamera = result.camera;
  try {
    const shown = readPeerCamera(map); if (!current()) return;
    const bearing = map.getBearing?.() ?? 0; if (!current()) return;
    const pitch = map.getPitch?.() ?? 0; if (!current()) return;
    if (shown && shown.zoom === hashCamera.zoom && shown.center[0] === hashCamera.center[0] &&
      shown.center[1] === hashCamera.center[1] && bearing === hashCamera.bearing && pitch === hashCamera.pitch) return;
    camera.applyingHash = true;
    try { camera.applyCommand(map, 'jumpTo', { ...hashCamera, center: [...hashCamera.center] }, false); }
    finally { camera.applyingHash = false; }
  } catch { /* A partial peer cannot apply this URL camera. */ }
}

export function writeMapHash(
  camera: MapHashCameraHost,
  session: HashSession,
  host: MapHost,
  map: MapLibreMapCapability,
): void {
  const connection = session.connection, option = camera.hashOption;
  const current = () => host.isConnected && session.map === map && session.connection === connection && camera.hashOption === option;
  if (!current() || camera.applyingHash) return;
  try {
    const shown = readPeerCamera(map); if (!shown || !current()) return;
    const bearing = map.getBearing?.() ?? 0; if (!current()) return;
    const pitch = map.getPitch?.() ?? 0; if (!current()) return;
    camera.hashOwner?.write({ ...shown, bearing, pitch });
  } catch { /* Unavailable camera state cannot replace an existing URL field. */ }
}
