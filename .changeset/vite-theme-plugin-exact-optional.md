---
'@aceshooting/lyra-ui': major
---

`lyraThemeBootstrapPlugin()` now type-checks as a Vite `Plugin` under `exactOptionalPropertyTypes`. The `LyraThemeBootstrapPlugin` declaration widens its development-server request `url` and its `configResolved` `base` and `build` members to accept a property that is present but `undefined`, as Node's `IncomingMessage` and Vite's resolved config declare them.

Applications that call `lyraThemeBootstrapPlugin()` inside `defineConfig` can keep their existing configuration. Implementations and local declarations of `LyraThemeBootstrapPlugin` must accept `undefined` for those members.

In the Chromium quick benchmark, the 10,000-document filter took 112.6 ms median on the candidate and 96.3 ms on 33.11.0. An independent comparison with the same package and fixture bytes measured 128.7 ms and 129.2 ms respectively. Both runs retained all 10,000 documents and rendered 100 of the 1,000 matches. The closed combobox's update time at the 95th percentile increased by 1.3 ms for 1,000 options in the first run and by 0.1 ms in the repeat.
