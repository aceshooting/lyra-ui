---
"@aceshooting/lyra-ui": minor
---

`lr-pdf-viewer` can annotate and fill forms. `annotate` adds highlight, drawing, rectangle, note and signature tools with comments, deletion, undo and redo, by pointer and keyboard. Annotations are plain `annotations` data in PDF user space, so they keep their place across zoom and page rotation, and every user change is a cancelable `lr-annotation-create`, `-update` or `-delete` request followed by `lr-annotation-change`. `forms` renders the document's AcroForm text, checkbox, radio, choice and signature fields as native controls, with `formValues` and `lr-form-field-input`/`lr-form-field-change`. Signature fields open `lr-signature-pad` in a dialog. The drawing and form runtime loads only when `annotate` or `forms` is enabled or annotations are supplied, and the signature dialog loads on first use. Nothing is written into the PDF bytes; the docs describe how a host saves the data.
