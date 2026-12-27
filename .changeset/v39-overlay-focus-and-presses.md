---
'@aceshooting/lyra-ui': patch
---

- After a right click, a middle click, a cancelled press or a release outside the window, the next click on the backdrop of a dialog or another modal closes it again. A quick second press no longer closes the dialog together with the popup above it.
- Popups and tooltips inside a closed shadow root return the focus when they close, and one that is open below another no longer takes the focus out of it.
- `lr-popover`, `lr-tooltip` and `lr-sheet`: an `autofocus` control in one that is open below another popup, such as the list of an `lr-select`, no longer takes the focus from the trigger of that popup, nor from an external modal.
- A popup or dialog that closes while a tooltip is open above it, such as the tooltip of its close button, returns the focus at once.
- The focus that a closing dialog or panel returns a moment later no longer leaves a modal that opened since, or comes back after you focused another control that was then removed.
