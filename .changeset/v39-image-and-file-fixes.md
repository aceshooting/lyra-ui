---
"@aceshooting/lyra-ui": major
---

Types that promised too much. `LANGUAGE_TO_COUNTRY` is a `Partial<Record<string, string>>`, because a language without an entry reads as `undefined`; use `languageToCountry(tag)` or test the value. `target` of `LyraDropZoneFilesEvent` is an `EventTarget`, because the `lr-files` event of a file control inside the zone reaches the same listener; read `event.currentTarget` in the listener, or keep a reference to the zone.

Fixes:

- `lr-image-editor`: a document with more than 1,000 shapes no longer loses the rest, redactions included, when you assign `annotations`. A list of more than 100,000 shapes throws a `RangeError`.
- `lr-image-editor`: a redaction or other shape that you left unfinished disappears from the preview when its tool is removed or the crop box, the split comparison or another preview canvas takes over, so the preview no longer shows a box that the export lacks. The Export button finishes a shape started with the keyboard.
- `lr-image-editor` names its preview while the crop box makes it focusable, also with `alt=""`.
- `lr-file-input` rejects the files of a selection past the 10,000 it can hold, instead of reporting them as accepted and leaving them out of the form.
- `lr-file-input`, `lr-attachment-trigger` and `lr-barcode-scanner` no longer let the `input` event of the native file picker out.
- `lr-lightbox`: `lr-index-change` and `lr-item-change` name the same slide when a listener changes `index`; an edited caption or a lower `max-zoom` no longer leaves the zoom button out of step; and caption text that is edited in place is shown.
- `lr-image-viewer` shows TIFF pages with separate CMYK or grayscale planes in their real colours, and the keyboard no longer finishes a region that the pointer is still drawing.
- `lr-file-icon` and `getFileTypeMetadata()` recognize a MIME type with a space before its parameters.
