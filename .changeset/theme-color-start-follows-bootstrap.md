---
'@aceshooting/lyra-ui': patch
---

`startLyraStyle()` without `themeColorMeta` now keeps a theme-color tag inserted by the opted-in bootstrap in sync with later style changes instead of leaving it at its first-paint color. Pages without that tag are unchanged, and `themeColorMeta: false` still removes it. `runLyraThemeBootstrap({ stored: null })` from the testing entry now reads as a missing record rather than the text `null`.
