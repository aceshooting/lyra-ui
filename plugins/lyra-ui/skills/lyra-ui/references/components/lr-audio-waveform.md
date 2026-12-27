<!-- GENERATED from llms/media/lr-audio-waveform.md -->

# `lr-audio-waveform`

- **Import** `import '@aceshooting/lyra-ui/components/lr-audio-waveform.js';` (stable alias, registers tag)
- **Class** `LyraAudioWaveform`, unregistered from `@aceshooting/lyra-ui/components/media/audio-waveform/audio-waveform.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `experimental` since `36.2.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 18 parts, 21 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-audio-waveform`

A compact player for one audio clip: its waveform, a play/pause button, seeking along the waveform,
and an optional trim selection (start and end handles) whose range the host reads. Playback runs on
a native `<audio>` element without browser chrome, attaches to an external host-owned
`HTMLMediaElement` via `media`, or runs in controlled/presentational mode via `duration`,
`currentTime` (`current-time`) and cancelable `lr-seek-request` (with `without-controls` to omit the
built-in controls row). Nothing is edited or exported: the component reports the selected range and
the host does the cutting. Use `lr-av-player` for a transcript-synced recording player with native
controls, and `lr-audio-visualizer` for live microphone input.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-audio-waveform.js';
</script>

<lr-audio-waveform src="/clips/take-3.mp3" decode trim trim-start="1.5" trim-end="9"></lr-audio-waveform>
<script type="module">
  const player = document.querySelector('lr-audio-waveform');
  player.addEventListener('lr-trim-change', (event) => {
    saveCut(event.detail.start, event.detail.end); // seconds
  });
</script>
```

**Waveform source.** `peaks` (property only, `readonly number[]`, default empty) takes normalized
`0..1` amplitudes spanning the whole clip, at most 65,536; a non-finite entry reads as silence in its
own position, and a longer array is rejected and shown as unavailable. Assign a new array to change
it. With `decode` (default `false`) and no `peaks`, the component derives peaks in the browser once
the clip's metadata has loaded and the element is on screen: it reads the bytes again (`data`
directly, `src` through the safe-fetch gate) under the `maxBytes` (`max-bytes`) ceiling (default `26214400`,
25 MiB; at most 250 MiB) and decodes them in an `OfflineAudioContext`, which never makes sound. A
clip longer than 15 minutes is not decoded, nor more than 4 MiB of a clip whose duration the browser
reports as unknown. `lr-peaks-load` (`detail: { peaks, duration }`) hands the
result over so the host can cache it and pass `peaks` next time. Without either, a plain rail stands
in for the waveform.

**Sources and modes.** `media` (property only, `HTMLMediaElement | null`, default `null`) binds to
an external host-owned `<audio>` or `<video>` element and takes precedence over `src` and `data`
for playback without rendering an internal `<audio>` element. The host retains ownership: the
component never overwrites the external element's `muted`, `loop`, `volume` or `playbackRate`, and
never calls `pause()` or `load()` when `media` is swapped, cleared or disconnected (only detaching
its own listeners). Observing `emptied` resets player state for a new track without touching the
external element. `src` (default `''`) is validated before it reaches the internal `<audio>`
element; an unsafe URL shows the error state. `data` (property only, `Blob | ArrayBuffer | null`,
default `null`) plays local bytes, such as a recorder `Blob`, and takes precedence over `src`.
`preload` is `none`, `metadata` (default) or `auto`; with `none` neither metadata nor a decode
loads until playback. Without `media`, `src` or `data`, setting `duration` (default `0`, seconds)
and `currentTime` (`current-time`, default `0`, seconds) — optionally with `peaks` — runs in
controlled mode: play controls stay inactive while seeking and trimming remain active whenever
`duration > 0`. `withoutControls` (`without-controls`, boolean, reflected, default `false`) omits
the `controls` part (play button, time text and selection text) so the host can render its own
transport chrome.

**Trim.** `trim` (default `false`) shows two slider handles. The range is `trimStart` (`trim-start`,
default `0`) to `trimEnd` (`trim-end`, default `null`, the end of the clip), in seconds; `trimRange` returns the effective
`{ start, end }`. Handles move in `trimStep` (`trim-step`) increments (default `0.1`) and stay at least one step
apart; a selection already narrower than one step can only widen, never pushing a handle backwards.
An inverted pair (`trimStart` after `trimEnd`) shows as the ordered range, and moving either handle
rewrites the other property to the value it shows, so that handle stays put. Dragging reports `lr-trim-input` live and `lr-trim-change` once on release; keyboard changes
commit on key release or blur. A cancelled pointer restores the range it started from. Programmatic
writes are silent. Replacing the active clip resets the range unless the same update also
writes it. Changing the fallback `src` while local `data` is present preserves the selection and waveform. While trimming, playback starts at the selection start when the playhead is outside it,
stops at the selection end, and with `loop` (default `false`) repeats the selection. Grabbing a
handle never moves it; only dragging does.

