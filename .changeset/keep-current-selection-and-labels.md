---
"@aceshooting/lyra-ui": patch
---

- `lr-source-picker` and `lr-retrieval-results` report the final selection when a listener replaces the available items. Returning to local results also clears selections that only existed in the provider.
- `lr-source-picker` keeps focus where a listener moved it and ignores bulk actions when the set of sources changed before activation.
- `lr-graph-legend` ignores clicks on removed types and announces the current label for types that remain.
- `lr-gauge` keeps an explicit `aria-label` even when it matches the caption at the time it is set.
