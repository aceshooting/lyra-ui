---
"@aceshooting/lyra-ui": minor
---

`lr-grid-12` adds `lr-span-wide-*` at 110rem and `lr-span-2xl-*` at 150rem. Existing span classes keep their breakpoints.

`lr-calendar` supports `without-navigation` for applications that control the displayed month with `viewDate`. Compact `lr-button` adornments now preserve fixed-size icons.

`lr-table` cell templates support `.lr-visually-hidden` for screen-reader text. Use `--lr-table-group-footer-bg` and `--lr-table-group-footer-padding` to style subtotal rows independently.

`lr-drop-zone` uses the standard text color for its overlay instruction and icon. Set `--lr-drop-zone-overlay-color` when supplying a custom background.

The additional grid tiers add 115 gzip bytes to the standalone utilities stylesheet. The button, calendar, table, and drop-zone updates add 1,091 raw bytes to the packed core registration bundle across the same 11 JavaScript files. The affected JavaScript bundle ceilings, including Lyra Gen’s lazy component chunks, use the measured sizes rounded up to the next 64 bytes.
