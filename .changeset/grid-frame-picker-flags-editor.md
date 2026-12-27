---
'@aceshooting/lyra-ui': patch
---

- `lr-data-grid`: setting `frame` no longer adds the deprecated `appearance` attribute. A page that uses `appearance` keeps it.
- `lr-locale-picker` shows no empty flag column when none of the flags can be loaded. When some load, the names stay in line.
- `lr-image-editor`: assigning `editState` reports the change under that name to `willUpdate()` and `updated()` of a subclass, also when the edit is the same.
