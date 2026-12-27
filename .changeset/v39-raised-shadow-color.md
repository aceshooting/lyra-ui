---
"@aceshooting/lyra-ui": patch
---

The `raised` preset of `LYRA_ELEVATION_PRESETS` shows its shadows also on a page that loads `tokens-root.css` without `theme.css`. The shadows are black there unless `--lr-theme-shadow-color` is set.
