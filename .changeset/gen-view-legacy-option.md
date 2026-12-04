---
'@aceshooting/lyra-gen': minor
---

`lr-gen-view` gains a `legacy` property and attribute that brings a stored document up to today's contract before validation, like `validateView(view, catalog, { legacy: true, normalize: true })`: each role's `legacy` normalizer rewrites retired props and the normalize repairs apply (such as a hidden legend on a multi-dataset chart), so an older stored document renders instead of having those nodes isolated or rejected. It is off by default.
