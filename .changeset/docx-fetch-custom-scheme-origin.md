---
"@aceshooting/lyra-docs": patch
---
`fetchDocxBytes()` and `<lr-docx-editor>.openUrl()` now accept relative and absolute URLs on the page's own custom-scheme origin (such as `app://host/files/a.docx`); other origins and credentialed URLs stay refused.
