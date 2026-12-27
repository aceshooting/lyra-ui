---
"@aceshooting/lyra-ui": major
---

Breaking change: after `removeAttribute()`, a property of the type `string` is its default again, and no longer `null`. So `el.label` reads `''` and `el.headingLevel` its declared level. The sizes that take a number or a CSS length do the same: `width` and `height` of `lr-graph` and `lr-knowledge-graph-explorer`, `height` and `max-height` of `lr-mcp-app`, `gap` and `row-height` of `lr-dashboard-grid`, `thumb-width` of `lr-page-rail`, and both breakpoints of `lr-multi-split`. Code that compares such a property with `null` to see whether the attribute is there must use `!el.hasAttribute('label')`: `el.label === ''` is also true with `label=""`. Properties typed `string | null` keep their component-specific behavior.

Removing the `hotkey` attribute of `lr-command-palette` no longer switches its keyboard shortcut off, but restores `mod+k`. Set `hotkey=""` to switch it off.

`lr-search-query-input` switches `spellcheck` and `autocorrect` off again when their attributes are removed.
