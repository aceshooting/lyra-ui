---
'@aceshooting/lyra-ui': patch
---

`theme.css` and `theme-core.css` now declare the chart colour roles `--lr-color-chart-*` at the theme scopes, with their dark and forced-colours values, generated from the canonical tokens, so application CSS can read them from any element as `llms/tokens.md` describes. Chart hosts still resolve their own copy, and the adopted token layer is unchanged. The graph and terminal palettes remain component-scoped; `llms/tokens.md` now says so.
