---
"@aceshooting/lyra-ui": major
---

- `lr-pivot-table` no longer reads plain values that a record inherits from its prototype. Copy them into the record or set an `accessor` on the field. Class getters are still read.
- `LyraLogFilterChangeDetail` of `lr-log-viewer` requires `query` beside the deprecated `search`. TypeScript code that builds this detail, such as a test fixture, passes both. Listeners need no change.
