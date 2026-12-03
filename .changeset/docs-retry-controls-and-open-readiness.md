---
'@aceshooting/lyra-docs': patch
---

The DOCX editor now retries a format-panel or chart control whose lazy load failed (for example
after a dropped connection) the next time it is needed, instead of leaving it blank for the life of
the page. Opening a document waits on engine events with a coarse fallback check instead of a
frame-rate poll, and its 30-second limit now applies to a stalled open rather than to the whole
open, so a large document on a slow device or in a background tab is no longer failed while it is
still opening.
