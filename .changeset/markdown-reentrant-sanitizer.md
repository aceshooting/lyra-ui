---
'@aceshooting/lyra-ui': patch
---

`lr-markdown` and `lr-markdown-core` no longer lose content in WebKit when an update runs during sanitization: a `<script type="text/markdown">` child is no longer overwritten by an older empty render, and `updateComplete` during progressive streaming now waits until the frame has rendered.
