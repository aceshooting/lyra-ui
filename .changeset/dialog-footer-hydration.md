---
"@aceshooting/lyra-ui": patch
---
`lr-dialog`, `lr-drawer`, `lr-tool-select-dialog` and `lr-tool-result-dialog` now reveal a slotted footer after server-rendered hydration instead of keeping it hidden, and a hydrated open `lr-tool-result-dialog` no longer fails its first update.
