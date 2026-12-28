---
"@aceshooting/lyra-ui": major
---

- **`lr-dropdown trigger="manual"` no longer opens with ArrowDown or ArrowUp.** `manual` now refuses every interaction, as the guide says and as clicks already did. Before: the arrow keys opened the menu. After: call `show()` from your own `keydown` listener to keep them. Reason: an application that decides itself when a menu opens could not prevent it.
- `lr-popover` and `lr-dropdown` close on a press inside a form with a field named `hasAttribute`, and popovers, tooltips and their positioning accept a form with fields named like other DOM members as anchor, owner or boundary.
- `lr-popover`, `lr-dropdown` and `lr-tooltip`: a write of `open` in a `lr-show` or `lr-hide` listener counts before the first render too, also together with `preventDefault()`. `hide(options)` uses the options as they were at the call.
- `lr-popover`: Escape returns the focus also from a control inside the anchor, such as the button in an `lr-button`, or inside `interactionBoundary`. Focus inside the trigger stays there unless you set `returnFocusTo`. A shared `trigger="hover-card"` popover opens when `forElement` moves to an element that has keyboard focus.
- `lr-tooltip`: setting or removing an empty `aria-label` updates the name or description of the trigger, content that is defined later names it too, and `full-width-trigger` stretches a trigger in the default slot.
- `lr-dropdown` opens with the arrow keys when `lr-menu` is not defined yet.
- A dialog or popup below an open tooltip or preview of `lr-usage-badge`, `lr-tool-call-chip`, `lr-app-rail-item`, `lr-bar-list`, `lr-citation-badge` or `lr-entity-chip` returns the focus when it closes.
- `place()` keeps the options it was called with when you change or reuse the object.
- An `anchor` that you assign to a document viewer just before you remove it waits until the viewer is in the page again. Before, it searched for five seconds and reported a result.
- `lr-neighbor-list` and `lr-graph` no longer shift a clipped axis when they reveal an item.
- Scrolling glass surfaces that were first shown with the solid surface get their blur after a switch to glass.
- In forced colors, a disabled selected option of `lr-select` is no longer painted as an active selection, and the focus ring of a hovered `lr-popover` close button stays visible.
