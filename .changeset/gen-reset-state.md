---
'@aceshooting/lyra-gen': minor
---

`lr-gen-view` resets bound dashboard controls, not only native forms (fr_x3C6w5WsIFgHLdAe9eN83A). New `resetState(pointers?)` resets every owned binding, or only the named state paths, to its accepted default (host `bindingState`, else the node's `props`, else the element's initial value), clears their dirty flags and publishes one `lr-gen-state-change` proposal; `reset()` now also resets bound controls outside any form after the native form resets. Controlled views still only propose.
