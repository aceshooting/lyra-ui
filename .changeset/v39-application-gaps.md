---
"@aceshooting/lyra-ui": minor
---

Small additions that replace application workarounds.

- `lr-tab-group`: `--lr-tab-group-tab-max-inline-size` caps the width of horizontal tabs; a longer label ends in an ellipsis. A label in a tab that is narrower than its text, for example with equal-width tabs, now also ends in an ellipsis instead of running into the next tab.
- `lr-tab`: a closable tab shortens its label and keeps its close button in view, also in a vertical strip.
- `lr-table`: `--lr-table-numeric-font-family` sets the font family of end-aligned body, footer, group-footer and row-total cells.
- `lr-chat-viewport` keeps the reading position when its only child renders the whole transcript in its own open shadow root.
- `reservations.css` reserves `lr-card` (padding, border, header and footer) and `lr-table` (header and one row), and reserves the height of `lr-stat` from the real line height of its label and value.
- The `lr-map` documentation shows a round credits button that opens as a panel, and a scale without a ruler, with tokens only.
