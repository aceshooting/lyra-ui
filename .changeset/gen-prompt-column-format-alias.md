---
'@aceshooting/lyra-gen': patch
---

The JSON catalog prompt spells the table and data-grid column `format` once in `shared.columnFormat` and references it with `{"$ref":"columnFormat"}`, as it already does for the shared number format; a prompt that includes both roles is about 1.9K characters shorter. Validation is unchanged.
