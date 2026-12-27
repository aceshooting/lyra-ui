---
'@aceshooting/lyra-ui': patch
---

- `lr-locale-picker` and `lr-phone-input` no longer show the red text "Flag unavailable" beside a name when no flag resolver is registered or a flag cannot be loaded: the name stands alone. An `lr-locale-picker` with `trigger-display="flag"` shows the language name when there is no flag. A standalone `lr-flag` is unchanged.
