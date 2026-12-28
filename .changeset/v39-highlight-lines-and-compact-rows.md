---
'@aceshooting/lyra-ui': patch
---

Highlighted code keeps its lines, and compact fields their height.

- `lr-diff-view` and `lr-code-block` show the right text on every highlighted line when the source has a lone carriage return as a line break. Before, the lines after it moved up.
- Highlighting a source with many slow lines stops after about a second, or up to three when it has to be repeated, and leaves the rest plain. Before, only the time of each line was limited.
- A language embedded in another one, such as a script in HTML, no longer stays plain when preparing it takes longer than half a second.
- `lr-code-block` keeps its theme colours when highlighting runs out of time. Before, the whole block stayed plain. The per-category properties such as `--keyword-color` do not apply to such a block.
- `lr-search-query-input`, and `lr-combobox` with a clear button, keep their row height at the sizes `2xs` and `xs`. They were taller than at size `s`, or grew by the border.
- The buttons of a disabled `lr-search-query-input` are dimmed once, like the rest of the field, not twice.
