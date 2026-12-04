---
'@aceshooting/lyra-ui': minor
---

`lr-style-panel` reports a failed optional-sheet pick with a new `lr-style-error` event (`detail: { axis, value, error }`) and gains `retry(axis?)`, so a host no longer intercepts the internal controls to build its own retry map (fr_1AE4YvOpxVKZxg9fqZ-oqw).
