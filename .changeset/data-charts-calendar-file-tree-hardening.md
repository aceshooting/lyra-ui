---
"@aceshooting/lyra-ui": patch
---

Harden calendar, bar list, chord, choropleth, category bar, funnel, gauge and file tree:

- `lr-calendar`: a `null`, `undefined` or primitive `events` value renders as no events instead of throwing; month-view event clicks bubble to host and ancestor listeners; changing `view` or `viewDate` while a day holds focus keeps focus on the new view's tab stop; forced-colors selection and hover outlines no longer replace the keyboard focus ring.
- `lr-bar-list`: an unsupported `sort` reads and reflects as `descending`; removing `sort`, `selected` or `hint-mode` restores its default; tooltip hints stay inside their own row and shadow root, and no longer open on pointer focus during the first render; the hint trigger shows hover and press feedback under forced colors.
- `lr-chord` and `lr-choropleth`: touch taps no longer trigger hover details, a late `pointerleave` from another mark no longer clears the active one, and the data-table toggle shows hover and press feedback under forced colors.
- `lr-choropleth`: removing `field`, `label-field`, `object`, `projection` or `palette` restores its default; geometry that collapses to zero bounds shows the invalid-geometry state instead of throwing; `-0` values display and emit as `0`. Shared chart value formatting also prints `-0` as `0`.
- `lr-category-bar`: a programmatic blank, boolean or other non-numeric `marker` is unset rather than drawn at `0`.
- `lr-funnel`: `-0` and negligible negative shares format as `0%`; the base and track render no template whitespace under preserved white-space.
- `lr-gauge`: caption fitting no longer throws when an SVG part is hidden and the engine cannot measure it.
- `lr-file-tree`: names and diff summaries in source mode are bidi-isolated; a locale catalog registered after mount updates row labels; a newer reentrant `nodes` write wins; malformed `setChildren()` input sets `dataTruncated`; a pending `expandAll()` is abandoned when `nodes` or `treeSource` change or the element disconnects or moves documents; the base renders no template whitespace under preserved white-space.
