---
'@aceshooting/lyra-gen': minor
---

`LyraGenComponent` gains `minChildren`, `maxChildren` and per-role `childLimits` (fr_9gSigTuSnwlqVEZsZ2xM2g). `validateView()` reports `children.min`, `children.max`, `children.role-min` and `children.role-max` at the node's `/children` path (isolatable and repairable, so repair rounds see them), `exportCatalogJsonSchema()` emits `minItems`/`maxItems` and `contains` with `minContains`/`maxContains`, and `buildCatalogPrompt()` and `describeCatalogRole()` show the bounds (signature profile: `children:panel[1..5] count:1..6`, its legend line added only when used). Roles that declare nothing are unchanged; a repeat's single template child is not counted.
