---
"@aceshooting/lyra-ui": major
---

Large data-driven trees mount only the rows near the viewport.

`lr-tree` with more than 500 nodes in `data`, and `lr-file-tree` with a listing of more than 500 nodes, no longer create an element for every row. A tree of 5,000 open rows now needs about 2,500 DOM nodes instead of about 390,000. Keyboard navigation, selection, reordering, bulk operations, events and find-in-page still cover all rows.

This affects code that queries, styles or observes every `lr-tree-item` of such a tree:

- `querySelectorAll('lr-tree-item')` and a `MutationObserver` see only mounted rows. Use `selectedItems`, event details or your own data.
- Rows are siblings: a branch item no longer contains its child rows, so a style or attribute on it does not reach them. `inert`, `hidden` and `aria-hidden` still exclude the subtree.
- Events of a row that is not mounted come from the tree itself, with the same detail.
- `select()`, `click()`, `expand()` and `collapse()` work on the item of a row that is not mounted, and a lazy row keeps its request there, also when the tree grows past 500 nodes while it loads. In an `lr-lazy-load` listener, check `item.loading` instead of `item.isConnected`.
- Expanding and collapsing is not animated, and printing shows only the mounted rows.

Set `without-windowing` on `lr-tree` or `lr-file-tree` to mount every row as before. Trees of up to 500 nodes and author-written `lr-tree-item` elements do not change.

New: `lr-tree.revealNode(id)` opens the ancestors of a data row, scrolls to it and focuses it.
