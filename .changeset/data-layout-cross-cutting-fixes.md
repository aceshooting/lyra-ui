---
"@aceshooting/lyra-ui": major
---

Fix cross-window, hydration, localization, accessibility and state-paint gaps in data and layout components:

- **Breaking:** `lr-pagination` `itemLabel`, `lr-tile-map` `valueLabel`, and `lr-scheduler` and `lr-calendar` `accessibleLabel` now default to `undefined` instead of `''`. Omitting them still uses the localized text. An explicit empty string now means empty (no item noun, no value heading, no section name) instead of falling back to the default. Migration: to keep the localized default, remove `item-label=""` / `value-label=""` or stop assigning `''`.
- **Breaking:** the disclosure of a disabled `lr-app-rail-item` is now disabled too. It no longer takes focus or toggles. Nested items of a collapsed disabled item stay hidden until you set `expanded`. If the disclosure had focus when the item was disabled, focus moves to the rail.
- `lr-scheduler`, `lr-gantt` and `lr-data-grid` stop the click that ends a drag, so a listener above the component no longer sees it. `lr-scheduler` releases pointer capture when a drag ends or is cancelled.
- A server-rendered `lr-scheduler` or `lr-calendar` with no `view-date` hydrates on the day and month the server rendered, then switches to the browser's clock. The current-time line of `lr-scheduler` appears after hydration.
- `lr-split-panel`, `lr-multi-split`, `lr-table`, `lr-widget` and `lr-app-rail` save `storage-key` state in the storage of the window they render in. They save nothing in a document without a window.
- `lr-document-library`, `lr-pivot-table`, `lr-timeline-item` and `lr-table` accept `Date` objects and elements from another window (for example an iframe).
- `lr-document-library`, `lr-sequence-strip`, `lr-heatmap` and `lr-file-tree` refresh their text when a catalog for a private-use locale is registered again.
- `lr-heatmap` with a matrix source keeps the column axis and the exact window left to right in a right-to-left page, like its canvas. Cell text still follows the page direction.
- `lr-menu` treats a whitespace-only host `aria-label` as absent. `lr-table` and `lr-segmented` write `"false"` for `aria-invalid`, `aria-busy` and `aria-disabled` instead of removing them. `lr-dock-panel` toggle glyph slots and the `lr-flow-minimap` overview are hidden from assistive technology.
- Pressed fills mix from the authored hover token in `lr-pagination`, `lr-page`, `lr-stepper`, `lr-step`, `lr-carousel`, `lr-navigation-menu`, `lr-navigation-menu-item`, `lr-app-rail`, `lr-app-rail-item`, `lr-app-rail-group` and `lr-flow-controls`.
- `lr-navigation-menu-item` panel resizing follows `data-lr-motion="reduce"`. `lr-scheduler` slot hover outlines no longer replace the focus ring in forced-colors mode, and its scrolling rows follow the theme scrollbar tokens. `lr-calendar` events and `lr-tab-group` controls use the shared interaction transition. Native `select` options in `lr-pivot-table` and `lr-flow-canvas` follow the theme surface.
- `lr-drilldown-panel` chooses the plural form of its path limit summary by count.
- **Breaking (visual):** `lr-timeline` and `lr-timeline-item` default sizes now match Web Awesome: a `1em` marker (was `1.25rem`), a `2em` icon marker (was the marker size) and a `0.35em` gap between marker and connector (was `0px`). For the old look, set `--lr-timeline-marker-size: var(--lr-size-1-25rem); --lr-timeline-icon-marker-size: var(--lr-size-1-25rem); --lr-timeline-connector-gap: 0px` on the timeline.
- `lr-timeline` sets `:state(stacked)` while its items run as a column. `lr-scroller` sets `:state(focus-visible)` while its viewport has keyboard focus. `lr-tab-group` scrolls its strip (never the page) to show the active tab when it changes by click or by a write to `active`, not only by keyboard.
- When a focused control is removed or disabled, focus moves to the next control even if that control is inside an off-screen `content-visibility: auto` area. Before, focus in `lr-flow-canvas` could fall to the viewport instead of the next node.
- `lr-heatmap` with a matrix source joins its two summary sentences through the localized `sentencePair` message, so a locale can reorder or punctuate them.
