---
'@aceshooting/lyra-gen': minor
---

fr_0Ltm8MYQ0U1zyN7JJ3pwJw: `LyraGenFunction` takes an optional `description` (the built-ins have one) and the registry
exposes `describe()`. `buildCatalogPrompt(catalog, { functions })` appends `Functions (computes fn):` and one compact
`name(arguments) => result -- description` line per function in name order, for both profiles; without the option the
prompt is unchanged. `exportCatalogJsonSchema(catalog, { functions })` restricts `computes.fn` to the registry names
(otherwise any string up to 64 characters, as before). The exported schema's accessible-name alternatives now include a
non-blank `a11y.label` for roles with name properties, matching the validator, so constrained decoding no longer rejects
views the runtime accepts. This changes the exported schema for such roles (it invalidates cached schemas).
