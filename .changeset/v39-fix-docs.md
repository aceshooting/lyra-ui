---
"@aceshooting/lyra-docs": minor
---

`<lr-docx-editor>` cleans web content that is pasted or dropped into a document: SVG and remote images, unsafe links and embedded document parts that the editor would refuse to open are left out. Dropped content lands where it is dropped, and the selected text stays.

- Links other than HTTP(S) without credentials, `mailto:` and places in the same document are no longer active in an opened document. This includes `tel:`, `ftp:` and relative links.
- `<lr-xlsx-editor>` shows the formula, not a blank cell, when a workbook stores no calculated result, as openpyxl writes it.
- A document is refused when an editor control cannot be loaded, instead of opening with missing controls.
