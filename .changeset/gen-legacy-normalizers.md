---
'@aceshooting/lyra-gen': minor
---

A role may carry a trusted `legacy(node, { parent })` normalizer that
`validateView(view, catalog, { legacy: true })` applies to stored nodes before validation, so views
written against an earlier role shape (a renamed property, a value a later release requires) stay
replayable without re-declaring the published role. Each rewrite is a `node.legacy` warning; the
normalizer keeps the node's `id`, never reaches `buildCatalogPrompt()` or the exported schemas, and
nothing changes unless `legacy: true` is passed. Hosts that re-declare roles in their own catalog
can replace those overrides with `legacy` normalizers on the published roles.
