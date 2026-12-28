---
"@aceshooting/lyra-ui": patch
---

- Tokens set with `::part()` also count for the unknown-value border of `lr-select` and `lr-combobox`, the clear button of `lr-search-query-input`, the search row of `lr-transfer-list` and `lr-tree-select`, the preset colors of `lr-time-range` and `lr-date-picker`, the corners of a floating `lr-drawer`, and the button size of `lr-sequence-playback`, whose icon now scales with it.
- `lr-dropdown`: with `sync="width"` or `sync="both"` the popup is as wide as a trigger of more than `20rem`.
- `lr-drawer`: a drawer inside another drawer slides in from its own edge.
- `lr-help`: of several `show()` and `hide()` calls before the first render only the last one counts, with its options, and setting `disabled` cancels a waiting `show()`.
- `lr-branch-picker`, `lr-thread-list`, `lr-lite-chart` and `lr-reorder-list` announce their changes in a scoped registry without `lr-live-region`.
- `selectLyraLook()`: the `lr-style-change` event lists `look` when the call loads a stylesheet that failed before.
- Clearing an accent or overrides also works when the page called `startLyraStyle()` or `setLyraStyle()` before `theme.css` had loaded.
- A look or override with a `{ light, dark }` pair for a spacing, a control height or `--lr-theme-icon-button-size` uses the right value after a mode change, in style scopes and in `lyraLookCss()`. With only one of the two, both modes use it.
- `resolveLyraChartPalette()` returns the system colors in forced-colors mode and respects a local `--lr-color-chart-*` value.
