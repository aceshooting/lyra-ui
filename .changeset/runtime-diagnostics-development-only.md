---
'@aceshooting/lyra-ui': patch
---

The `[lr-runtime-duplicate]` and `[lr-runtime-diagnostic-unavailable]` console warnings now appear only in development builds, like every other Lyra diagnostic. Production bundles no longer carry their code or text. Check for duplicate copies of the package with a development build.
