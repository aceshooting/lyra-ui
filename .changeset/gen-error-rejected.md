---
'@aceshooting/lyra-gen': minor
---

`lr-gen-error` details carry `rejected` and `isolated` (typed as the new exported
`LyraGenErrorDetail`). An accepted view whose component-local defects were contained by
`recovery="isolate"` still emits the event with its warnings, now with `rejected: false` and the
replaced node ids in `isolated`; a rejected view or state, a failed load or a refused action carries
`rejected: true` and an empty `isolated`. Hosts should check `rejected` (or `status`) before treating
`lr-gen-error` as a failure. Failure-category callbacks fire as before.
