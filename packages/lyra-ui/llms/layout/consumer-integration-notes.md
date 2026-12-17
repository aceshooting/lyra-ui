## Consumer integration notes

- **Multi-split:** `LyraMultiSplitToggleDetail` is `{ expanded: boolean }`. Escape or a backdrop click
  emits cancelable `lr-toggle-request` before `open` changes; `preventDefault()` or a
  synchronous reentrant write aborts the proposal. Leaving floating mode closes the panel, emits
  the collapse change, and then emits noncancelable `lr-toggle`; accepted interactive changes also
  emit `lr-toggle` after committing; direct writes and no-ops stay
  silent. Divider numeric ARIA values remain percentages and their `aria-valuetext` is localized.
- **Resizers:** `lr-split-panel` retains numeric percent ranges with localized current-percent
  `aria-valuetext`; `lr-app-rail` and `lr-dock-panel` expose CSS-pixel ranges with localized current
  width/extent text. The app-rail toggle inherits rail typography and its glyph is `1em`.
- **Details structure:** `base` is the outer details container and `header` is its complete row.
  A private native `<details>` owns the summary; `header-actions` is its sibling after that native
  element, stays enabled and non-toggling even while the disclosure is disabled, and `content` is
  behind a private `hidden="until-found"` gate. `beforematch` or a fragment reveal follows the
  normal programmatic lifecycle, or re-arms the gate after a veto or disabled state.
