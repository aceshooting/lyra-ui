---
'@aceshooting/lyra-gen': minor
---

`buildCatalogPrompt()` gains `fullRoles`: the listed roles are described in full (signature or compact JSON, plus their examples) and every other catalog role becomes one `role -- purpose` line in an `Also available (valid roles; read a role's full description before using it):` block, so a large catalog prompt shrinks while every role stays valid output. Required child roles of a full role and roles named in `examples` are promoted to full; an unknown role throws a `RangeError`. Validation, `exportCatalogJsonSchema()` and the default prompt (option absent) are unchanged.
