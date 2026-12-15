---
'@aceshooting/lyra-ui': patch
---

Fix lifecycle, color and theme edge cases in shared behavior.

Removing a custom `lr-map` layer whose `dispose()` or abort handler calls back into the map now reports `removed` once and leaves no click listener behind, and a map change that starts another one keeps only the newest. Derived cluster count colors score a translucent on-tone color as it looks over the circle fill, so a transparent token falls back to white or black. Derived event and bar text in `lr-calendar`, `lr-scheduler` and `lr-gantt` treats a translucent `--lr-color-surface` as lying over white instead of as opaque black.

Canvas components now redraw for the media queries of constructed stylesheets and for media lists changed through `sheet.media`, and stop following a `media` attribute that the live list replaced. `lr-citation-badge` and `lr-entity-chip` previews no longer stay stuck open after a pointer event reached them while detached, and a preview opened while detached is positioned and dismissible with Escape after it reconnects. Controls described by `aria-describedby` release their observer when another control releases or updates them during a move to a new root, and large DOM insertions cost them less work. Rows that stay revealed while a slotted overlay is open keep tracking it after moving out of a frame, bind nothing while detached and do less work per page mutation.

An open `lr-mention-popover` list no longer carries an identity transform, and chart PNG export frees its temporary canvas immediately.

An absolutely positioned popup, menu or tooltip inside a positioned or filtered inline element stays aligned with its trigger when the font gives that element a fractional height. It could land a few pixels off in WebKit, and in every browser under a scaled ancestor.
