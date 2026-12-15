---
'@aceshooting/lyra-ui': patch
---

Fix follow-up defects in form-control labelling, `lr-rich-text-editor` and immutable collection properties:

- A form control keeps a host `aria-label` with surrounding spaces when its trimmed text matches the associated external `<label>`, instead of falling back to its default name.
- A disabled control such as `lr-input` or `lr-rich-text-editor` is named by its external `<label>` even when an enabled button is slotted into it. The button keeps its own name.
- `lr-rich-text-editor` fires `lr-content-filtered` before `input` and `lr-input` for `insertContent(html, { as: 'html' })`, as it already did for paste and drop. Removing the editor in that listener suppresses the edit events that would have followed.
- `editorReady` resolves `false` when an `lr-rich-text-editor` is disconnected before its engine starts to load, instead of never settling.
- A component setter that rejects a collection by assigning the previous one back now takes effect, and a setter that throws leaves the previous collection's record in place.