**Playback API.** `play()` (returns the native promise), `pause()`, `toggle()`, `seek(seconds)`
(emits cancelable `lr-seek-request`; unless prevented, seeks and reports `lr-time-change`), `reload()`
(retries a failed clip or decode, stopped at the start; with external `media`, re-syncs state
without calling `media.load()` and retries `decode` if owned `src` or `data` is present; called
while detached it waits for the next connection), `currentTime` (`current-time`, default `0`;
silent seek, clamped to `[0, duration]` in controlled mode or `>= 0` while `duration` is `0`), and
`duration` (default `0`, seconds; reads finite media duration, else decoded duration, else
host-supplied `duration`; shrinking it clamps `currentTime` in controlled mode). Read-only
`paused`. `muted` (default `false`) mutes the internal audio element. `disabled` (default `false`)
blocks the play button, seeking and trimming. `label` names the player group when the host has no
`aria-label`; omitted, it is the localized "Audio player". `focus()` moves to the play button (or
the `seek` slider when the button is disabled or omitted by `without-controls`) and `click()`
activates the play button when present. A detached host refuses `play()`, `toggle()` and `click()`.

**Time axis and keyboard.** The track is a physical left-to-right time axis in every text direction,
like native media controls, so ArrowLeft and ArrowRight move earlier and later under `dir="rtl"`
too. On the seek slider, arrows step a twentieth of the clip (at most five seconds), Page keys a
tenth, Home and End the ends, and Space toggles playback. On a trim handle, arrows step `trim-step`,
Page keys ten steps, Home and End the reachable bounds.

**Accessibility.** The seek slider and both handles are separate sliders whose `aria-valuetext` is
time text (the handles show tenths of a second for the default step, and so does the position of a
clip shorter than 20 seconds). The visible position,
duration and selection text form the text alternative. A media failure is announced assertively
once and a waveform failure politely once; playback is never announced. Under reduced motion the
playhead steps with the media's time updates instead of every animation frame.

**States.** No `media`, `src`, `data`, `peaks` and `duration === 0` shows the `empty` notice. A
clip that cannot play shows `error` and disables playback. A waveform that is decoding or
unavailable shows `waveform-status`; playback keeps working. A clip whose duration the browser
reports as unknown (some streams and recorder output) keeps seeking and trimming disabled until a
finite duration arrives or a decode supplies one.

**Events:** `lr-load` (`{ duration }`), `lr-play`, `lr-pause`, `lr-seek-request` (`{ currentTime }`,
cancelable; preventing it leaves the current position unchanged and suppresses its time-change
notification), `lr-time-change` (`{ currentTime }`, at most four per second while playing plus one
per seek), `lr-trim-input` and `lr-trim-change` (`{ start, end }`), `lr-peaks-load`
(`{ peaks, duration }`), `lr-render-error` (`{ error, source }` with `source` `'media'` or
`'waveform'`). Only `lr-seek-request` is cancelable. The native `ended`, `error`, `loadedmetadata`,
`pause`, `play`, `timeupdate` and `volumechange` events are relayed from the host without bubbling.

**CSS parts:** `base`, `track`, `waveform`, `waveform-played`, `rail`, `rail-played`, `selection`,
`playhead`, `seek`, `trim-start`, `trim-end`, `controls`, `play-button`, `time`, `selection-text`,
`empty`, `error`, `waveform-status`.

**CSS custom properties:** `--lr-audio-waveform-height` (track block size, default
`var(--lr-size-4rem)`), `--lr-audio-waveform-track-bg`, `--lr-audio-waveform-wave-color`,
`--lr-audio-waveform-played-color`, `--lr-audio-waveform-playhead-color`,
`--lr-audio-waveform-selection-bg`, `--lr-audio-waveform-handle-color`,
`--lr-audio-waveform-handle-hover-color`, `--lr-audio-waveform-handle-active-color`,
`--lr-audio-waveform-seek-hover-bg`, `--lr-audio-waveform-seek-active-bg`. Canvas colours resolve
from the live theme, including forced colours. The play button follows the shared icon-button tokens:
`--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`,
`--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`,
`--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color` and
`--lr-icon-button-radius`.

Types: `LyraAudioWaveformPreload`, `LyraAudioWaveformErrorSource`, `LyraAudioWaveformRange`.
- **`components-media-audio-waveform-audio-waveform-contracts`** — The selected interval in seconds.
  Import: `@aceshooting/lyra-ui/components/media/audio-waveform/audio-waveform.class.js`.
  `LyraAudioWaveformRange {
    readonly start: number;
    readonly end: number;
  }`
