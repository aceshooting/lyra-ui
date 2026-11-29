---
"@aceshooting/lyra-ui": minor
---

`lr-image-editor` exposes the current edits through `editState`, emits `lr-change` when edits change, and supports `reset()`. Pass a separate source to `exportBlob()` to apply the same edits to a full-resolution original. Assign `undefined` to `previewCanvas` to return to the built-in preview, including in strict TypeScript projects.

Use `cropRatios` to choose the available aspect ratios, including free crop, and enable `crop-box` to move and resize the crop on the preview. The editor also supports a draggable before-and-after divider, compact controls, a configurable preview resolution, and hiding the built-in presets.

Listen for `lr-load` to reveal an external preview after its first completed draw. Crop handles follow the canvas when it becomes visible or changes size. Choose individual looks with `builtinPresets` and set `export-src` to use the full-resolution original from both the built-in export button and `exportBlob()`.

The editor controls and map playback features bring the media entry to 435,243 gzip bytes. With the chart, picker and localization updates included, the full registration bundle measures 1,607.4 KiB gzip. The affected component barrels, autoloaders and SSR entry were measured with the same build.

The installed core bundle includes the editing helpers in its existing JavaScript files and measures 6,029,571 uncompressed bytes. The UI package measures 26,477,230 bytes unpacked, with a 26,507,976-byte packaging estimate. The updated editor metadata takes the IDE download to 2,016,199 bytes. The new crop instructions and free-ratio labels take the translations package to 2,080,504 bytes compressed and 9,153,762 unpacked.
