import { html, isServer, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { booleanProperty } from '../../../internal/native-boolean-property.js';
import { pauseIcon, playIcon } from '../../../internal/icons.js';
import { formatMediaTime, formatPlaybackRate, withCurrentRate } from '../../../internal/media-time.js';
import { isSliderKey } from '../../../internal/numbers.js';
import { isHandledOrComposingKey } from '../../../internal/key-guards.js';
import {
  preserveRangeKeyboardShortcut,
  resolveTimeRangeKeyboardTarget,
} from '../../../internal/range-keyboard-shortcut.js';
import type { LyraMapTrackPoint } from './map-track-playback.js';
import type { MapHost, MapServices } from './map-session-context.js';

const MAP_PLAYBACK_RATES = [0.25, 0.5, 1, 2, 4, 8] as const;

let playbackStylesText: string | undefined;
let playbackStylesPromise: Promise<string | undefined> | undefined;

type PlaybackSession = Pick<MapServices, 'trackUiLoad' | 'view'>;

function adoptPlaybackControlStyles(host: MapHost, session: PlaybackSession): void {
  if (isServer || !host.shadowRoot) return;
  if (playbackStylesText !== undefined) {
    session.view.lazyParts.forget('playback-styles');
    adoptStyles(host.shadowRoot, playbackStylesText);
    return;
  }
  if (!playbackStylesPromise) {
    playbackStylesPromise = import('./map-playback-control.styles.js').then(
      mod => { playbackStylesText = mod.mapPlaybackControlStyles.cssText; return playbackStylesText; },
      () => { playbackStylesPromise = undefined; return undefined; },
    );
  }
  session.trackUiLoad(session.view.lazyPart('playback-styles', playbackStylesPromise, () => host.playbackControls).then(cssText => {
    if (cssText !== undefined && host.isConnected && host.shadowRoot) {
      adoptStyles(host.shadowRoot, cssText);
    }
  }));
}

function onPlaybackPositionKeyDown(
  host: MapHost,
  session: PlaybackSession,
  points: readonly LyraMapTrackPoint[],
  trackTime: number,
  event: KeyboardEvent,
): void {
  if (isHandledOrComposingKey(event)) return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
    if (isSliderKey(event.key)) preserveRangeKeyboardShortcut(event);
    return;
  }
  const first = points[0]?.time ?? 0;
  const span = (points.at(-1)?.time ?? first) - first;
  if (!(span > 0) || session.view.interactionBlocked) return;
  const current = Math.min(span, Math.max(0, trackTime - first));
  const forward = session.view.effectiveDirection === 'rtl' ? -1 : 1;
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
  host.seekTrack(first + Math.min(span, Math.max(0, target)));
}

export function renderPlaybackControls(
  host: MapHost,
  session: PlaybackSession,
  points: readonly LyraMapTrackPoint[],
  trackTime: number,
): TemplateResult {
  adoptPlaybackControlStyles(host, session);
  const { view } = session;
  const start = points[0]?.time ?? 0;
  const duration = (points.at(-1)?.time ?? start) - start;
  const elapsed = trackTime - start;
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
      ?disabled=${disabled} @keydown=${(event: KeyboardEvent) => onPlaybackPositionKeyDown(host, session, points, trackTime, event)}
      @input=${(event: Event) => {
        host.seekTrack((points[0]?.time ?? 0) + (event.currentTarget as HTMLInputElement).valueAsNumber);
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
