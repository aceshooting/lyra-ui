---
'@aceshooting/lyra-ui': major
---

`lyraThemeBootstrapPlugin()` now type-checks as a Vite `Plugin` under `exactOptionalPropertyTypes`. The `LyraThemeBootstrapPlugin` declaration widens its development-server request `url` and its `configResolved` `base` and `build` members to accept a property that is present but `undefined`, as Node's `IncomingMessage` and Vite's resolved config declare them.

This is the only breaking change in this major, and it is type-only: runtime behaviour is unchanged and nothing is removed or renamed. Code that only calls `lyraThemeBootstrapPlugin()` inside `defineConfig` needs no change. Code that implements or re-declares `LyraThemeBootstrapPlugin` itself must accept `undefined` for those members.
