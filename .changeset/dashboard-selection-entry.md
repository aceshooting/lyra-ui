---
'@aceshooting/lyra-gen': minor
---

- `bindDashboardSelection()` has its own entry, `@aceshooting/lyra-gen/dashboard-selection.js`, which registers no element. `dashboard-binding.js` still exports it.
- `lr-gen-view` passes its `strings` overrides to the generated Lyra components.
- Number formats in a view without a locale use English instead of the platform default, and negative durations let the locale place the sign.
