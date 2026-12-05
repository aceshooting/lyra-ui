---
'@aceshooting/lyra-ui': minor
---

`lr-style-panel`'s launcher accent popover now fits every gemstone on one row instead of wrapping the nine built-in accents 6 + 3 under the 20rem popover default; `--lr-style-panel-accent-max-inline-size` caps it. `lr-map`'s open compact attribution toggle now rests transparent like the zoom and geolocate controls beside it, and its hover and press fills match those controls; set `--lr-map-attribution-toggle-open-bg` to restore a fill. `--lr-map-control-pressed-bg` no longer paints the open attribution toggle. An explicit `--lr-map-control-size` now sets the exact size of every native map control, also below the `--lr-icon-button-size` floor, so geolocate matches the zoom group. `lr-style-panel`'s launcher layout now orders its controls language, mode, accent, design (most-consulted first), and the design launcher uses the new built-in `palette` glyph, so it no longer reads as a second settings button beside an application's settings control.
