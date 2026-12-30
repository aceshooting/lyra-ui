---
"@aceshooting/lyra-ui": patch
---

The Lyra 38 migration reports shorthand and spread bindings that may use old names on `lr-live-chat` and `lr-docx-editor`. It also leaves longer property names such as `hideHistory$` intact.

The migration and usage checks now distinguish shorthand bindings from placeholders inside attribute values. For example, migrating a component leaves `id=plot-{appearance}` intact.
