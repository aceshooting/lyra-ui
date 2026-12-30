---
'@aceshooting/lyra-ui': patch
---

`lr-markdown` and `lr-markdown-core` now highlight fences using mixed-case grammar keys such as `MyJson`. Distinct lazy grammar keys that differ only by case no longer share a load when there is no lowercase entry.
