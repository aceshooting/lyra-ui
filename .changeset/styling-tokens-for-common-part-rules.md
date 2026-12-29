---
'@aceshooting/lyra-ui': minor
---

New CSS custom properties replace common `::part()` rules. Unset, nothing changes.

- `lr-stat`: `--lr-stat-row-label-color` and `--lr-stat-row-value-color` colour the breakdown rows. `--lr-stat-label-margin-block-start`, `--lr-stat-sub-margin-block-start`, `--lr-stat-caption-margin-block-start` and `--lr-stat-rows-margin-block-start` add space above one part.
- `lr-markdown` and `lr-markdown-core`: `--lr-markdown-link-text-decoration`, `--lr-markdown-heading-margin-block-end`, `--lr-markdown-blockquote-margin-block` and `--lr-markdown-blockquote-margin-inline`.
- `lr-knowledge-graph-explorer`: `--lr-knowledge-graph-explorer-toolbar-border-block-end` draws a line below the toolbar only.
- `lr-details`: `--lr-details-summary-margin-block-end` adds space below the summary.
- `lr-map`: `--lr-map-attribution-position`, `--lr-map-attribution-inset-block` and `--lr-map-attribution-inset-inline` place the credits. `--lr-map-controls-bottom-right-gap` spaces the bottom-right corner alone. `--lr-map-controls-bottom-left-attribution-expanded-visibility` can hide the bottom-left corner while credits in another corner are open. `--lr-map-attribution-margin` now also applies while the map loads.
