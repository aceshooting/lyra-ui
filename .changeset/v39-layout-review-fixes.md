---
'@aceshooting/lyra-ui': patch
---

Navigation, stepper, split and reorder components handle more page states correctly.

- `lr-section-nav` works with a form as its container, whatever the names of its fields. It also follows `hidden` and `inert` on the elements around the container.
- `lr-segmented` requests and reports an activation that comes right after a write to `value`. `scrollToValue()` ignores a segment that was just removed.
- `lr-reorder-list` keeps the first of two rows with the same value as the owner of that value when a move passes the other. A move whose listener changes `controlled` is dropped.
- `lr-page` returns focus to the control used last when a drawer opens after a refused toggle.
- `lr-split-panel` opens at `default-position` when it was hidden at first and has a `primary` pane. A position that a listener of `lr-resize` or `lr-reposition` sets is no longer stored or reported as the resize of the user: `lr-resize-change` and `lr-reset` do not follow.
- `lr-stepper` ignores the activation of a step that was just replaced or disabled. `data-stepper` buttons also work inside a closed shadow root, and a removed stepper no longer listens to the page. An `lr-step` that leaves its stepper becomes a plain standalone step.
- `lr-tab-group` shows a tab without a panel once the external label of that tab gets text.
- `lr-multi-split` restores a layout whose folded panel had no share, shares the space equally when the only panel with a size leaves, and keeps the options of a `collapsePane()` call when the caller changes the object later.
- During server rendering, `lr-accordion-item`, `lr-timeline-item`, `lr-tab` and `lr-tab-panel` take their group state from their own component. An intervening custom element such as `lr-card` separates them from an outer group.
