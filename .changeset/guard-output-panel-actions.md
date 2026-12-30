---
"@aceshooting/lyra-ui": patch
---

- `lr-stack-trace` ignores a frame activation from the previous trace while a replacement is rendering.
- `lr-browser-frame` stops dispatching `lr-stop` as soon as `withoutControls` is set.
- `lr-json-schema-viewer` ignores a node activation from the previous schema snapshot while a replacement is rendering.
