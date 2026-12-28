---
"@aceshooting/lyra-ui": patch
---

- `lr-json-viewer`: an object that is used in several places is shown in full near the top, also when it is first met at the depth limit. Its two copies then count like two separate objects toward the limit on shown nodes. With windowed rows, a changed `aria-label` reaches them.
- `lr-known-date`: focus stays in a field that an `lr-input` listener cleared, and a change of `min`, `max` or `readonly` counts at once in `checkValidity()`.
- `lr-tour`: it stays closed when an `lr-show` listener takes its steps away. When a listener moves on or ends the tour during `lr-tour-target-missing` or `lr-after-show`, each step and state is reported once and in order, and a tour that never came up reports neither `lr-after-show` nor `lr-after-hide`.
- `lr-number-ticker`: `lr-finish` is no longer lost when the ticker is moved while its last value renders.
- `lr-style-panel`: in another document, Reset and cleared choices also remove what the page had set in its own markup; a `data-theme` with a theme name of the page's own stays. `focus()` works at once in a scoped registry.
- `lr-poll-status`: a refresh that an `lr-poll-due` listener paused or turned off is not announced.
- `lr-json-viewer`, `lr-xml-viewer` and `lr-diff-view`: they no longer stay without rows when they are moved while the code of the list loads. When that code failed to load, a reconnect or new content asks for it again.
- `lr-divider`: code for the label that failed to load is not asked for again on every update, only after a reconnect or for a new label.
- `lr-diff-view`: of a search and an anchor jump, the newer one decides the position. The parts `inline-add` and `inline-remove` are documented, and forced colors mark them with a line under or through the words.
- `lr-element-picker`: it picks elements of a closed shadow root that contains it, and it takes no input after `active` is turned off in the same task.
- `lr-json-viewer`, `lr-poll-status`, `lr-random-content`, `lr-diff-view`, `lr-copy-button` and the search field of `lr-node-palette`: colors set with the `--lr-icon-button-*` tokens hold through hover and press.
- `lr-document-preview` and `lr-document-viewer`: the pressed download link is mixed from its hover color, and the hover and press colors can be set on the part itself.
- Forced colors: disabled icon buttons are gray instead of faded, `lr-known-date` with `appearance="filled"` has field borders, the checkboxes of a readonly `lr-source-picker` are not faded, and the source toggle of `lr-diagram-viewer` and the download links show hover and press.
