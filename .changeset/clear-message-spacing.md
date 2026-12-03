---
"@aceshooting/lyra-ui": major
---

Omit blank metadata and leading space when `lr-thread-list` row renderers return empty text, templates or mapped lists. Add `--lr-message-actions-gap` to theme message toolbar spacing.

The `renderMeta` callback can now return a string, Lit's `nothing`, or a nullish value alongside a `TemplateResult`. Applications that invoke the callback directly can pass its result to a Lit child expression, or narrow it before accessing template-specific properties.
