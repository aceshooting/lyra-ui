---
"@aceshooting/lyra-ui": patch
---

- `lr-otp-input` no longer fires `lr-complete`, or submits, for a code that your `input` or `lr-input` listener writes. Only the user's own edit completes the field.
- `lr-markdown-editor`: a value that a `beforeinput` or `focus` listener writes during a formatting action stays as written, and a focus listener that moves focus away no longer gets the formatting in the other field.
- `lr-markdown-editor`: `lr-selection-change` also fires when other text takes the selected range, and an editor in a scoped registry without `lr-markdown` shows the plain text with its notice until you define it.
- `lr-tree`: `revealNode()` no longer takes focus from another row that the user chose meanwhile, and a second call ends the first.
- `lr-tree`: `inert`, `hidden` and `aria-hidden` set on a branch that has scrolled out of a long tree now apply to its rows, and all folders follow an `expand-icon` or `collapse-icon` that changes in place.
- `lr-word-cloud` activates a word only when the pointer was pressed on it, not one that replaced it before the release. It also says so when a sparse list was not read to its end.
- `lr-waterfall-chart` shows its limit notice also when none of the steps it read can be drawn.
