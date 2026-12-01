---
'@aceshooting/lyra-ui': minor
---

Add experimental `<lr-element-picker>`, which lets a user pick an element on the page the way browser developer tools do. While `active`, a non-interactive outline and a label tooltip follow the deepest element under the pointer, through open shadow roots and slots. A click, a tap or Enter dispatches `lr-element-pick` with `{ element, rect, label }`; Escape dispatches `lr-element-pick-cancel`. Arrow keys move to the parent, first child and siblings in the composed tree. `exclude` takes a selector whose matches are transparent to picking, and labels never include form-control values.

Add `deepElementFromPoint(x, y, { exclude, root })` and `composedParentElement(element)` at `@aceshooting/lyra-ui/utilities/element-from-point.js`. Unlike `document.elementFromPoint()`, the hit test descends through open shadow roots and reports slotted content where it renders.
