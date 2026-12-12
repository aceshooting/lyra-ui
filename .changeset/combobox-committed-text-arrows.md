---
'@aceshooting/lyra-ui': patch
---

`lr-combobox` with `commit="text"` and a `min-query-length` now opens on ArrowDown or ArrowUp whenever `show()` would: a closed field judges the minimum against the committed text it reopens on, including after Escape, so a committed value long enough to open no longer leaves the arrows inert. Genuinely short or empty text still keeps the listbox closed.

`lr-dropdown` documentation no longer recommends `--lr-overlay-content-padding` for menu spacing, which it does not affect; it now documents `--lr-menu-padding`, the contained menu's list padding.
