---
'@aceshooting/lyra-ui': patch
---

The migration and usage checks now print repeated warnings once with all their locations. JSON reports keep each occurrence. When migrating from Lyra 38, the tool uses the components it finds across the scanned files to narrow event warnings and keeps uncertain cases for review.
