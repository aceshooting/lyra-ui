---
"@aceshooting/lyra-ui": minor
---

`@aceshooting/lyra-ui/event-classes` exports `LyraStyleChangeEvent` and `LyraStyleFallbackEvent` for the `lr-style-change` and `lr-style-fallback` events on `window`, and `@aceshooting/lyra-ui/events` has both in its global event map. `instanceof` is true for the events that the style functions, the page bootstrap and `lr-style-panel` dispatch. `theme.js` exports the type `LyraStyleEventMap`.
