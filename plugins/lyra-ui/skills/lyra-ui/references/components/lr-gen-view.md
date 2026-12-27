<!-- GENERATED from llms/agent-tools/lr-gen-view.md -->

# `lr-gen-view`

- **Import** `import '@aceshooting/lyra-gen/gen-view.js';` (registers the tag; ships in `@aceshooting/lyra-gen`)
- **Class** `LyraGenViewElement`, unregistered from `@aceshooting/lyra-gen/gen-view.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `1.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** `@aceshooting/lyra-gen` [CHANGELOG.md](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-gen/CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 18 parts, 7 custom properties — see `packages/lyra-gen/custom-elements.json`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-gen-view`

Companion element from `@aceshooting/lyra-gen`: renders a generated, catalog-validated view and reports validation, loading and action failures through `lr-gen-error` (`{ diagnostics }`), and a view that renders with something left out through `lr-gen-warning` (`{ diagnostics, isolated }`). The package root registers nothing; import `@aceshooting/lyra-gen/gen-view.js`. Its attributes, events, parts and custom properties are in `packages/lyra-gen/custom-elements.json` and the generated per-tag page.
