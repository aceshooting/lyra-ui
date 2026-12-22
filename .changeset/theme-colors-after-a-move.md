---
'@aceshooting/lyra-ui': patch
---

Components that resolve theme values in script (charts, code blocks, `lr-markdown`, `lr-heatmap`, `lr-qr-code` and others) now re-read them after they update or move inside a parent that has not rendered its slot yet. A chart moved into a newly created panel, as `lr-gen-view` does between dashboards, kept its fallback grid, label and series colors until something else redrew it.
