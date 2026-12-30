---
'@aceshooting/lyra-ui': patch
---

`lr-prompt-input`: a capture listener hears `lr-mention-select` once, with its `trigger`, and only when the pick is inserted. It also heard the event of the inner list before, and `lr-mention-close`. `lr-menu`: a submenu that is removed no longer takes the focus when the user had already gone on after its focused element was removed, and focus on the page element itself counts as lost. A row that a `drilldown` submenu covers has no computed `aria-label`. `data-dialog` and `data-drawer`: a click event that is dispatched again opens the dialog of its latest element also when dialogs were replaced in between. `lr-mention-popover`: typing keeps the running placement of the open list, so the list no longer hides for a moment at each key, and the caret is measured once per key instead of up to six times, and not at all while the page scrolls.
