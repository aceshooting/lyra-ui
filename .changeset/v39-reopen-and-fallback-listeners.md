---
"@aceshooting/lyra-ui": patch
---

- `lr-responsive-panel`, `lr-widget` in fullscreen and `lr-document-viewer`: a listener that opens the component again while it closes no longer loses the control that opened it. The focus returns there at the final close. `lr-document-viewer` also shows its dialog again. `lr-widget` also keeps the scroll position from before fullscreen.
- `lr-audio-player`, `lr-av-player`, `lr-video` and `lr-audio-waveform` announce a failed source after `lr-render-error`, and only if the listener did not retry, set another source or remove the player.
