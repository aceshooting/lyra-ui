---
'@aceshooting/lyra-ui': minor
---

New `lr-audio-waveform`: a compact player for one audio clip with its waveform, play/pause, seeking along the waveform and an optional trim selection whose range the host reads through `trimRange` and the `lr-trim-input`/`lr-trim-change` events. Peaks come from the `peaks` property or, with `decode`, from an in-browser decode bounded by `max-bytes`; local recordings play from `data`. Nothing is edited or exported.
