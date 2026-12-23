---
'@aceshooting/lyra-ui': patch
---

- `lr-span-waterfall` and `lr-task-list` compute the initial virtualized window accurately before the first scroll event, and `lr-transcript-feed` avoids a redundant follow-up render when updating entries.
- `lr-table` moves focus to its empty-state heading instead of dropping to `document.body` when `rows` empties while `[part='more-button']` owns focus.
- `lr-lite-chart` trims oversized per-point `colors` arrays in lockstep with capped typed series under `retain: 'oldest'`, keeps uniformly styled inline `slot="center"` phrasing on a single line during SVG/PNG export, and aligns Canvas 2D scatter keyboard crosshairs to each point's actual `x` value.
- `lr-dataset-viewer` parses Parquet `LogicalType.UUID` from Thrift field `14` (leaving 16-byte `JSON` values intact) and rejects negative `uncompressed_page_size` headers before accumulating the uncompressed-bytes limit.
- `lr-image-viewer` schedules TIFF loading after `updated()` so an unfetchable relative `.tif` URL never triggers a synchronous reactive state write during update.
- `lr-rich-text-editor` preserves the caret inside the active table cell after table insertion, row/column edits, and header toggles, and keeps selection inside the list after task/bullet/ordered list conversions.
- `lr-map` marks feature-state routing unavailable when route configuration fails so the localized feature-state error notice is preserved until a valid configuration restores it.
- `lr-kanban` defers ResizeObserver-driven windowed cell updates to the next animation frame so resizing windowed columns never triggers a synchronous `ResizeObserver` loop error.
