# Generated JSON artifacts

The package ships language-neutral JSON files under `artifacts/` so agents written in other
languages can use the reviewed catalogs without running JavaScript. They are generated from the
built catalogs by `scripts/build-artifacts.mjs`; a freshness test fails when a catalog, prompt or
schema change leaves them stale. Each file is exported individually, for example
`@aceshooting/lyra-gen/artifacts/index.json`.

| File | Content |
| --- | --- |
| `index.json` | `format: "lyra-gen-artifacts"`, `schemaVersion`, every catalog with its id, version and file names, sample views and the saved-dashboard template |
| `<name>.prompt.json` | `format: "lyra-gen-prompt"`, `schemaVersion`, the catalog identity and the exact `buildCatalogPrompt()` text for a whole JSON view |
| `<name>.schema.json` | `exportCatalogJsonSchema()`: JSON Schema 2020-12 with shared sub-schemas in `$defs` |
| `<name>.catalog.json` | `exportCatalogArtifact()`: portable roles, properties, actions and queries, without loaders or host-only members |
| `saved-dashboard.template.json` | `format: "lyra-gen-saved-dashboard-template"`, `schemaVersion`, the catalog name and a validated `lyra-dashboard` definition |

Catalog names are `full` (the reviewed catalog), the [request presets](catalog-presets.md) `chat`,
`forms`, `data`, `retrieval` and `agent-ops`, and `starter-dashboard`: the live dashboard catalog
with the query declared by the `lyra-gen init` starter. The saved-dashboard template wraps that
starter's view as a portable definition that `DashboardStore` accepts, so a host can seed a first
saved dashboard without a model call.

`schemaVersion` describes the artifact envelope and file layout. A reader rejects a version it does
not know. Catalog compatibility follows each catalog's own `id` and `version`, as in
[stored-answer migrations](stored-answer-migrations.md).

The schemas describe structure only. Runtime validation with `validateView()` or `lr-gen-view`
remains required: it also checks references, accessible names, ceilings and other cross-field rules.
Provider structured-output modes differ; confirm that a provider accepts a schema, or use
`exportCatalogSchemaForProfile()` from JavaScript for the closed single-role profile.

The [Python agent host](../examples/python-agent/README.md) is a standard-library example that
loads these files, validates provider output against a schema and serves answers from a fake
provider.

To regenerate after a catalog change, from a repository checkout:

```sh
pnpm --filter @aceshooting/lyra-gen build
pnpm --filter @aceshooting/lyra-gen artifacts
pnpm --filter @aceshooting/lyra-gen check:artifacts
```
