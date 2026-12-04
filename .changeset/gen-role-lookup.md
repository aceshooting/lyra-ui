---
'@aceshooting/lyra-gen': minor
---

`describeCatalogRole()` and `listCatalogRoles()` resolve aliases and take a text query (fr_y5qxrvdzZ_mOUtDn5vbpqw). `describeCatalogRole(catalog, 'donut')` accepts a `type` alias (case-insensitive; a role name wins) and returns the canonical role's reference with `requestedType` echoing the input; an alias shared by several roles returns `{ requestedType, ambiguous: true, candidates }`; unknown names still throw `RangeError`. `listCatalogRoles(catalog, { query, limit })` ranks by role, alias and summary matches (adding `matchedBy`) and drops non-matches; without options it is unchanged.
