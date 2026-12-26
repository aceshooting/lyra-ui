---
"@aceshooting/lyra-ui": patch
---

- `lr-help` has `open` and `disabled` properties: `open` shows or hides the explanation, and `disabled` closes it and disables the trigger.
- `lr-sheet`: `show(index)` called from an `lr-show` or `lr-close-request` listener now applies the snap point it asks for.
- Names and announcements read from slotted content no longer contain extra spaces where a template split the text: `Files (${count})` is read as "Files (3)", not "Files ( 3 )".
