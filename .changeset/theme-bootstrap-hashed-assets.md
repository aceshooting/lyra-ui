---
'@aceshooting/lyra-ui': minor
---

`lyraThemeBootstrapPlugin()` builds now emit the classic bootstrap and the optional look and granular sheets under the application's `assetFileNames` pattern (content hashed by default), so an upgrade never serves a cached older script, and the injected tag references the final files. The sheet URLs reach the loader through a new `data-lr-optional-sheet-files` map. The development server keeps its stable routes, and an explicit `fileName` still pins a fixed script name. The new `api.scriptIntegrity()` method and `lyraThemeBootstrapIntegrity()` export return the script's `sha256-` value for a CSP hash, and `integrity: true` adds it to the external tag. Each composed part (`before`, the bootstrap, its helpers, `after`) now runs in its own `try` block, so an exception in an application hook no longer skips the first-paint restore.
