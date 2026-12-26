---
"@aceshooting/lyra-ui": patch
---

- `lr-select`, `lr-combobox` and the pickers built on them: the second line of a hovered or active option has readable contrast on solid (not glass) surfaces, in light and dark mode.
- `lr-combobox`: `show()` and `hide()` in one task announce nothing instead of a lone `lr-hide`, and both promises settle.
- `lr-log-viewer`: with `regex`, a pattern whose bounded repeats can still take seconds on a long line, such as `a{0,99}a{0,99}a{0,99}`, shows the invalid-pattern notice and is searched as plain text. Ordinary bounded patterns, such as one for an IP address, still work.
