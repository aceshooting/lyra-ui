## `lr-audio-waveform`

A compact player for one audio clip: its waveform, a play/pause button, seeking along the waveform,
and an optional trim selection (start and end handles) whose range the host reads. Playback runs on
a native `<audio>` element without browser chrome. Nothing is edited or exported: the component
reports the selected range and the host does the cutting. Use `lr-av-player` for a transcript-synced
recording player with native controls, and `lr-audio-visualizer` for live microphone input.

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

**Sources.** `src` (default `''`) is validated before it reaches the `<audio>` element; an unsafe
URL shows the error state. `data` (property only, `Blob | ArrayBuffer | null`, default `null`) plays
local bytes, such as a recorder `Blob`, and takes precedence over `src`. `preload` is `none`,
`metadata` (default) or `auto`; with `none` neither metadata nor a decode loads until playback.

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
(reports `lr-time-change`), `reload()` (retries a failed clip or decode, stopped at the start; called while detached it waits
for the next connection), and the `currentTime`
accessor (silent seek). Read-only `duration` (seconds; 0 while unknown) and `paused`. `muted`
(default `false`) mutes the audio. `disabled` (default `false`) blocks the play button, seeking and
trimming. `label` names the player group when the host has no `aria-label`; omitted, it is the
localized "Audio player". `focus()` moves to the play button and `click()` toggles playback. A
detached host refuses `play()`, `toggle()` and `click()`.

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

**States.** No source shows the `empty` notice. A clip that cannot play shows `error` and disables
playback. A waveform that is decoding or unavailable shows `waveform-status`; playback keeps working.
A clip whose duration the browser reports as unknown (some streams and recorder output) keeps seeking
and trimming disabled until a finite duration arrives or a decode supplies one.

**Events:** `lr-load` (`{ duration }`), `lr-play`, `lr-pause`, `lr-time-change` (`{ currentTime }`,
at most four per second while playing plus one per seek), `lr-trim-input` and `lr-trim-change`
(`{ start, end }`), `lr-peaks-load` (`{ peaks, duration }`), `lr-render-error` (`{ error, source }`
with `source` `'media'` or `'waveform'`). None is cancelable. The native `ended`, `error`,
`loadedmetadata`, `pause`, `play`, `timeupdate` and `volumechange` events are relayed from the host
without bubbling.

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
