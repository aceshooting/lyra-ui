---
"@aceshooting/lyra-ui": patch
---

Fixes in the popups and in the shared overlay code:

- Dialogs, drawers and other modals stay usable when a component passes them on through two or more slots. Before, the modal became inert together with the page.
- Popups report that they are open (`lr-after-show`, and the promise of `show()`) also when something in them has a paused CSS animation.
- `data-dialog` and `data-drawer` buttons work inside a form whose fields are named like a DOM member, such as `hasAttribute`.
- `lr-popover` and `lr-tooltip`: closing after `showAt()` and opening again in the same task opens at the trigger, not at the old point, and focus returns to the right element.
- `lr-popover`: an opening closes again, instead of waiting without end, when its virtual element reports invalid geometry before the first placement. Popovers without a group no longer end up with two of them open when a `lr-hide` listener opens a third one.
- `lr-tooltip`: `hide()` and `open = false` return focus to the `returnFocusTo` of a `showAt()` tooltip. Changing `trigger` drops a queued opening that the new value does not allow.
- `activateOverlay()`: Tab stays inside a modal when `onTab` closes the popup above it; an overlay that its own `beforeInitialFocus` or `preferredInitialFocus` closes no longer takes the focus; `lockScroll` keeps its first value when you reuse the options object; and a `--lr-overlay-stack-base` that an ancestor changes applies at the next stack change.
