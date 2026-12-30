---
"@aceshooting/lyra-ui": patch
---

`lr-knowledge-base` rejects actions from a replaced source row even if its ID is reused. `lr-retrieval-search` ignores stale chip removals while replacement filters are rendering. `lr-retrieval-results` now sends each row only its own expansion state and reuses the displayed order for numbering and focus recovery.
