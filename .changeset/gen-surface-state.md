---
'@aceshooting/lyra-gen': minor
---

`lr-gen-view` exposes the read-only `acceptedView` and `surfaceState` getters: the accepted view of
the current surface and revision and its frozen current binding state (surface id, revision, values,
dirty pointers and owners). The state follows edits, resets and revision reconciliation, reflects the
host's `bindingState` in controlled mode, and is `undefined` while the view is empty, rejected or only
a streaming preview. `exportViewData()` and `createModelContext()` also accept the element (or any
`LyraGenViewStateSource`) alone; `createModelContext()` then defaults `catalog` to the element's, and
both fail with `export.state` or `model-context.state` while nothing is accepted.
