---
'@aceshooting/lyra-gen': minor
---

Catalog roles accept host-owned `defaults` and `hostOwned` (fr_BPhj-VGE-fXUFyQfLRS0Ug). `defaults: { rowLabelWidth: 'auto' }` is applied under the node's props before bindings, reads and `prepareProperties`, and shows as the property's `default` in prompts and the JSON Schema; `hostOwned: ['withDataTable']` (a subset of `defaults`) always wins over generated values and drops the property from prompts, `describeCatalogRole()` and the exported schema. `createCatalog()` validates each default against its schema and refuses a host-owned property that is required, bound or a URL sink. Stored views keep validating.
