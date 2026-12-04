---
'@aceshooting/lyra-gen': patch
---

A role whose accessible-name property is listed in `required` and that sets `accessibleName.fromAncestor` no longer fails `props.required` when a named ancestor of a listed role supplies the name; the property stays required at the root or outside such an ancestor. The signature prompt profile marks that property `@^` with one legend sentence (only when a role uses it) instead of `!`, and the exported JSON schema no longer lists it in `required`.
