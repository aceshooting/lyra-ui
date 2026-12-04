---
'@aceshooting/lyra-gen': patch
---

`planDashboard` no longer reports `panel.empty` for a panel whose content carries its data in props (a bar list's `items`, a table's `rows`, any exportable data role, or a non-empty array or object property declared by the catalog).
