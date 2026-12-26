---
"@aceshooting/lyra-ui": patch
---

A page no longer freezes when a component works inside a `<form>` that has a control named `parentNode`, `parentElement` or `assignedSlot`.

Such a control hides the form's own property. Opening a modal overlay, an anchored popup or a context menu, selecting text, scrolling a row into view, and radio groups, toggle groups, options, trees, tabs and details with such a form in their content could loop for ever.

Controls named `children`, `inert`, `matches`, `hasAttribute` or `querySelector` no longer cause errors either: a modal overlay makes every other control of the form inert, and the form's controls stay reachable by keyboard.
