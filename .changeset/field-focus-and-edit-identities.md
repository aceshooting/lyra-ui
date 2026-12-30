---
'@aceshooting/lyra-ui': major
---

- Moving between fields inside `lr-prompt-studio` no longer relays `blur` and `focus` on the host. To save edits made inside the studio, listen for `lr-change` and read `detail.messages` and `detail.variables`.
- Field errors in `lr-tool-param-form` stay with their fields even when a top-level property name matches the path notation of a nested field.
- `lr-mention-popover` keeps a click with the suggestion that was displayed. `lr-context-inspector` and `lr-tool-result-view` report copy failures through `lr-copy-error` without a second generic error.
- `lr-source-list` preserves an author-set `role` attribute on a slotted item when that item leaves the list. `lr-document-preview` paints regions from the latest highlight assignment.
