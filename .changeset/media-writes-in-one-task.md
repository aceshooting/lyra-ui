---
"@aceshooting/lyra-ui": patch
---

- `lr-attachment-chip`: a file set while its preview button is clicked is no longer reported with the URL of the previous file. A removed file is released from memory.
- `lr-audio-waveform`: `currentTime` or `seek()` right after a new `src` or `data` moves the new clip instead of the old one. Without audio, `currentTime` and `duration` can be set in either order.
- `lr-av-player`: a `mime-type` change that `kind` overrides no longer pauses playback or disables the timeline. The current cue of a slow cue source catches up during playback, and it is found again after a source change.
- `lr-image-comparer`: a fractional `position` is also the value of its slider. Pointer edits still give whole numbers.
- `lr-animation`: a form with fields named like DOM members, such as `animate`, is animated and accepted as `root`. Negative `iterations` play once, as documented.
