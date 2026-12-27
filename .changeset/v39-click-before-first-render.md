---
'@aceshooting/lyra-ui': patch
---

- Calling `click()` on a new `lr-conversation-item` or `lr-menu-item` before its first render no longer throws.
- A `click()` on a connected component that has not rendered yet is no longer lost, for example on the `lr-button` actions of `confirm()`: it takes effect once the component has rendered, once for each call. A disabled component stays inert.
