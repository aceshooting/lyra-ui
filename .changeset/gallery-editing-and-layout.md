---
"@aceshooting/lyra-ui": minor
---

`lr-image-editor` adds fine rotation with automatic zoom to keep the image corners filled, numeric inputs for every slider, named application presets, and a `previewCanvas` property for displaying the preview outside the controls.

`lr-lightbox` supports details alongside slotted images, videos, and custom slides. The new `stage-overlay` slot keeps annotations or an interactive canvas over the active slide. Use `frame="plain"` and `without-controls` on `lr-pan-zoom` for a frameless viewer with keyboard navigation. An absolutely positioned `lr-video fit="contain"` now fits between its block insets.

`lr-virtual-list` galleries support `cell-gap` in CSS pixels. Responsive column counts, aspect ratios, and scroll offsets account for the gutters. In light-DOM projection, cell content can use a percentage height to fill its allotted row.

The gallery layout and localized media controls also reach consumers that embed these components, including the PDF viewer and Lyra Gen chat. The affected JavaScript entry budgets and the lazy chat bundle budgets use the new measurements rounded up to the next 64 bytes.

The packed core registration bundle grew by 5,552 raw bytes across its existing 11 JavaScript files. The package budgets account for the additional runtime, declarations, editor data, documentation, and two translated labels.
