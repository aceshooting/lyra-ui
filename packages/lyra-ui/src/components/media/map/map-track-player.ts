import { html, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { booleanProperty } from '../../../internal/native-boolean-property.js';
import { pauseIcon, playIcon } from '../../../internal/icons.js';
import { formatMediaTime, formatPlaybackRate, withCurrentRate } from '../../../internal/media-time.js';
import { finiteRange, isSliderKey } from '../../../internal/numbers.js';
import { isHandledOrComposingKey } from '../../../internal/list-navigation.js';
import {
  preserveRangeKeyboardShortcut,
  resolveTimeRangeKeyboardTarget,
} from '../../../internal/range-keyboard-shortcut.js';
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

const MAP_PLAYBACK_RATES = [0.25, 0.5, 1, 2, 4, 8] as const;

declare module './map-session-context.js' {
  interface MapServices { readonly playback: MapTrackPlayer; }
}

type Session = Pick<MapServices, 'map' | 'model' | 'updating' | 'view'>;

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
    // Native camera events synchronously reflect center and zoom onto the host.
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
    // The shared camera path turns ease requests into jumps under reduced motion.
    if (duration > 0) host.easeTo({ ...options, duration });
    else host.jumpTo(options);
  }

  /** Scrubber keys are pinned in script: `step="any"` leaves native arrow steps engine-defined, and
   *  Left/Right follow the mirrored slider under RTL. Arrows move 1% of the track, Page keys 10%. */
  #onPlaybackPositionKeyDown = (event: KeyboardEvent): void => {
    if (isHandledOrComposingKey(event)) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      if (isSliderKey(event.key)) preserveRangeKeyboardShortcut(event);
      return;
    }
    const first = this.points[0]?.time ?? 0;
    const span = (this.points.at(-1)?.time ?? first) - first;
    if (!(span > 0) || this.session.view.interactionBlocked) return;
    const current = Math.min(span, Math.max(0, this.#trackTime - first));
    const forward = this.session.view.effectiveDirection === 'rtl' ? -1 : 1;
    let action: number | 'min' | 'max' | undefined;
    switch (event.key) {
      case 'ArrowRight': action = forward; break;
      case 'ArrowLeft': action = -forward; break;
      case 'ArrowUp': action = 1; break;
      case 'ArrowDown': action = -1; break;
      case 'PageUp': action = 10; break;
      case 'PageDown': action = -10; break;
      case 'Home': action = 'min'; break;
      case 'End': action = 'max'; break;
      default: return;
    }
    const target = resolveTimeRangeKeyboardTarget({
      action,
      current,
      lo: 0,
      hi: span,
      reachableMin: 0,
      reachableMax: span,
      step: 0,
    });
    if (target === undefined) return;
    event.preventDefault();
    this.host.seekTrack(first + Math.min(span, Math.max(0, target)));
  };

  renderPlaybackControls(): TemplateResult {
    const host = this.host;
    const { view } = this.session;
    const start = this.points[0]?.time ?? 0;
    const duration = (this.points.at(-1)?.time ?? start) - start;
    const elapsed = this.#trackTime - start;
    const disabled = duration <= 0 || view.interactionBlocked;
    const playing = host.playbackPlaying;
    const timeLabel = view.localize('avPlayerPosition', undefined, {
      current: formatMediaTime(elapsed / 1_000, view.effectiveLocale),
      duration: formatMediaTime(duration / 1_000, view.effectiveLocale),
    });
    return html`<div part="playback-controls" role="group" aria-label=${view.localize('mapPlaybackControls')}>
      <button part="playback-toggle" type="button" aria-label=${view.localize(playing ? 'pause' : 'play')}
        ?disabled=${disabled} @click=${() => { if (host.playbackPlaying) host.pauseTrack(); else host.playTrack(); }}>
        ${playing ? pauseIcon() : playIcon()}
      </button>
      <input part="playback-position" type="range" min="0" max=${duration} step="any"
        .value=${live(String(elapsed))} aria-label=${view.localize('playbackPosition')} aria-valuetext=${timeLabel}
        ?disabled=${disabled} @keydown=${this.#onPlaybackPositionKeyDown}
        @input=${(event: Event) => {
          host.seekTrack((this.points[0]?.time ?? 0) + (event.currentTarget as HTMLInputElement).valueAsNumber);
          host.requestUpdate('trackUiRevision', null);
        }}>
      <span part="playback-time" aria-hidden="true">${timeLabel}</span>
      <select part="playback-rate" aria-label=${view.localize('avPlayerPlaybackRate')} ?disabled=${disabled}
        @change=${(event: Event) => { host.playbackSpeed = Number((event.currentTarget as HTMLSelectElement).value); }}>
        ${withCurrentRate(MAP_PLAYBACK_RATES, host.playbackSpeed).map(rate => html`<option value=${rate}
          .selected=${booleanProperty(rate === host.playbackSpeed)}>${view.localize('avPlayerRateOption', undefined, {
            rate: formatPlaybackRate(rate, view.effectiveLocale),
          })}</option>`)}
      </select>
      <button part="playback-follow-button" type="button" ?disabled=${disabled}
        aria-pressed=${String(host.playbackFollow)}
        @click=${() => { host.playbackFollow = !host.playbackFollow; }}>${view.localize('mapPlaybackFollow')}</button>
    </div>`;
  }
}
