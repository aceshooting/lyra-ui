---
"@aceshooting/lyra-ui": patch
---

Harden the remaining conversation components: `lr-push-to-talk`, `lr-realtime-session` and `lr-stream-status` repair invalid reflected attributes written after mount, and push-to-talk releases the microphone even when the recorder throws on stop; `lr-selection-toolbar` stays visible and promoted after being moved while open; `lr-streaming-text`, `lr-suggestion-chips`, `lr-thread-list` and `lr-transcript-feed` tolerate empty or non-array inputs and failing callbacks, keep keyboard navigation, locale updates and sticky headers working in large and provider-backed thread lists, and show `Date` timestamps; `lr-typing-indicator`, `lr-usage-badge`, `lr-voice-picker` and `lr-widget-renderer` fix hydration naming, detached announcements, disabled previews, bound control values and stale render errors; `lr-bar-list` releases its hint tooltip cleanly and keeps the selected border on hover.
