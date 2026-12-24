---
'@aceshooting/lyra-ui': patch
---

- The accessible name of `lr-tab` and other components that read their slotted text no longer gets extra spaces where a template splits one run of text, so `${1}. ${'Core'}` is announced as "1. Core".
- Correction to the 38.3.0 notes: since 38.3.0 the visual required marker is no longer part of a form control's accessible name. Tests that look a field up as "Label *" must use "Label".
