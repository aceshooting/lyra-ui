---
"@aceshooting/lyra-ui": patch
---

- `lr-pdf-viewer`: search marks no longer cover the word they mark. The default colors are translucent, and an outline shows the active match. Use a translucent color for `--lr-pdf-viewer-search-match-bg` and `--lr-pdf-viewer-search-match-active-bg` too.
- `lr-ebook-viewer`, `lr-html-viewer`, `lr-svg-viewer` and `lr-pptx-viewer`: a `max-height` below `10rem` is kept.
- `lr-openapi-viewer`: the navigation keeps `--lr-openapi-viewer-navigation-max-block-size` in a narrow place too.
- `lr-notebook-viewer`: a search for spaces only is a cleared search, which a language change no longer repeats.
- `lr-attachment-trigger`, `lr-audio-player` and `lr-barcode-scanner`: hover and press step from the colors set with `--lr-icon-button-bg`, `--lr-icon-button-hover-bg` and `--lr-icon-button-color`.
- `lr-multi-split`: a pressed divider steps from `--lr-multi-split-divider-hover-color`.
- `lr-av-player`: the current transcript cue keeps its own color under the pointer.
- `lr-step`: marker size, connector and gap tokens count on `::part(step)`, `::part(marker)` and `::part(connector)`.
- `lr-file-input`: `--lr-form-control-focus-shadow` counts on its parts.
- `lr-lightbox-item`: the play glyph follows `--controls-background` and `--controls-color`.
- `lr-flag`: `shape="circle"` stays round when only its height is set.
- `lr-audio-player`: `frame="plain"` has no padding with `compact`. A player or `lr-barcode-scanner` inside another one keeps its own size.
- `lr-image-editor`: the focus ring of the comparison stays visible under the pointer.
- Forced colors: `lr-audio-player` and `lr-barcode-scanner` show the focus ring on pressed buttons. `lr-audio-waveform`, `lr-page`, `lr-lightbox-item` and the close button of the active `lr-tab` show hover and press. Locked steps of `lr-stepper` are gray.
