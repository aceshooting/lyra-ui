---
"@aceshooting/lyra-ui": patch
---

Queued searches in `lr-document-compare` no longer run against a replacement diff. In `lr-pptx-viewer`, starting another search from a diagnostic listener preserves its matches, and each new search clears previous highlights only once.
