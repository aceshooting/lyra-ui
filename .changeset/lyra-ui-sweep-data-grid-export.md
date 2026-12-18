---
"@aceshooting/lyra-ui": patch
---

`lr-data-grid` `exportDataAsCsv()` adds `.csv` to a `fileName` without an extension, and a download that cannot start now fires `lr-export-error` and announces the localized export failure instead of failing silently.
