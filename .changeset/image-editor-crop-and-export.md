---
"@aceshooting/lyra-ui": minor
---

`lr-image-editor` exposes the current edits through `editState`, emits `lr-change` when edits change, and supports `reset()`. Pass a separate source to `exportBlob()` to apply the same edits to a full-resolution original. Assign `undefined` to `previewCanvas` to return to the built-in preview, including in strict TypeScript projects.

Use `cropRatios` to choose the available aspect ratios, including free crop, and enable `crop-box` to move and resize the crop on the preview. The editor also supports a draggable before-and-after divider, compact controls, a configurable preview resolution, and hiding the built-in presets.

The new editor controls and map playback features add 5,119 gzip bytes to the media entry. With the histogram improvements and localized crop instructions included, the full registration bundle grows by 4,798 gzip bytes to 1,606.9 KiB. The affected registration, autoloader, SSR and component entry limits reflect these measured changes.

The installed core bundle includes the editing helpers in its existing JavaScript files and grows by 14,220 uncompressed bytes. The UI package measures 26,467,594 bytes unpacked, with a 26,498,340-byte packaging estimate. The updated editor metadata takes the IDE download to 2,015,461 bytes. The new crop instructions and free-ratio labels take the translations package to 2,080,504 bytes compressed and 9,153,762 unpacked.
