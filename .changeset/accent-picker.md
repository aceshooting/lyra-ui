---
"@aceshooting/lyra-ui": minor
---

- `lr-style-panel`: `openAccentPicker(anchor?)` opens the launcher's accent popover from code. With an anchor, such as the trigger of an overflow menu, the popover opens beside it and returns focus there, also while the panel itself is hidden. Calling it with a disconnected or non-visible anchor resolves to `false`, and the popover closes when its anchor or the panel leaves the document (`lr-hide` cannot be canceled when the anchor is removed).
- The shine of a selected gemstone (`gemstoneSelectedGlyphStyles`, `lr-swatch-picker`, `accent-glow`) plays once and animates only opacity. It used to loop and repaint a filter on every frame. The halo stays as it was. Set `--lr-gemstone-selected-animation: lr-gemstone-selected-shine 1.8s infinite` to keep a loop for the automatic gemstone glyph.
