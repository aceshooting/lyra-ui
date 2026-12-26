---
"@aceshooting/lyra-docs": minor
---

`<lr-docx-editor>` cleans web content that is pasted or dropped into a document: SVG and remote images, unsafe links and embedded document parts that the editor would refuse to open are left out. Dropped content lands where it is dropped, and the selected text stays.

- **Breaking:** links other than HTTP(S) without credentials, `mailto:` and places in the same document are no longer active in an opened document. This includes `tel:`, `ftp:` and relative links, and no option turns them on again. Migration: give a link that readers must open an absolute `https://` address.
- `<lr-xlsx-editor>` shows the formula, not a blank cell, when a workbook stores no calculated result, as openpyxl writes it.
- A document is refused when an editor control cannot be loaded, instead of opening with missing controls.
- A double click on Delete image or on a table button, or a second Enter in an image dialog, no longer shows an error for an edit that worked.
- `<lr-xlsx-editor>`: text copied from a workbook that a spreadsheet program would read as a formula is escaped for every leading character that can start one, also in the hidden results of formulas.
- An SVG image that names its gradients or patterns in a `style` can no longer hide how often they are nested.
- `<lr-docx-editor>`: when the command palette, the find bar or a document panel cannot be loaded, it is announced, and the next request loads it again.
