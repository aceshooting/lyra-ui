<!-- GENERATED from llms/media/lr-video.md -->

# `lr-video`

- **Import** `import '@aceshooting/lyra-ui/components/lr-video.js';` (stable alias, registers tag)
- **Class** `LyraVideo`, unregistered from `@aceshooting/lyra-ui/components/media/video/video.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `experimental` since `8.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `@aceshooting/lyra-3d`, `dompurify` only for extra features — see `llms/peers.md`
- **Themeable via** 25 parts, 16 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `video-wrapper`: `--lr-video-radius`, `--lr-video-shadow`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-video`

Inline native video player with custom controls, safe declarative sources/tracks,
selectable captions, and bounded WebVTT thumbnail previews. It mirrors the public Web Awesome Video
API under the `lr-` prefix. Import the granular registration entry with
`import '@aceshooting/lyra-ui/components/lr-video.js'`.

**Optional panorama:** `projection: LyraMediaProjection = 'flat'` accepts `'flat'` or
`'equirectangular'`. Set `projection="equirectangular"` and `engine="webgl"` together to request
spherical rendering from optional `@aceshooting/lyra-3d/panorama`. The default
`engine: Engine3dPreference = 'builtin'` retains flat media. Invalid values normalize to defaults.
Missing companion, unavailable WebGL2, errors or context loss retain native flat media with
localized feedback. `lr-engine-fallback` carries `{ from, to, reason }`, where reason is
`'unavailable'`, `'unsupported'`, `'context-lost'` or `'error'`.

`panoramaCamera: LyraPanoramaCamera` (property only) defaults to
`{ yaw: 0, pitch: 0, fieldOfView: 75 }`. Yaw/pitch are radians; vertical fieldOfView is degrees,
clamped to 20–100. Authored writes are silent. Arrow keys look around (horizontal keys honor
RTL), +/- zoom, and Home resets. `lr-panorama-camera-change` carries `{ camera }` after gestures
or keyboard changes.

`hotspots: readonly LyraPanoramaHotspot[] = []` (property only) accepts
`{ id, yaw, pitch, label? }`, with radians and pitch within ±π/2. Invalid rows are omitted;
first valid unique ID wins. Reassign after changes. A visible keyboard alternative pages 200
hotspots with arrows, Home/End and Previous/Next navigation. `lr-panorama-hotspot-select` carries
`{ hotspot, id, index }`.

When progress is unavailable, the disabled native range input and its visible timeline track retain
resting paint under hover and press. Once media duration makes progress available, the track retains
its token-driven hover and press feedback.

**Properties:** `autoplay: boolean = false`, `autoplayMuted: boolean = false` (attribute
`autoplay-muted`; skipped while the user prefers reduced motion), `autoplayOnVisible: boolean = false` (attribute `autoplay-on-visible`),
`controls: 'none' | 'standard' | 'full' = 'standard'`, `currentTime: number = 0` (attribute
`currentTime`; HTML exposes it as lowercase `currenttime`, with legacy `current-time` also
accepted; set together with a new `src`, it is the start position of that source), `duration: number = 0` (live/read-only in normal use), `iconLibrary: string =
'system'` (attribute `icon-library`), `loop: boolean = false`, `muted: boolean = false`,
`readonly playing: boolean` (live state reflected as the `playing` attribute; drive it with `play()`
and `pause()`, since assigning it throws in strict-mode code), `poster: string = ''`, `preload: 'auto'
| 'metadata' | 'none' = 'metadata'`, `playbackRate: number = 1` (attribute `playback-rate`;
clamped to the native `0.0625..16` range, removing the attribute restores `1`, and native rate
changes update it, matching `lr-av-player`), `src: string = ''`, `thumbnails: string = ''`, `title: string = ''`, `volume: number = 1`, and
`mediaSession: LyraMediaSessionInput = null` (attribute: false). The private native `<video>` always carries `playsinline`; native
browser controls stay disabled because the selected Lyra preset owns the control surface.
`autoplayOnVisible` does not start a video merely because it is visible: it pauses a currently
playing video when it leaves view and resumes only that visibility-owned pause when it returns.
Turning the property off while such a pause is pending resumes immediately; observer rebuilds,
temporary disconnects, reconnects, and same-origin adoption preserve the pending ownership. An
explicit user/API pause or source reload/change revokes it so later visibility changes cannot
restart user-stopped media.

`controls="standard"` renders play/pause, timeline and elapsed/duration labels, volume/mute,
available captions, and capability-gated fullscreen. `controls="full"` adds playback rate and
capability-gated picture in picture. `controls="none"` removes the control bar but leaves the
poster and active caption overlays available. Fullscreen/PiP/caption affordances are feature-gated
instead of browser-name-gated and are probed through the concrete native element's current owner
realm. While the poster is visible, its button is the only exposed play action; the ordinary
control-bar play toggle is hidden until the poster is dismissed.

**Player sizing:** `aspectRatio: 'fixed' | 'auto' = 'fixed'` (`aspect-ratio`, reflected) uses
`--lr-video-aspect-ratio` (falling back to legacy `--aspect-ratio`, default `16 / 9`) by default. In `auto`, the player adopts the native video's display dimensions
when metadata arrives and updates on native video resize. It uses the CSS ratio while those
dimensions are unavailable. `fit: 'default' | 'contain' = 'default'` (reflected) controls how the
player fills its allocation. `contain` centers the player within the available width and height
while preserving its ratio. Give the stage a definite block size to bound the height. For an
absolutely positioned player, set both block insets to reserve space above and below the video.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-video.js';
</script>

<div style="block-size: 16rem;">
  <lr-video src="/clips/portrait.mp4" aspect-ratio="auto" fit="contain" controls="full"
    title="Portrait clip"></lr-video>
</div>
```

