---
"@aceshooting/lyra-ui": minor
---

`lr-tree` with more than about 100 items written in markup opens, closes and updates faster. Rows outside the view are laid out only when they come near it, also when the items are nested in a few folders; until now that needed more than 100 top-level items or `expandAll()`. Items also read their label once less when they are added.
