---
"@aceshooting/lyra-ui": patch
---

- `lr-thread-list`: End, Home and the arrow key from the search field reach their row also when a style sheet sets `scroll-behavior: smooth` on the `viewport` part. Before, the focus could stop at another row.
- `lr-tree`, `lr-file-tree` and other components with a `treeSource`: `revealSourceKey()`, End, Home and the arrow keys reach their row also when a style sheet sets `scroll-behavior: smooth` on the list. Before, `revealSourceKey()` could return `false`.
- `lr-log-viewer`: a smooth jump to the newest line stops when the reader presses a scroll key or the page scrolls elsewhere, and no longer pulls them back. It ends when the viewer is removed, and the viewer follows the newest line again when it returns.
- `lr-log-viewer`: a match that is revealed while the viewer is hidden is in view once it is shown. Completely new `entries` start at the first line.
- `lr-log-viewer`: `data-lr-motion` is also respected when it is set outside the shadow root the viewer is in.
