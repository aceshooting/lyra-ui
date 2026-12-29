---
"@aceshooting/lyra-ui": patch
---

Mounted components update their text when the document language changes immediately before `setLyraLocale()`, even if the application has already read the new locale.
