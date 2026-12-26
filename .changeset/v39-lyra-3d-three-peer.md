---
'@aceshooting/lyra-3d': major
---

Moved `three` (`>=0.188.0 <1`) from `dependencies` to an optional peer dependency (`peerDependencies` and `peerDependenciesMeta.three.optional: true`).

- Applications using only the zero-Three entries (`@aceshooting/lyra-3d/graph-gl2`, `@aceshooting/lyra-3d/graph-layout`, `@aceshooting/lyra-3d/xr`) no longer install `three`.
- Applications opting into Three.js-backed entries (`@aceshooting/lyra-3d/core`, `@aceshooting/lyra-3d/graph`, `@aceshooting/lyra-3d/points`, `@aceshooting/lyra-3d/panorama`, `@aceshooting/lyra-3d/model`, `@aceshooting/lyra-3d/map`) must install `three` (`>=0.188.0 <1`) alongside `@aceshooting/lyra-3d`.
