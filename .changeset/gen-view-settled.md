---
'@aceshooting/lyra-gen': minor
---

fr_I6wuAaace0fk-ilQ6Otr9g: `lr-gen-view` fires `lr-gen-settled` (new `LyraGenSettled` detail `{ surfaceId, revision,
outcome }`, `LyraGenSettledOutcome`) once per committed document revision when it ends: `ready` (after `lr-gen-ready`),
`error` (rejected, or a load or child update failed), `interrupted` (the element was disconnected first) or `superseded`
(another document replaced it first). `await view.whenSettled(revision?)` resolves with the same detail, immediately for a
revision that already ended, and `superseded` for a lower revision that never rendered; it never rejects. Replaces polling
`status` and `document.revision`. Streaming `partial` previews do not settle. Existing events are unchanged.
