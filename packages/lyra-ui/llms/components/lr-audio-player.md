<!-- GENERATED from llms/media/lr-audio-player.md -->

# `lr-audio-player`

- **Import** `import '@aceshooting/lyra-ui/components/lr-audio-player.js';` (stable alias, registers tag)
- **Class** `LyraAudioPlayer`, unregistered from `@aceshooting/lyra-ui/components/media/audio-player/audio-player.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `experimental` since `unreleased` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 30 parts, 20 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-audio-player-bg`, `--lr-audio-player-border-color`, `--lr-audio-player-padding`, `--lr-audio-player-radius`; `playlist`: `--lr-audio-player-playlist-max-height`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-audio-player`

Peer-free accessible audio player with custom Lyra controls and built-in playlist support (audio
counterpart to `lr-video` and `lr-video-playlist`) for audiobooks, podcasts, courses, and spoken
chapters.

Renders consistent custom controls across every browser with zero native browser chrome: play/pause,
configurable skip-backward and skip-forward buttons, playlist previous/next navigation, an accessible
seek slider with localized elapsed/total time, a playback-rate selector, volume/mute controls, and
optional download and close buttons.

When a track ends with auto-advance enabled, the next track's validated `src` is assigned directly
onto the native `<audio>` element and `play()` is invoked synchronously inside the native `ended`
event handler so locked mobile browsers preserve continuous playback.

**Properties:**

- `src: string = ''` (attribute `src`) — direct audio URL for single-track mode; ignored when `items`
  is non-empty. Validated against safe media URL schemes before reaching `<audio>`.
- `heading: string = ''` (attribute `heading`) — track title for single-track mode.
- `subtitle: string = ''` (attribute `subtitle`) — secondary metadata (such as author or podcast name)
  for single-track mode.
- `items: readonly LyraAudioPlayerItem[] = []` (property only) — playlist tracks; assigning copies up
  to 10,000 plain records into a frozen snapshot. Each entry accepts `{ id?, src, title, artist?, album?, duration?, downloadUrl? }`.
- `activeIndex: number = 0` (attribute `active-index`) — zero-based index of the active playlist
  track. Blank attributes keep `0`.
- `repeat: LyraAudioPlayerRepeat = 'none'` (attribute `repeat`, reflected) — completion behavior
  (`'none' | 'one' | 'all'`). Invalid values normalize to `'none'`.
- `withoutAutoAdvance: boolean = false` (attribute `without-auto-advance`, reflected) — disables
  automatic track advancement and repeat restart when playback ends.
- `withoutPlaylist: boolean = false` (attribute `without-playlist`, reflected) — hides the inline
  track list while keeping previous/next navigation buttons active.
- `compact: boolean = false` (attribute `compact`, reflected) — switches to a streamlined docked bar
  layout responsive down to 320px via container queries without the inline track list.
- `currentTime: number = 0` (attribute `current-time`) — playback or resume position in seconds;
  applied immediately when metadata is ready or deferred until `loadedmetadata`. Blank attributes keep `0`.
- `skipBackwardSeconds: number = 15` (attribute `skip-backward-seconds`) — skip-backward interval in
  seconds, clamped to `1`–`300`. Blank attributes keep `15`.
- `skipForwardSeconds: number = 30` (attribute `skip-forward-seconds`) — skip-forward interval in
  seconds, clamped to `1`–`300`. Blank attributes keep `30`.
- `rates: readonly number[] = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]` (property only) —
  selectable playback rates in the order they are offered, up to 32. The selector adds `playbackRate` when it is
  missing, so `[]` offers only that one.
- `playbackRate: number = 1` (attribute `playback-rate`, reflected) — playback speed multiplier,
  clamped to `0.0625`–`16`. Blank attributes keep `1`.
- `volume: number = 1` (attribute `volume`, reflected) — output volume on the `0`–`1` scale. Blank
  attributes keep `1`.
- `muted: boolean = false` (attribute `muted`, reflected) — mutes audio output.
- `autoplay: boolean = false` (attribute `autoplay`) — requests automatic playback when a valid
  source loads.
- `preload: LyraAudioPlayerPreload = 'metadata'` (attribute `preload`, reflected) — preload hint
  forwarded to `<audio>` (`'none' | 'metadata' | 'auto'`). Invalid values normalize to `'metadata'`.
- `withDownload: boolean = false` (attribute `with-download`, reflected) — renders a safe download
  link when the active track has an allowlisted download URL.
- `withClose: boolean = false` (attribute `with-close`, reflected) — renders a close button emitting
  `lr-close`.
- `size: LyraSize = 'm'` (attribute `size`, reflected) — shared size tier
  (`'2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' | 'large'`).
- `frame: LyraFrame = 'card'` (attribute `frame`, reflected) — container chrome (`'card' | 'plain'`).
- `label: string = ''` (attribute `label`) — accessible region label override; host `aria-label`
  takes precedence, and omitted/blank falls back to the localized default label.
- `mediaSession: LyraMediaSessionInput = null` (property only) — opt-in Media Session API
  integration (`true`, a `LyraMediaSessionConfig` object, or `false`/`null` to disable all
  `navigator.mediaSession` writes).

**Readonly state getters:**

- `playing: boolean` — `true` while audio is actively playing.
- `duration: number` — active track duration in seconds (`0` while unknown).
- `activeItem: LyraAudioPlayerItem | null` — active frozen playlist item, or `null` in single-track mode.

**Methods:**

- `play(): Promise<void>` — starts or resumes playback of the active track. Right after a `src`,
  `items` or `activeIndex` change it plays the new source; after a `load-failed` error it loads the
  source again, as the play button does. It returns the native promise: when the browser refuses to start,
  for example without a user gesture, it rejects and reports nothing itself, so catch it. While the player
  is not in a document it resolves without playing.
- `pause(): void` — pauses playback.
- `togglePlay(): Promise<void>` — toggles between playing and paused states. Like the play button, it
  reports a refused start with `lr-render-error` (`playback-failed`) and does not reject.
- `toggle(): Promise<void>` — the same as `togglePlay()`, under the name `lr-audio-waveform` uses.
- `seek(seconds: number): void` — seeks to `seconds` (clamped) and emits `lr-seek`.
- `skipBackward(seconds?: number): void` — skips backward by `seconds` (or `skipBackwardSeconds`) and emits `lr-seek`.
- `skipForward(seconds?: number): void` — skips forward by `seconds` (or `skipForwardSeconds`) and emits `lr-seek`.
- `goTo(index: number): void` — selects the playlist track at `index` and emits `lr-track-change`.
- `next(): void` — advances to the next playlist track (wrapping under `repeat="all"`).
- `previous(): void` — moves to the previous playlist track (wrapping under `repeat="all"`).
- `toggleMute(): void` — toggles `muted` state.
- `setPlaybackRate(rate: number): void` — updates `playbackRate` and emits `lr-rate-change` when changed.
- `setVolume(volume: number): void` — updates `volume` (`0`–`1`).
- `getAudioElement(): HTMLAudioElement | null` — returns the shadow-DOM `<audio>` element.
- `focus(options?: FocusOptions): void` — focuses the play/pause button (or the first enabled interactive control).
- `blur(): void` — blurs whichever internal control holds shadow focus.
- `click(): void` — forwards host `click()` to the play/pause button.

**Types** (import from `@aceshooting/lyra-ui/components/lr-audio-player.js`):

`type LyraAudioPlayerRepeat = 'none' | 'one' | 'all'`

`type LyraAudioPlayerPreload = 'none' | 'metadata' | 'auto'`

`type LyraAudioPlayerErrorCode = 'unsafe-src' | 'load-failed' | 'playback-failed'`

`type LyraAudioPlayerEndedTransition = { readonly kind: 'restart' } | { readonly kind: 'advance'; readonly nextIndex: number } | { readonly kind: 'playlist-end' } | { readonly kind: 'stop' }`

`LyraAudioPlayerItem {
  readonly id?: string | undefined;
  readonly src: string;
  readonly title: string;
  readonly artist?: string | undefined;
  readonly album?: string | undefined;
  readonly duration?: number | undefined;
  readonly downloadUrl?: string | undefined;
}`

`LyraAudioPlayerTimeChangeDetail {
  readonly currentTime: number;
  readonly duration: number;
}`

`LyraAudioPlayerSeekDetail {
  readonly currentTime: number;
}`

`LyraAudioPlayerRateChangeDetail {
  readonly rate: number;
}`

`LyraAudioPlayerTrackChangeDetail {
  readonly previousIndex: number;
  readonly currentIndex: number;
  readonly item: LyraAudioPlayerItem | null;
}`

`LyraAudioPlayerErrorDetail {
  readonly code: LyraAudioPlayerErrorCode;
  readonly error: unknown;
}`

**Pure helpers (granular import from `@aceshooting/lyra-ui/components/lr-audio-player.js`):**

- `snapshotAudioPlayerItems(value: unknown): readonly LyraAudioPlayerItem[]`
- `normalizePlaybackRates(value: unknown): readonly number[]`
- `resolveEndedTransition(itemCount: number, activeIndex: number, repeat: LyraAudioPlayerRepeat): LyraAudioPlayerEndedTransition`
- `resolveAdjacentTrackIndex(itemCount: number, activeIndex: number, direction: 'previous' | 'next', repeat: LyraAudioPlayerRepeat): number`
- `AUDIO_PLAYER_REPEATS`, `AUDIO_PLAYER_PRELOADS`, `DEFAULT_PLAYBACK_RATES`,
  `DEFAULT_SKIP_BACKWARD_SECONDS`, `DEFAULT_SKIP_FORWARD_SECONDS`

**Events:**

- `lr-play` (`CustomEvent<null>`) — bubbles and composes (non-cancelable); playback started.
- `lr-pause` (`CustomEvent<null>`) — bubbles and composes (non-cancelable); playback paused, or ended because
  its source was cleared or replaced. A playlist that goes on with another track sends none.
- `lr-ended` (`CustomEvent<null>`) — bubbles and composes (non-cancelable); active track ended.
- `lr-time-change` (`CustomEvent<LyraAudioPlayerTimeChangeDetail>`) — bubbles and composes
  (non-cancelable); `{ currentTime, duration }`.
- `lr-seek` (`CustomEvent<LyraAudioPlayerSeekDetail>`) — bubbles and composes (non-cancelable);
  `{ currentTime }`.
- `lr-rate-change` (`CustomEvent<LyraAudioPlayerRateChangeDetail>`) — bubbles and composes
  (non-cancelable); `{ rate }`.
- `lr-track-change` (`CustomEvent<LyraEventDetailSnapshot<LyraAudioPlayerTrackChangeDetail>>`) —
  bubbles and composes (non-cancelable); `{ previousIndex, currentIndex, item }` with a frozen
  detached `item` snapshot.
- `lr-playlist-end` (`CustomEvent<null>`) — bubbles and composes (non-cancelable); final track
  finished with `repeat="none"` and auto-advance enabled.
- `lr-close` (`CustomEvent<null>`) — bubbles and composes (non-cancelable); optional close button
  activated.
- `lr-render-error` (`CustomEvent<LyraAudioPlayerErrorDetail>`) — bubbles and composes (non-cancelable);
  `{ code, error }` with `code` `'unsafe-src' | 'load-failed' | 'playback-failed'`. Raw
  `error.message` values are never rendered into the DOM.

**Slots:** `header`, `actions`.

**CSS parts:** `base`, `audio`, `header`, `title`, `subtitle`, `controls`, `transport`,
`play-button`, `skip-backward-button`, `skip-forward-button`, `previous-button`, `next-button`,
`progress`, `seek`, `time-current`, `time-duration`, `rate-select`, `volume-control`,
`mute-button`, `volume`, `download-button`, `close-button`, `empty`, `error`, `playlist`,
`playlist-item`, `playlist-index`, `playlist-title`, `playlist-meta`, `playlist-duration`.

**CSS states:** `:state(playing)`, `:state(muted)`, `:state(error)`, `:state(empty)`,
`:state(compact)`.

**CSS custom properties:** `--lr-audio-player-bg` (`var(--lr-color-surface)`),
`--lr-audio-player-border-color` (`var(--lr-color-border)`),
`--lr-audio-player-radius` (`var(--lr-radius-container)`),
`--lr-audio-player-padding` (`var(--lr-space-m)`),
`--lr-audio-player-accent` (`var(--lr-color-brand)`),
`--lr-audio-player-playlist-max-height` (`var(--lr-size-18rem)`),
`--lr-audio-player-item-hover-bg`, `--lr-audio-player-item-active-bg`,
`--lr-audio-player-item-current-bg` (`var(--lr-color-brand-fill-quiet)`),
`--lr-audio-player-item-current-border-color` (`var(--lr-color-brand)`). Icon buttons also honor
the shared icon-button tokens: `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`,
`--lr-icon-button-active-bg`, `--lr-icon-button-border`, `--lr-icon-button-hover-border`,
`--lr-icon-button-active-border`, `--lr-icon-button-color`, `--lr-icon-button-hover-color`,
`--lr-icon-button-active-color`, and `--lr-icon-button-radius`.

**Optional peer deps:** none.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-audio-player.js';
</script>

<lr-audio-player
  src="/audio/chapter-01.mp3"
  heading="Chapter 1: Into the North"
  subtitle="The Winter Chronicles"
  skip-backward-seconds="15"
  skip-forward-seconds="30"
  with-download
></lr-audio-player>
```

