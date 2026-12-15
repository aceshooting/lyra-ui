---
'@aceshooting/lyra-ui': patch
---

Harden `lr-graph-query-builder`, `lr-kanban`, `lr-pagination` and `lr-pivot-table`.

`lr-graph-query-builder` lets an external `<label for>` name the region instead of its localized fallback. It keeps an empty hint hidden for content assigned to an unrendered `help-text` slot. Controlled fields now always show the builder's model, even after a listener reverts `value` or a save name is cut to 256 characters. `form.reset()` now also clears the nested fields' own user-invalid state. While the builder is disabled, including the moment a disabling fieldset blurs a field, it reports no field errors, does not treat blurs as interaction and ignores save-name edits. Type lists and saved queries are read from own data properties only, without accessors or species constructors, and whitespace-only types are dropped. Each hop bound is read once. The validity controller shared with `lr-rubric-form` and `lr-tool-param-form` publishes no field errors while validation is barred, and it reports real validity through degraded `ElementInternals` stand-ins.

`lr-kanban` no longer paints hover on disabled cards. A held card returns to where it started when the host disables or truncates it mid-move. The preview index is clamped, and a move into a removed column is never committed. Focus stays on controls inside cards, and focus the user moved elsewhere is left alone. A drop index from stale DOM is never negative. Applying a move keeps repeated references and same-id records intact.

`lr-pagination` keeps the page field's editing events inside the pager, so an ancestor cannot veto a typed jump. While typing, it flags an unparseable entry, or a jump past the last known page when `has-next` is false, as invalid. It returns focus to the applied page even when focus fell to the document root, and it re-applies `offset` when the same value is written again after a `page` change. A disabled or loading current page no longer paints hover and press fills, and the pager uses the shared interaction transition.

`lr-pivot-table` reads caller arrays and config objects without running hostile getters or proxy traps, and it caps axis nesting and config scanning. `min` and `max` no longer depend on whether `-0` or `0` comes first. The dragging fill now stays under hover. A drag is abandoned when the builder closes or the dragged chip disappears. Focus moves on from a removed toggle or chip without stealing it from other trees. Chips from another realm can be dragged, and column headers refresh for private-use message locales.
