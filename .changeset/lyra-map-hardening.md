---
'@aceshooting/lyra-map': patch
---

Hardens scene layers, terrain sampling, prepared layers and style preparation.

Scene bridge: terrain sampling no longer saves and restores the full WebGL state for fence polls and buffer readback, and cancelling a sample batch does no GL work. Disposing, hiding or replacing a bridge from inside a native callback defers the cleanup until that callback returns. A refused terrain registration keeps the previous packet's registrations, a restored context waits for a pending style, and visibility tracking follows the canvas when another document adopts it.

Custom layers: a failed installation is reported once instead of being retried on every frame, a preparation that fails after its style changed releases everything it created, native lookups that throw stay isolated, and an unusable pixel ratio falls back to one. An invalid `setInteraction()` value keeps the last accepted state. The `SceneBridge` type no longer lists `setInteraction()`: the bridge never had that method, so a call always threw. `SceneLayer` still has it.

Prepared layers now always land directly beneath their anchor when anchored and unanchored layers are mixed, and `@aceshooting/lyra-map/testing` uses the same order and refuses the same unknown anchors and cycles. Style requirements are copied with cycle, depth and accessor checks before an empty style is created, and a superseded style diff no longer records its URL or fonts.

Scene descriptors created in another window are accepted, and marker, terrain-point and resource accounting is now incremental, so large packets no longer cost quadratic time.
