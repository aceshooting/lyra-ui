---
'@aceshooting/lyra-ui': patch
---

- `lr-video` plays when a form in one of its slots has a control named `getAttribute`. The lightbox item, the map and pan-zoom also accept such forms.
- Enter in a text field uses an `<input type="image">` as the form's submit button when it comes first, also when it is outside the form, and submits nothing when that button is disabled.
- `lr-xml-viewer`: a search made between two replacements of the XML no longer stays for the last document. A link to an attribute after the first 256 shows that attribute. Several highlights on one element each have their button. Copying a row named `document` no longer marks the button for the whole document as copied.
- Search in logs, lists and pickers finds part of a Greek word that ends in a capital sigma.
- Viewers report a file that is too large at once, also when the application still holds a copy of the response.
- `lr-audio-waveform` shows fractions of a second for a `trim-step` such as 1.5.
- `lr-embedding-explorer` moves to a point above, below or beside the view in cases where it stayed.
- The start and end content of `lr-time-input`, `lr-date-input`, `lr-input` and `lr-toggle` shrinks or keeps its size correctly after an icon there is replaced by text in place.
- `normalizeLyraSpans()` reads the records again on every call, also from a frozen array.
