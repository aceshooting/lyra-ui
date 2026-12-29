---
'@aceshooting/lyra-ui': patch
'@aceshooting/lyra-map': patch
---

Audio players keep their controls when playback is requested during the first render. Pausing, toggling again or removing the player cancels a waiting start. Players report cue failures during playback and drop notices for sources that have already changed.

Maps clear image warnings when reopened, apply zoom limits to archives with an unspecified maximum, and handle style changes while the previous style is still loading.

Context menus keep the latest opening request while their dropdown loads and track form anchors even when fields share names with browser methods. Sheets and graphs keep keyboard focus on the intended control. Form summaries omit fields with no matching form.
