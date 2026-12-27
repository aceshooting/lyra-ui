---
"@aceshooting/lyra-ui": patch
---

- `lr-thread-list`: End, Home and the arrow key from the search field reach their row also when a style sheet sets `scroll-behavior: smooth` on the `viewport` part. Before, the focus could stop at another row.
