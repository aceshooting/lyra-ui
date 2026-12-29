---
'@aceshooting/lyra-ui': patch
---

`lr-radio-group`, `lr-toggle-group` and `lr-accordion` no longer place their tab stop on an item with `visibility: hidden`. In a hidden group, an item that is set back to visible gets the stop. A radio group in a `<fieldset>` that was disabled at first can be reached with the keyboard once the fieldset is enabled, and toolbars notice when a fieldset around them enables or disables their slotted buttons.
