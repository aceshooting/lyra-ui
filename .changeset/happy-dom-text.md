---
'@aceshooting/lyra-ui': patch
'@aceshooting/lyra-docs': patch
'@aceshooting/lyra-3d': patch
---

In happy-dom, the names that components read from their content are no longer empty: `label` of an `lr-option` gives its text again. `FormErrorSummaryController` and the DOCX browser port no longer throw there, and `lyra-docs/docx`, `lyra-docs/xlsx` and `lyra-3d/graph-layout` can be imported. Browsers were not affected.
