---
"@aceshooting/lyra-ui": patch
---

Align strict TypeScript declarations with component behavior. Supported resets accept explicit `undefined`, and nullable attribute reads require narrowing after attribute removal. Custom catalog rows, swatches, marks, list items and virtual overlay positions accept explicit `undefined` in supported optional fields. Framework bindings accept the setter reset values for heatmap sizing, image crop editing, avatar limits and currency catalogs. Currency pickers reuse validated catalog snapshots when they are assigned again.
