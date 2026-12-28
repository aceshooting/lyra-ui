---
'@aceshooting/lyra-ui': patch
---

- `lr-tool-approval-dialog`: an edited draft is not sent once another proposal, `readonly` or a closed dialog has taken its place.
- `lr-tool-param-form`: when the filled-in defaults push the value past 50,000 entries, the form reports an error and submits nothing; it submitted a shortened value before. A property name that contains `.` or `[` no longer shares errors and drafts with a nested field whose path reads the same. An undeclared `required` property of a repeatable row has a visible error that takes focus. Large forms with many choices render faster.
- `lr-tool-timeline`: a path added to a shared `redactedFields` list masks the value in every timeline that receives the record afterwards. Opened entries with equal timestamps keep the input order. The approval dialog loads only when an entry waits for a decision.
- `lr-tool-result-view`: after `clearToolRenderers()`, a mounted view loads its renderer again at its next resolve.
- `lr-tool-select-dialog`: a checkbox no longer selects a tool that a new `tools` array has just disabled.
- `lr-terminal`: `replace()` always replaces the output, also with the text it was given last. Searching, highlighting and overwriting long output take less work.
- `lr-task-list`: with a `treeSource` it no longer reacts to scrolling for the former `items`.
- `lr-test-results`: large results use less memory and render faster.
