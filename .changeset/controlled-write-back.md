---
'@aceshooting/lyra-ui': patch
---

Typing survives a host that writes every reported value back, as controlled bindings do. While focus is inside `lr-number-input` (localized or `decimal-separator="any"`), `lr-duration-input`, `lr-time-input`, `lr-phone-input`, `lr-date-input`, `lr-date-time-input` or `lr-known-date`, writing the value the field already holds now keeps the unfinished text instead of clearing it. A different value, a write after blur and a form reset still replace it. `lr-color-picker` no longer ends a drag or a held key on such a write, and an `input` listener on `lr-prompt-input` reads the typed text instead of the text before it.
