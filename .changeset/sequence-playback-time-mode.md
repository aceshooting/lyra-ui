---
'@aceshooting/lyra-ui': minor
---

`<lr-sequence-playback>` gains an opt-in time mode. A positive `duration-ms` makes the slider scrub a continuous `current-time-ms` position that playback advances in real time, with a localized elapsed/total readout (the new `time` part, `m:ss` or `h:mm:ss`) that is also the slider's value text. Arrow keys seek by `seek-step-ms`, Page Up/Down by a larger step and Home/End to the ends. `playback-rate` scales playback in both modes, and `with-rate` adds a rate choice (the new `rate` part) from `rates` (default `[0.5, 1, 1.5, 2]`). New `lr-sequence-seek` (`{ timeMs }`) and `lr-sequence-rate` (`{ rate }`) events and a `seek()` method complete the surface. `bindSequencePlayback()` now tracks the clock position continuously, forwards seeks and rate choices to the clock, and reports the clock's rate. Without `duration-ms` the control behaves exactly as before.

A clock with a nonzero duration can play and seek in time mode even when its item index is empty.
