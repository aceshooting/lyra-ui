---
"@aceshooting/lyra-ui": patch
---

- `lr-thread-list`: End, Home and the arrow key from the search field reach their row also when a style sheet sets `scroll-behavior: smooth` on the `viewport` part. Before, the focus could stop at another row.
- `lr-tree`, `lr-file-tree` and other components with a `treeSource`: `revealSourceKey()`, End, Home and the arrow keys reach their row also when a style sheet sets `scroll-behavior: smooth` on the list. Before, `revealSourceKey()` could return `false`.
