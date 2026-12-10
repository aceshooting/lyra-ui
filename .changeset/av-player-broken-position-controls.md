---
"@aceshooting/lyra-ui": patch
---

`lr-av-player` no longer lets WebKit's built-in media controls throw an uncaught `Temporal.Duration properties must be integers` error when a source fails to decode: once the native element reports a non-finite playback position, the player removes `controls` from `[part='media']` before the browser's controls read it, and restores them when the source changes.
