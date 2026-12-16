---
"@aceshooting/lyra-ui": patch
---

Fix state, focus and reflection edge cases in layout components:

- `lr-filter-bar`, `lr-scroller` and `lr-multi-split` include the reflected defaults of their fixed-choice properties in server-rendered markup again.
- `lr-segmented` (`size`), `lr-tab-group` (`placement`, `activation`, `overflow`), `lr-stepper` (`orientation`, `narrow-orientation`, `orientation-breakpoint-basis`) and `lr-step` (`variant`, `attention`) resolve an unsupported value to the default as soon as it is written, and repair the attribute.
- `lr-tab-group` keeps the active panel visible when a panel without a tab is added or removed and its name changes another panel's internal slot.
- `lr-filter-bar` discards every pending debounced draft when `value` is set to `null` or `undefined`, ignores inherited object keys in text controls, and keeps focus inside when several updates follow each other closely.
- `lr-carousel` without `loop` runs no autoplay timer while it rests on its final page.
- `lr-segmented` moves focus to the new segment when an `lr-change-request` listener prevents the request and assigns the proposed `value` itself.
- `lr-split-panel` follows the pointer and applies its limits correctly after an ancestor's CSS scale changes.
- `lr-multi-split` keeps control of its panels when it is moved while its drawer is open, within a page or to another document, no longer returns focus into a document it has left, and restores the author's styles and attributes of a panel taken over by a split that reconnects in the same turn.
- `lr-app-rail-item` moves focus to its own control when its last, focused child is removed, and its current row is readable throughout in forced-colors mode. Items moved out of a detached `lr-app-rail-item` or `lr-app-rail-group` no longer stay icon-only.
- `lr-accordion` arrow keys skip an item that was removed in the same turn, and `lr-details` stays closed and silent when a group member that closes for it removes it from the page, and announces nothing more for a transition once it moves to another document. A transition no longer hangs when the frame holding `lr-details` or `lr-accordion-item` is removed.
- `lr-menubar-item` makes its menu inert again when the focused menu item is removed, or its menu is replaced, while it closes.
- `lr-dock-panel` draws the focus ring of its collapse button inside the button, so it is not clipped.
- `lr-section-nav`, `lr-navigation-menu`, `lr-responsive-panel`, `lr-stepper`, `lr-tab-group` and `lr-widget` keep a non-empty `aria-label` attribute when `accessibleLabel` is set to an empty string.
