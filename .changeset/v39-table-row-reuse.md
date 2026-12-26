---
"@aceshooting/lyra-ui": major
---

`lr-table` reuses row elements by default. When sorting, filtering or paging replaces rows, an entering row takes over the DOM of a leaving one, so far fewer elements are created.

- A `<tr>` can therefore show another record later. Rows the user interacted with and rows returned by `rowElement()`, `cellElement()` or `expandedContentElement()` keep their own elements.
- An `lr-table` whose body contains custom elements, images or other media behaves as before; `recycle-rows` still opts it in.
- Set `without-row-reuse` when code changes elements inside native cells directly, or keeps rows it found with its own query.
