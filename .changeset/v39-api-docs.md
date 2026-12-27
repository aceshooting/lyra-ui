---
'@aceshooting/lyra-docs': minor
---

- `<lr-docx-editor>` takes `readonly`, as an attribute and a property, like `<lr-xlsx-editor>` and every other field. Before: `read-only`/`readOnly`. After: `readonly`. The old names still work and warn in development, but setting the `readOnly` property now sets the `readonly` attribute, not `read-only`: change a selector such as `lr-docx-editor[read-only]` to `lr-docx-editor[readonly]`.
