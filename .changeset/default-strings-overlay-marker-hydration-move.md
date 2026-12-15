---
"@aceshooting/lyra-ui": patch
---

Public behavior notes for this release's runtime hardening:

- `LYRA_DEFAULT_STRINGS` is now frozen and typed `Readonly<Record<LyraMessageKey, LyraMessage>>`, and the plural message objects it shares with the per-family default constants are frozen too. Code that mutated the default catalog must register overrides with `registerLyraLocale()` or pass `.strings` instead.
- While a nonmodal overlay is open, its host, and each shadow or slot boundary between it and the document, carries `data-lr-open-overlay-descendant="open"`. The attribute is removed (or the author's previous value restored) when the overlay closes.
- A server-rendered element moved within the same task as its hydrating update (disconnected and reconnected before the post-hydration correction runs) now still applies its browser-only state and corrective render after reconnecting.
- `beginAbortableLoad()` now also aborts a load that an abort listener started reentrantly, so no superseded load stays live.
