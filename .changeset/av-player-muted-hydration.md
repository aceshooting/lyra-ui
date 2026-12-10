---
"@aceshooting/lyra-ui": patch
---

Fix `lr-av-player` hydration: the server render serialized the native `muted` property as `muted="true"` and each unselected playback-rate option as `selected="false"`, attributes a client render never has, so hydration diverged. The muted state is applied through the media controller and the server writes `selected` only on the current rate option.
