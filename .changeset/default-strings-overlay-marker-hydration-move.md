---
"@aceshooting/lyra-ui": patch
---

Fix overlay, hydration and loading edge cases in the shared runtime:

- While a nonmodal overlay is open, its host, and each shadow or slot boundary between it and the document, carries `data-lr-open-overlay-descendant="open"`. The attribute is removed (or the author's previous value restored) when the overlay closes.
- A server-rendered element moved within the same task as its hydrating update (disconnected and reconnected before the post-hydration correction runs) now still applies its browser-only state and corrective render after reconnecting.
- `beginAbortableLoad()` now also aborts a load that an abort listener started reentrantly, so no superseded load stays live.
