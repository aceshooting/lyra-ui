---
'@aceshooting/lyra-gen': minor
---

`lr-gen-view` gains a `legacy` property and attribute that normalizes stored nodes before validation exactly like `validateView(view, catalog, { legacy: true })`, so an older stored document with retired props renders instead of having those nodes isolated or rejected. It is off by default.
