---
"@aceshooting/lyra-ui": patch
---

- `lr-pdf-viewer`: Delete annotation and the Delete key remove only the annotation that was shown and pressed. When the document or the active annotation was replaced at the same moment, they could remove another annotation, also one of the next document. A held Delete, Enter or Space key acts once.
- `lr-pdf-viewer`: `search()`, `searchNext()` and `searchPrevious()` scroll to the active match when it is outside the visible part of its page.
- `lr-image-viewer`: in a TIFF of several pages, a region with a `page` opens that page, a highlight with a `page` shows only there, and `lr-annotation-create` names the page of a new region.
- `lr-openapi-viewer`: Try it sends a chosen option in full when it is longer than `max-body-length`; it was cut and could become another option. An option that is only a tab or spaces is sent too.
- `lr-audio-waveform`: a position set together with new `data` is kept when `src` is cleared afterwards, and `play()` or `toggle()` right after a new `src` starts the new clip.
- `lr-av-player`: replacing the clip together with its cues no longer reports a cue for the position of the old clip. A replaced clip ends its active cue with `lr-cue-change` (`cueId: null`, `index: -1`).
- `lr-audio-player`, `lr-av-player` and `lr-sequence-playback`: a playback speed that is not in `rates` no longer changes the order of the others.
- `lr-attachment-trigger`: a click on a button whose action was replaced at the same moment no longer starts the other action.
- `lr-map`: when a camera move hides a vertex of a drawing, the arrow keys keep moving the focused vertex and not the next one. The focused vertex also keeps its focus when the camera moves right after it was selected.
- `lr-split-panel`: a position that the application sets while it refuses a drag step is no longer stored or reported with `lr-resize-change`.
- `lr-tab-group`: a tab follows text that its label refers to through another `aria-labelledby`.
