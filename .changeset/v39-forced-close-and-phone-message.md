---
'@aceshooting/lyra-ui': major
---

- `lr-color-picker` and `lr-tree-select`: `preventDefault()` on `lr-hide` no longer keeps a popup open that has to close. For both, that is a popup that could not be placed, or a control that is disabled or readonly; on `lr-tree-select`, removing it from the document forces it closed too. A closing by the user can still be canceled.
- `lr-command-palette`: `lr-hide` fires after the close, as in the dialogs. A listener finds `open` false and `query` empty; read `query` in `lr-close-request`.
- `lr-command-palette`: an open palette that is removed from the page closes and fires `lr-hide` and `lr-close` with the new reason `'unmount'`. It stayed open before and was open again when you put it back. Moving it within one task still keeps it open. The type `LyraCommandPaletteCloseReason` has the new value too: add it to a `switch` or a record that handles every reason.
- `lr-phone-input`: the default message for an invalid number, also the default of `invalidText`, is "Enter a valid phone number." instead of "The value is invalid." `lr-date-time-input` says "Enter a valid date and time." Update tests that compare the text.