**Playlist example:**

```ts
import '@aceshooting/lyra-ui/components/lr-audio-player.js';
import type { LyraAudioPlayer } from '@aceshooting/lyra-ui/components/lr-audio-player.js';

const player = document.querySelector<LyraAudioPlayer>('lr-audio-player')!;
player.items = [
  { id: 'ch-1', src: '/audio/ch1.mp3', title: 'Chapter 1: Prologue', artist: 'A. Writer', duration: 312 },
  { id: 'ch-2', src: '/audio/ch2.mp3', title: 'Chapter 2: Departure', artist: 'A. Writer', duration: 485 },
];
player.repeat = 'all';
player.currentTime = 45;
```

**Opt-in Media Session API:** `mediaSession: LyraMediaSessionInput = null` (property only)
defaults to disabled with zero `navigator.mediaSession` writes. Set `true` to enable with fallback
metadata from the active track (`activeItem.title`, `activeItem.artist`, `activeItem.album`) or
single-track `heading`/`subtitle`/host `aria-label`, or pass a `LyraMediaSessionConfig`
(`{ title?, artist?, album?, artwork?, skipSeconds? }`) to override individual fields and supply
sanitized artwork entries (allowlisted URLs and `data:image/*`, capped at 16 entries). When
`skipSeconds` is omitted, `seekbackward` and `seekforward` default to `skipBackwardSeconds`.
Starting playback claims Media Session ownership, publishes `MediaMetadata`, syncs finite
`setPositionState()`, and registers `play`, `pause`, `seekbackward`, `seekforward`, and `seekto`
(using `fastSeek` when available), plus `previoustrack` and `nexttrack` whenever an adjacent
playlist track is reachable (honoring `repeat`). Metadata, handlers, and position state stay synced
across seeks, rate changes, track switches, and metadata updates, and clear cleanly on disable,
empty playlist/source, or disconnect without clobbering a newer active player.

**Known gotchas:**

- **Synchronous locked-screen advancement:** When the native `<audio>` element fires `ended` and
  `without-auto-advance` is not set, `<lr-audio-player>` assigns the next track's validated URL to
  `audio.src` and invokes `audio.play()` synchronously inside the `ended` callback rather than
  deferring to a microtask. A track or source that an `lr-ended` listener chooses (`goTo()`,
  `activeIndex`, `items` or `src`) wins: the player then does not advance. It stays paused until
  `play()`, which the listener can call right away.
- **Unsafe URLs fail closed:** Non-allowlisted `src` values (such as `javascript:`) never reach the
  native `<audio>` element and report `code: 'unsafe-src'`. Download links are independently gated
  through `safeDownloadHref()`.
- **Compact 320px layout:** Below `30rem`, the inline volume range slider hides while keeping the
  mute button and full hit-area transport controls accessible without horizontal overflow.
