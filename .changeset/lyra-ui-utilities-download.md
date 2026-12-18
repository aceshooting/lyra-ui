---
"@aceshooting/lyra-ui": minor
---

Add the `@aceshooting/lyra-ui/utilities/download.js` subpath exporting `downloadBlob`, and export `AnnouncementSinkController` from `utilities/announcer.js` and the `utilities` barrel, so companion packages can start downloads and manage live-region handles without deep imports. The existing `export-button/csv.js` and root exports are unchanged.
