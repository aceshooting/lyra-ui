---
"@aceshooting/lyra-ui": patch
---

Keep the value and form entry of `lr-search-query-input` in sync when a facet key changes case. Leaving the field through a control in the `start` or `end` slot now commits the draft, closes suggestions and sends `blur`.
