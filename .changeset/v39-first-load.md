---
"@aceshooting/lyra-ui": major
---

- An application with a button, an input, a dialog, a checkbox and a badge downloads about 4 KiB less JavaScript (gzip) before its first render than with 38.4.0, 3.7% less.
- **Breaking:** `lr-dialog` and `lr-drawer` no longer register `lr-icon-button`. Import `@aceshooting/lyra-ui/components/lr-icon-button.js` where you use that element.
- **Breaking:** the close button of `lr-dialog` and `lr-drawer` is one native `<button>`. It carries the parts `close-button`, `close-button__base`, `close-button-control` and `close-button__button`, so a rule that styled the wrapper and the control apart now reaches the same element. Its size, its colors and the `--lr-dialog-close-*`, `--lr-drawer-close-*` and `--lr-icon-button-*` tokens work as before.
- **Breaking:** while a dialog, drawer or other modal surface is open, the page is locked with `overflow: hidden` on `<body>` when `<html>` has `overflow: visible` and no scrollbar width has to be compensated for. Before, it was always on `<html>`. Code that reads `document.documentElement.style.overflow` to detect the lock should also read `document.body`. Opening and closing a dialog takes about half the style work.
- An input, a checkbox or a dialog with `aria-describedby` loads the code that forwards the description when the first one appears on the page, and renders once it is there.
- `lr-button` no longer writes its unset boolean attributes while it mounts.
- 23 components with native fields of their own, such as `lr-table`, `lr-pagination`, `lr-date-picker` and `lr-tool-select-dialog`, download 0.25 to 1.8 KB less JavaScript (gzip) before their first use. The code that keeps text and choices a visitor entered into a server-rendered field loads on server-rendered pages only, beside the hydration code. When it cannot load, a changed `<select>` of these components keeps its choice too.
