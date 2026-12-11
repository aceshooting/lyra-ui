---
'@aceshooting/lyra-ui': minor
---

`lr-pptx-viewer` can now show speaker notes and present fullscreen. Add `show-notes` to show the current slide's notes as plain text in a labelled `notes` region below the slides, or call `getSlideNotes(index)` to read them yourself; a slide without notes shows a localized empty state, and notes that cannot be read show a localized unavailable state instead of an error. For presenting, call `requestFullscreen()` from your own control (gate it on `canRequestFullscreen()`), listen for `lr-fullscreen-change`, and leave with `exitFullscreen()` or Escape. While fullscreen, the arrow keys (mirrored for right-to-left pages), Page Up/Page Down and Home/End change slides. Slide navigation now jumps instantly instead of scrolling smoothly when reduced motion is requested. The new notes strings are translated in every bundled locale. No changes are needed for existing markup.
