<!-- GENERATED from llms/viewers/lr-docx-editor.md -->

# `lr-docx-editor`

- **Import** `import '@aceshooting/lyra-docs/docx/editor';` (registers the tag; ships in `@aceshooting/lyra-docs`)
- **Class** `LyraDocxEditor`, unregistered from `@aceshooting/lyra-docs/docx/editor.class`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `experimental` since `0.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** `@aceshooting/lyra-docs` [CHANGELOG.md](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-docs/CHANGELOG.md)
- **Deprecated attribute** `read-only` — Use `readonly`.
- **Deprecated property** `readOnly` — Use `readonly`.
- **Optional peers** none
- **Themeable via** 177 parts, 17 custom properties — see `packages/lyra-docs/custom-elements.json`
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-docx-editor-border`, `--lr-docx-editor-radius`; `workspace`: `--lr-docx-editor-border`, `--lr-docx-editor-radius`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-docx-editor`

Companion element from `@aceshooting/lyra-docs`: an in-browser `.docx` editor driven by a session from `createDocxSession()`. The package root registers nothing; import `@aceshooting/lyra-docs/docx/editor` and `@aceshooting/lyra-docs/docx/editor.css`. Its attributes, events, parts and custom properties are in `packages/lyra-docs/custom-elements.json` and the generated per-tag page; the foundation guide (`llms/shared/ai-and-peers.md`) covers command search, the review panels and toolbar placement. Use `readonly`, also in selectors such as `lr-docx-editor[readonly]`: only `readonly` is reflected, and `read-only`/`readOnly` are deprecated.
