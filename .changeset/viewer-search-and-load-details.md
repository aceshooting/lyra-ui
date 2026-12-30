---
"@aceshooting/lyra-ui": major
---

`lr-document-viewer` now types the model and media details that its `lr-load` event already carries. Update exhaustive TypeScript handlers to handle `{ format }` for models and `{ duration, kind }` for audio and video.

DOCX and PDF searches prioritize highlighting the active result. EPUB and PDF navigation no longer mixes results from different queries. Notebook search recognizes formatted words and character references, and a notebook assigned by a search reset listener stays visible.

`lr-email-viewer` recipient limits account for groups separately from the sender. `lr-include` loads on first connection after `reload()` is called while disconnected. `lr-page-rail` waits until connected to track its viewer and accepts supplementary Unicode digits such as Adlam.