**Methods:** `getState(): LyraVideoState` returns a fresh synchronous
`{ playing, currentTime, duration, volume, muted, playbackRate }` snapshot. `VideoState` is its
deprecated alias.
`getVideoElement(): HTMLVideoElement | undefined` returns the private native element after mount;
`play(): Promise<void>` applies a pending source assignment before starting native playback and
returns the native promise, including any rejection. While the player is not in a document it resolves
without playing. It also applies pending media when called
on a connected player before its first render settles. On a server-rendered player whose code
is still loading, it waits for the first update and then plays; `pause()` ends that request, and so does
a source that differs by then. Call `player.play()` immediately after
assigning `player.src` from a click handler and handle rejection as usual. `pause()`,
`togglePlay()` (alias `toggle()`, matching `lr-av-player`), `toggleMute()`, `seek(time)`, `setPlaybackRate(rate)`, and `setVolume(volume)` proxy
finite, clamped media state; `requestFullscreen()` and `exitFullscreen()` preserve the platform
promise/rejection and reject with an owner-realm `DOMException` named `NotSupportedError` when the
capability is absent. `load()` is a
Lyra extension that re-clones current light-DOM sources/tracks and restarts native resource
selection under a fresh event generation. `focus(options?)`, `blur()`, and `click()` forward to the
play/pause control. Under `controls="none"` that is the play button on a visible poster; without one
they do nothing.

**Events:** native `ended`, `error`, `loadedmetadata`, `pause`, `play`, `timeupdate`, and
`volumechange`, relayed exactly once from the host as native `Event` instances. They remain
non-bubbling, non-composed, and non-cancelable. Scrubbing the custom timeline also dispatches an
immediate host `timeupdate`, before a browser's eventual native seek notification. A non-empty `src`
or `<source>` set with no allowlisted URL never reaches the native element; the host still fires one
`error` `Event` of the same shape. That rejection and a native media error both show the localized
`[part="error"]` notice (key `avPlayerFailedToLoad`) and announce it assertively; new sources clear
it. Such a load failure also removes the poster overlay, whose play action could not recover the
media, so the notice and the control bar stay visible (focus on the poster play action moves to
the control-bar play toggle). The internal
play/pause control's `focus`/`blur` are relayed exactly once as owner-realm native `FocusEvent`s
(bubbling and composed, preserving `relatedTarget`).
When the play/pause button, the poster play action or `togglePlay()` has its playback request
rejected, `lr-render-error` (`detail: { error }`, the native rejection) is emitted and the localized
`error` part is shown and announced, as for a failed source; an interrupted request (`AbortError`)
is not reported, and visibility-driven resumes stay silent. `play()` itself returns the rejection.
With the optional panorama, `lr-panorama-camera-change` (`detail: { camera }`, after a user gesture or
keyboard change), `lr-panorama-hotspot-select` (`detail: { hotspot, id, index }`) and
`lr-engine-fallback` (`detail: { from, to, reason }`) are emitted; none is cancelable.

