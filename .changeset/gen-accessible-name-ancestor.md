---
'@aceshooting/lyra-gen': minor
---

`LyraGenAccessibleName.fromAncestor` lets a role take its accessible name from the nearest labelled ancestor of a listed role, for example `fromAncestor: ['panel']` on a heatmap or chart inside a titled panel (fr_h1VBABV9MhX4HEllRcor2g). `validateView()` accepts the node when that ancestor is named (own name property, `a11y.label` or text) and otherwise still reports `a11y.name` with a hint naming the role; a role outside the list lends nothing, and an unlabelled node outside any such panel still fails. `lr-gen-view` assigns the ancestor's name to the node's first name property unless the node named itself. The exported JSON Schema leaves the cross-node rule to runtime validation, the signature prompt adds `name-from:` only for roles that use it, and static export still requires the node's own name. Roles that do not set it behave as before.
