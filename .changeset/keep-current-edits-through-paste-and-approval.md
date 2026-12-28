---
'@aceshooting/lyra-docs': patch
'@aceshooting/lyra-live': patch
'@aceshooting/lyra-ui': patch
---

- A delayed DOCX paste respects edits and selection changes made while it waits for the editor.
- Tool approval callbacks and event listeners receive separate copies of the arguments so their edits cannot change what runs.
- Creating a component preserves unrelated edits to the package manifest if setup fails.
