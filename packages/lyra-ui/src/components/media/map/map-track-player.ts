import { isServer, nothing, type TemplateResult } from 'lit';
import { finiteRange } from '../../../internal/numbers.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { isFiniteCoordinate, readPeerCamera } from './map-fit.js';
import {
  admitPlaybackTrack,
  createTrackPlayback,
  projectTrackPlaybackPaint,
  trackOverlay,
  trackPosition,
  type LyraMapTrackPoint,
  type LyraMapPlaybackTrackOptions,
} from './map-track-playback.js';
import { mapOwnValue } from './map-readers.js';
import type { MapHost, MapServices } from './map-session-context.js';

type PlaybackControlModule = typeof import('./map-playback-control.js');
let playbackControlModule: PlaybackControlModule | undefined;
let playbackControlPromise: Promise<PlaybackControlModule | undefined> | undefined;

declare module './map-session-context.js' {
  interface MapServices { readonly playback: MapTrackPlayer; }
}

type Session = Pick<MapServices, 'map' | 'model' | 'trackUiLoad' | 'updating' | 'view'>;

export class MapTrackPlayer {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  #allowsEqualTimestamps = false;
  points: readonly LyraMapTrackPoint[] = Object.freeze([]);
  readonly #groupKey = Symbol('playback');
  player?: ReturnType<typeof createTrackPlayback>;
  #trackTime = 0;
  trackHead?: [number, number];
  #trackIndex = 0;
  paint = projectTrackPlaybackPaint(undefined);

  setPlaybackTrack(input: readonly LyraMapTrackPoint[], options?: LyraMapPlaybackTrackOptions): void {
    const allowEqualTimestamps = mapOwnValue(options, 'allowEqualTimestamps') === true;
    if (input === this.points && allowEqualTimestamps === this.#allowsEqualTimestamps) return;
    const previous = this.points;
    this.points = admitPlaybackTrack(input, allowEqualTimestamps);
    this.#allowsEqualTimestamps = allowEqualTimestamps;
    this.resetPlayback();
    this.host.requestUpdate('playbackTrack', previous);
  }

  paintTrack(): void {
    const { model } = this.session;
    if (!this.host.isConnected || !this.trackHead) return;
    const group = trackOverlay(this.points, this.#trackIndex, this.trackHead, this.paint);
    model.overlayGroups.set(this.#groupKey, { group, order: 0, sequence: -1 });
    model.overlayGroupsChanged();
  }

  resetPlayback(): void {
    const host = this.host;
    const { model, view } = this.session;
    this.player?.dispose();
    this.player = undefined;
    this.trackHead = undefined;
    this.#trackTime = this.points[0]?.time ?? 0;
    if (!host.isConnected || !this.points.length) {
      if (model.overlayGroups.delete(this.#groupKey)) model.overlayGroupsChanged();
      return;
    }
    const points = this.points;
    this.player = createTrackPlayback(points, host.playbackSpeed, (detail, moved, tick, ended) => {
      if (!host.isConnected || this.points !== points) return;
      const reduced = prefersReducedMotion(host);
      if (!tick || moved || !reduced) {
        this.trackHead = trackPosition(points, detail, reduced);
        this.#trackIndex = detail.index;
        this.paintTrack();
        this.followTrackHead();
      }
      if (!host.isConnected || this.points !== points) return;
      this.#trackTime = detail.time;
      if (host.playbackControls) host.requestUpdate('trackUiRevision', null);
      view.emit('lr-map-playback-progress', detail);
      if (ended && host.isConnected && this.points === points) view.emit('lr-map-playback-ended', detail);
    }, host.ownerDocument.defaultView);
    this.player.start();
  }

  followTrackHead(): void {
    const host = this.host;
    const { view } = this.session;
    if (!host.playbackFollow || !this.trackHead || !host.isConnected) return;
    if (this.session.updating) {
      view.scheduleAfterUpdate(() => this.followTrackHead(), 'map-playback-camera');
      return;
    }
    let zoom = host.playbackFollowZoom;
    if (!isFiniteCoordinate(zoom) && isFiniteCoordinate(host.playbackFollowMinZoom)) {
      const camera = this.session.map ? readPeerCamera(this.session.map) : undefined;
      if ((camera?.zoom ?? view.safeZoom) < host.playbackFollowMinZoom) zoom = host.playbackFollowMinZoom;
    }
    const options = { center: this.trackHead, zoom };
    const duration = finiteRange(host.playbackFollowDuration, 0, 0, 1_000);
    if (duration > 0) host.easeTo({ ...options, duration });
    else host.jumpTo(options);
  }

  renderPlaybackControls(): TemplateResult | typeof nothing {
    if (isServer) return nothing;
    if (playbackControlModule) {
      return playbackControlModule.renderPlaybackControls(this.host, this.session, this.points, this.#trackTime);
    }
    if (!playbackControlPromise) {
      playbackControlPromise = import('./map-playback-control.js').then(
        mod => { playbackControlModule = mod; return mod; },
        () => { playbackControlPromise = undefined; return undefined; },
      );
    }
    const load = playbackControlPromise.then(mod => {
      if (mod && this.host.isConnected && this.host.playbackControls) {
        this.host.requestUpdate('trackUiRevision', null);
      }
    });
    this.session.trackUiLoad(load);
    return nothing;
  }
}
