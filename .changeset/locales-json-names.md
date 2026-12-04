---
'@aceshooting/lyra-ui': minor
---

`locales.json` entries now carry a fixed `nativeName`, `englishName` and `defaultRegion` (pseudo-locales excepted), and `lr-locale-picker` falls back to the pinned endonym when the running browser's `Intl.DisplayNames` has no name for a tag (fr_G6-A7XYvxbTE1VZLhFMsDw).
