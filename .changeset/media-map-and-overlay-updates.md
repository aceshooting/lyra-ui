---
'@aceshooting/lyra-ui': patch
'@aceshooting/lyra-map': patch
---

The new `lr-audio-player` accepts `play()` during its first render. Pausing, toggling again or removing the player cancels a waiting start. `lr-av-player` reports cue failures during playback and drops notices for sources that have already changed.

Maps apply zoom limits to archives with an unspecified maximum and handle style changes while the previous style is still loading.

Context menus keep the latest opening request while their dropdown loads and track form anchors even when fields share names with browser methods. Sheets and graphs keep keyboard focus on the intended control. Form summaries omit fields with no matching form.
