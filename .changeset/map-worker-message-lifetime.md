---
'@aceshooting/lyra-map': patch
---

Map workers now report message encoding and decoding failures to the caller and release pending requests. Preparing a style resolves layer references once across all workers.
