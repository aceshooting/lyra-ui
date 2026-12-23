---
'@aceshooting/lyra-ui': patch
---

- `lr-span-waterfall` and `lr-trace-tree` with over 1,000 rows no longer jump to the end in Chromium browsers when a scroll moves far through the list.
- `updateComplete` on `lr-data-grid` now also waits for the controls of the columns menu when the menu loads on demand.
