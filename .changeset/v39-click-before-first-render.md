---
'@aceshooting/lyra-ui': patch
---

- Calling `click()` on a new `lr-conversation-item` or `lr-menu-item` before its first render no longer throws.
- A `click()` on a connected component that has not rendered yet is no longer lost, for example on the `lr-button` actions of `confirm()`: it takes effect once the component has rendered, once for each call. A disabled component stays inert.
- Such a waiting `click()` is dropped when the component is removed, also when it is inserted again before it renders, and when the component ignores clicks at the time of the call: in a disabled `fieldset`, `lr-export-button` with `loading`, or `lr-zoomable-frame` with `without-interaction`. An error that `click()` throws is reported as an ordinary error.
- `lr-tab`: a `click()` before its group has rendered selects the tab. On a disabled tab `click()` sends no `click` event, like on a native button.
- `lr-chat-composer`, `lr-graph-query-builder`, `lr-rubric-form`, `lr-signature-pad`, `lr-time-input`, `lr-token-input`, `lr-tool-param-form` and `lr-transfer-list`, whose `click()` moves the focus into the component: a `click()` before the first render no longer takes the focus back when it moved elsewhere in the meantime, for example while `lr-tool-param-form` still loads a field.
