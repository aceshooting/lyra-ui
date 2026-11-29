---
"@aceshooting/lyra-ui": minor
---

`lr-image-editor` exposes the current edits through `editState`, emits `lr-change` when edits change, and supports `reset()`. Use `hasEdits()` to check for changes against the original or pass a saved edit snapshot as the baseline. Pass a separate source to `exportBlob()` to apply the same edits to a full-resolution original. Assign `undefined` to `previewCanvas` to return to the built-in preview, including in strict TypeScript projects.

Use `cropRatios` to choose the available aspect ratios, including free crop, and enable `crop-box` to move and resize the crop on the preview. The editor also supports a draggable before-and-after divider, compact controls, a configurable preview resolution, and hiding the built-in presets.

Set `cropBox` to false to compare a free crop while retaining its geometry for editing and export. Set it to true to resume editing, or assign undefined to restore automatic crop editing when Free is selected. The vignette inside the crop handles matches the exported crop.

Listen for `lr-load` to reveal an external preview after its first completed draw, and `lr-error` to offer recovery if the current preview fails. Crop handles follow the canvas when it becomes visible or changes size. Choose individual looks with `builtinPresets` and set `export-src` to use the full-resolution original from both the built-in export button and `exportBlob()`.

The editor controls and map playback features bring the media entry to 435,475 gzip bytes. With the chart, picker and localization updates included, the full registration bundle measures 1,607.6 KiB gzip. The affected component barrels, autoloaders and SSR entry were measured with the same build.

The installed core bundle keeps the editing helpers in its existing JavaScript files. The packages include updated editor metadata, crop instructions, and free-ratio labels.
