---
"@aceshooting/lyra-gen": patch
---

Map validation now applies `propertyNames` length limits to declared keys as well as additional keys, matching the exported JSON Schema. Hosts that declare keys outside the range can adjust the bounds to include them. Exporting nested schemas also avoids repeatedly copying their annotations.

Exported schemas now require `children` when a role specifies a positive minimum child count, either overall or for a particular child role.
