---
"@aceshooting/lyra-ui": patch
---

- A look or override that gives a spacing, a control height or `--lr-theme-icon-button-size` for only one mode is also painted in the other mode before `theme.css` has loaded.
- Popups inside a closed shadow root stay open when content slotted into that root is pressed.
- `lr-key-value-input`: after a list that was too large to keep whole, the first edit by the user accepts the entries that are shown, so the form can be submitted. The note about the omitted entries stays.
