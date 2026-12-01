---
'@aceshooting/lyra-ui': patch
---

Restore saved v1 style records that carry `version: 1`. The no-flash bootstrap, `getLyraStyle()` and `parseLyraStyleRecord()` previously ignored such a record and fell back to System mode and the Emerald accent; they now read its mode, accent, surface and tokens exactly as they read a v1 record without a version, with the same validation. Records with any other unknown version still restore the defaults.

`lyraThemeBootstrapPlugin()` now type-checks as a Vite `Plugin` under `exactOptionalPropertyTypes`: the development-server request type accepts a `url` that is present but `undefined`, as Node's `IncomingMessage` declares it.
