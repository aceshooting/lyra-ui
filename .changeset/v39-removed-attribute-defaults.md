---
"@aceshooting/lyra-ui": major
---

Breaking change: after `removeAttribute()`, a property of the type `string` is its default again, and no longer `null`. So `el.label` reads `''` and `el.headingLevel` its declared level. The sizes that take a number or a CSS length do the same: `width` and `height` of `lr-graph` and `lr-knowledge-graph-explorer`, `height` and `max-height` of `lr-mcp-app`, `gap` and `row-height` of `lr-dashboard-grid`, `thumb-width` of `lr-page-rail`, and both breakpoints of `lr-multi-split`. Code that compares such a property with `null` to see whether the attribute is there must use `!el.hasAttribute('label')`: `el.label === ''` is also true with `label=""`. An optional property (`string | undefined`, or an optional set of words such as `target` of `lr-breadcrumb-item`) reads `undefined`, as before the attribute was set. This holds for `label` where it is optional: compare with `undefined`, or test with `el.label == null` if the code must also run with 38. In many form controls and dialogs `label` reads `''` instead. Properties that also accept `null` keep reading `null`, such as `label` of `lr-avatar`; `label` of `lr-kanban` and `lr-pivot-table` reads `undefined`. So do `min`, `max` and `step` of `lr-input`, while a removed `step` of `lr-number-input` reads 1.

Removing the `hotkey` attribute of `lr-command-palette` no longer switches its keyboard shortcut off, but restores `mod+k`. Set `hotkey=""` to switch it off.

Two components work again after such a removal: `lr-button` without its `formaction`, `formenctype`, `formmethod` or `formtarget` submits as the form says (a `null` value counts as not set too), and `lr-scatter-chart` with a color scale renders without `color-label`.

`lr-search-query-input` switches `spellcheck` and `autocorrect` off again when their attributes are removed.