**Slots:** the default slot accepts direct `<source>` and `<track>` children;
`controls-after-play`, `controls-start`, `exit-fullscreen-icon`, `fullscreen-icon`, `mute-icon`,
`pause-icon`, `play-icon`, `poster-icon`, and `volume-icon` customize the control surface. Consumer
source/track nodes remain in light DOM: the component inserts fresh private clones containing only
safe URL, source (`type`, `media`), and track (`kind`, `srclang`, `label`, `default`) attributes.
The seven `*-icon` slots are decorative glyph overrides: assigned content renders in an inert,
`aria-hidden`, pointer-transparent visual layer beside the named native button, never inside its
flat-tree descendants. An accidentally supplied link, button, or input therefore cannot create a
nested action or second keyboard stop. `controls-start` and `controls-after-play` remain ordinary
composition slots and may intentionally contain interactive controls.

A non-blank host `aria-label` names the whole player: the host takes a `region` role to carry it,
and the private native video receives the localized player-purpose name (key `videoPlayerLabel`).
Without one, the native video is named by `title` (attribute or property alike), falling back to
that localized name; whitespace-only values count as absent. An explicitly empty host `aria-label`
is preserved exactly as an empty native-video name. Caption/subtitle tracks
selected for Lyra's custom overlay use native `mode="hidden"`, keeping cue activity available
without asking the browser to paint a duplicate native caption layer.

**CSS parts:** `base`, `video-wrapper` and `player` (aliases on the same root node), `caption`,
`caption-overlay`, `controls`, `controls-overlay`, `error`, `poster-overlay`, `poster-play-button`,
`progress`, `thumbnail`, `timeline`, `timeline-indicator`, `timeline-thumb`, `timeline-track`,
`video` (also `body`, an alias on the same media element), and `video-title-overlay`.
Panorama parts (with `projection="equirectangular"`): `panorama` (the keyboard-operable spherical
viewport), `panorama-engine` (the optional renderer container), `panorama-notice` (localized
renderer loading or fallback feedback), `panorama-hotspots` (the paginated hotspot alternative)
with one `panorama-hotspot` button per hotspot, and `panorama-page` (a hotspot page action).

The `progress` range carries `aria-label` and a localized `{current} of {duration}`
`aria-valuetext` (key `avPlayerPosition`, shared with `lr-av-player`) built from the same
locale-formatted clock times as the visible labels, so assistive technology announces a time rather
than a raw number of seconds; the value text is the only description, so it is spoken once. The
volume range's `aria-valuetext` is its locale-formatted percentage. Before duration is available,
the same range remains in the DOM as a disabled `0..0` control with its value text intact,
avoiding a disappearing/reappearing semantic target.

