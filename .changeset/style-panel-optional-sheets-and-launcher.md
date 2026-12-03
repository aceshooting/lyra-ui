---
'@aceshooting/lyra-ui': minor
---

`lr-style-panel` now loads the optional glass, density and accent stylesheets through `selectLyraStyle()` before applying those choices, keeps the previous choice when a load fails and lets the newest choice win. Its reset button goes through the new `selectLyraStyleDefaults(fields)`, the asynchronous form of `resetLyraStyle()`, which loads the sheets the profile defaults need before resetting and leaves every listed field unchanged when a load fails. The launcher omits its design dialog when `accent` and `mode` are its only axes, and the built-in language picker reports a choice as a new `lr-locale-change` event carrying the locale and its writing direction. The `more` contrast option has its own `stylePanelContrastMore` string.
