---
"@aceshooting/lyra-ui": patch
---

Preserve focus moved by application listeners during keyboard navigation, popup placement, and removal of focused controls. Highlight navigation follows the requested item through a reorder, removing the last focused combobox tag returns to the editor, and a context menu closes when its anchor is removed even without ResizeObserver.