**Themeable custom properties:** `--lr-video-aspect-ratio` (default `16 / 9`, the fixed player
surface ratio and the fallback while auto dimensions are unavailable; legacy `--aspect-ratio`
accepted as fallback),
`--lr-video-radius` (default `var(--lr-radius)`, corner radius of `video-wrapper`),
`--lr-video-shadow` (default `none`, box shadow of `video-wrapper`),
`--lr-video-controls-bg` (default `var(--lr-color-overlay-strong)`; legacy `--controls-background`
accepted as fallback), `--lr-video-controls-color` (default `var(--lr-color-on-strong-overlay)`;
legacy `--controls-color` accepted as fallback), and
`--lr-video-poster-play-button-bg` (default `var(--lr-color-surface-overlay)`; legacy
`--poster-play-button-background` accepted as fallback). The canonical `--lr-video-*` tokens win
when both are set, while the unprefixed aliases remain as compatibility fallbacks. Lyra also supplies
`--lr-video-poster-play-button-hover-bg` (default is the existing hover color mix) and
`--lr-video-poster-play-button-hover-border-color` (default `var(--lr-color-brand)`), plus
`--lr-video-poster-play-button-active-bg` for its press. The control-bar buttons, selects and volume
take `--lr-video-controls-hover-bg`, `--lr-video-controls-hover-border-color` (default
`var(--lr-color-border-strong)`) and `--lr-video-controls-active-bg`; each press defaults to its hover
fill mixed one step further.

Caption and playback-rate selectors remain native `<select>` controls with decorative, pointer-inert
chevrons; their option foreground and background inherit `--lr-video-controls-color` (or legacy
`--controls-color`) and `--lr-video-controls-bg` (or legacy `--controls-background`). Controls,
elapsed/title text, caption text, and selectors consistently use the semantic strong-overlay
foreground. The fallback remains legible in light and dark themes.
The poster play button and its glyph instead default to `--lr-color-text` against their
`--lr-color-surface-overlay` surface. An explicit `--lr-video-controls-color` (or legacy
`--controls-color`) retains final precedence on both poster and overlay controls, and forced-colors
mode remains UA-owned.

**RTL behavior:** surrounding controls follow the inherited direction, while the elapsed-media axis
stays physical left-to-right. Native ArrowRight advances and ArrowLeft rewinds the timeline in both
LTR and RTL.

**Thumbnail security and lifecycle:** `thumbnails` is validated before `fetch()`, read through a
256 KiB byte ceiling, and parsed up to 2,000 cues. Cue image URLs are resolved relative to the VTT
file and validated again before reaching `<img>`; `#xywh=x,y,width,height` sprite fragments are
supported. A generation token is checked after every await, and changing `thumbnails` or
disconnecting prevents an older response from painting over newer state. Invalid, oversized,
failed, or empty thumbnail files fail closed to no preview; no caught remote error text is shown.
Wide previews scale to the player width while preserving the thumbnail or sprite crop’s aspect ratio.
Under a Content-Security-Policy the thumbnail VTT is fetched, so its origin belongs in `connect-src`;
the cue images it names load as `<img>` and need `img-src`.

```html
<lr-video controls="full" poster="/posters/demo.jpg" title="Product demo">
  <source src="/video/demo.webm" type="video/webm" />
  <source src="/video/demo.mp4" type="video/mp4" />
  <track
    src="/captions/demo-en.vtt"
    kind="captions"
    srclang="en"
    label="English"
    default
  />
</lr-video>
```

The picture-in-picture control stays available while a session is active, so it can always be
left even after entry is withdrawn. Thumbnail track timestamps follow the WebVTT grammar
(`mm:ss.ttt` or `hh:mm:ss.ttt`, minutes and seconds below 60); any other timing line skips its cue.
Thumbnail image URLs are checked against the video's own document.

**Opt-in Media Session API:** `mediaSession` defaults to `null` (disabled; zero
`navigator.mediaSession` writes). Assign `true` to use `title` and safe `poster` fallbacks or a
`LyraMediaSessionConfig` (`{ title?, artist?, album?, artwork?, skipSeconds? }`) for explicit
metadata and seek step. Artwork URLs are allowlisted (blocking executable schemes and non-image
`data:` URLs), capped at 16 entries, cloned, and frozen. Playback claims session ownership, syncs
finite `setPositionState()`, registers guarded `play`, `pause`, `seekbackward`, `seekforward`, and
`seekto` (`fastSeek` when available) handlers, and clears cleanly on disconnect or disable without
overwriting a newer owner. When nested inside an `<lr-video-playlist>` with Media Session enabled,
the playlist coordinates ownership and track navigation.
