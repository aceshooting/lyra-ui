---
'@aceshooting/lyra-3d': major
---

- **Breaking:** `@aceshooting/lyra-3d/graph-gl2` exports only `createEngine()`, `createGraphGl2Engine()` and the `GraphGl2*` types. The shader, buffer, camera and label helpers behind them were never meant to be called directly. Before: importing such a helper. After: `createGraphGl2Engine()`.
