---
'@aceshooting/lyra-gen': patch
---

`buildCatalogPrompt` and `buildRefinementPrompt` now state, for a catalog with bindable roles, that a visible condition must never hide the control that writes its state (the rule the `visible.self-owned` warning enforces). The preset prompt fixtures grow by 70 characters for the presets that include a bindable role.
