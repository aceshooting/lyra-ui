---
"@aceshooting/lyra-ui": major
---

Restore a shared style profile from a cookie before first paint, use application-owned storage at runtime, and bundle local adapter scripts before or after the Vite theme bootstrap.

If you share an options object between `startLyraStyle()` and `createLyraThemeBootstrap()`, declare it with `satisfies LyraStyleStartOptions` to preserve its inferred storage type. The runtime accepts a storage adapter with methods. The serialized bootstrap accepts cookie settings and uses local storage when the storage option is omitted.
