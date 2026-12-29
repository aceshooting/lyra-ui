---
"@aceshooting/lyra-ui": major
---

- In an esbuild bundle with code splitting, a button, an input, a dialog, a checkbox and a badge together load about 3 KiB less JavaScript initially than in 38.4.0 (gzip, about 3%).
- **Breaking:** `lr-dialog` and `lr-drawer` no longer register `lr-icon-button`. Import `@aceshooting/lyra-ui/components/lr-icon-button.js` where you use that element.
- **Breaking:** the close button of `lr-dialog` and `lr-drawer` is one native `<button>`. It carries the parts `close-button`, `close-button__base`, `close-button-control` and `close-button__button`, so a rule that styled the wrapper and the control apart now reaches the same element. Its size, its colors and the `--lr-dialog-close-*`, `--lr-drawer-close-*` and `--lr-icon-button-*` tokens work as before.
- **Breaking:** while a dialog, drawer or other modal surface is open, the page is locked with `overflow: hidden` on `<body>` when `<html>` has `overflow: visible` and no scrollbar width has to be compensated for. Before, it was always on `<html>`. Code that reads `document.documentElement.style.overflow` to detect the lock should also read `document.body`. Opening and closing a dialog takes about half the style work.
- An input, a checkbox or a dialog with `aria-describedby` loads the code that forwards the description when the first one appears on the page, and renders once it is there.
- `lr-button` no longer writes its unset boolean attributes while it mounts.
- In 23 components with native fields, including `lr-table`, `lr-pagination`, `lr-date-picker` and `lr-tool-select-dialog`, the code that preserves text and choices entered before hydration loads only on server-rendered pages. Edited fields keep the latest change even if that code fails to load.
