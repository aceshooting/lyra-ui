---
'@aceshooting/lyra-ui': patch
---

Fix `lr-gantt` editing, sizing and theming edge cases:

- The progress handle is reachable at 0% and 100%: it stops short of the resize handles instead of sitting underneath them, and each handle has a target of at least 24px. An editable chart leaves a little space below its last row for it.
- Keyboard columns and `aria-colcount` stay in step with the visible columns when the host has padding, borders or a transform, and when the root font size changes while the host keeps its size.
- A chart at the earliest or latest representable date draws labelled ticks with a real position instead of blank ones.
- A combined keyboard drop no longer requests a progress change when a listener of its move or resize request removed the chart or turned `editable` off.
- Derived bar text colors are recomputed when the chart moves to a differently themed place in the page or is reattached in another document.
