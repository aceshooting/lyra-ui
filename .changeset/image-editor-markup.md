---
'@aceshooting/lyra-ui': minor
---

Add opt-in markup to `lr-image-editor`. Set `tools` (`pen rect arrow redact`, typed as the exported `LyraImageEditorTool`) to show a labelled toolbar of tool toggles plus Undo and Redo, with roving arrow-key focus that skips unavailable buttons and follows right-to-left layouts. Draw with a pointer, or on the focused canvas with Enter, the arrow keys and Escape; `pointercancel` discards an unfinished stroke. `annotations` holds the markup as frozen plain JSON in source-image pixels, so shapes follow rotation, flips, straightening and crop. `lr-annotation-change` reports drawing, `undo()`, `redo()` and `reset()`. `exportBlob()` and the Export image button flatten the markup into the pixels, and redactions are always painted fully opaque, so the hidden pixels are replaced in the file. Markup colours come from `--lr-image-editor-markup-color` and `--lr-image-editor-redact-color`. Forced-colours previews use the system highlight colour. New tool, description, history and keyboard-help strings are translated in every bundled locale. Editors without `tools` or `annotations` are unchanged.

Replacing or clearing the image source discards its markup history, even after a reset or undo left the canvas empty. Annotations assigned with the new source provide its starting state.
