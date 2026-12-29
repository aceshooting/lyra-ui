---
"@aceshooting/lyra-ui": major
---

- In `lr-filter-bar`, use a string array for `defaultValue` on a `checkbox-menu` or a multiple `combobox`. Use a string for `text`, `select`, `date`, `date-range` and a single-value `combobox`. The wrong shape is a type error and is ignored. Previously, `reset()` could store a value the control could not show. Use `defaultValue: 'x'` instead of `['x']` for a text filter. The `chip` and `custom` types still accept a string, a string array or a boolean.
- `lr-filter-bar`: `filters` reads as `readonly LyraFilterBarFilterDefinition[]`, no longer as the type of the assigned tuple, because invalid and repeated definitions are left out and the array is frozen. Find a definition by its `filterId`. In `LyraFilterBarValueFor`, a `combobox` whose `multiple` is a `boolean` variable gives `string | readonly string[]`; narrow it with `typeof value === 'string'`.
- `LyraFilterBarComboboxDefinition` is a union. Use an intersection to add fields in place of extending or merging the interface. When setting a default, branch on a dynamic `multiple` flag so each definition has the matching default.
- `lr-filter-bar`: a callback of a replaced custom filter no longer changes a pending edit of the new one.
- `computeMasonryLayout()` places every height of a dense array and stops only at 10,000 missing entries. It reads own data fields of a plain object, so a class instance gives an empty layout; pass a plain copy.
- `lr-dock-panel`: when you replace `lr-resize-input` with `lr-resize`, ignore events from elements inside the panel, for example with `event.target === panel`; an `lr-split-panel` there fires `lr-resize` with another detail.
- An inline `lr-responsive-panel` that closes with focus inside returns focus to its opener. Move focus before closing to send it elsewhere.
- `lr-menubar-item` and `lr-menu-item` attach a menu that is defined later in a scoped registry, and a definition of another library copy no longer locks the page.
- `lr-menu`: choosing a radio item looks at the items that are in the menu at that moment, so a radio that a listener moved to another menu keeps its state, and a radio item with a submenu keeps its choice for later.
- `lr-drilldown-panel` also shows the property limit when none of the first 128 properties of an entity is usable.
