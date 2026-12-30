---
'@aceshooting/lyra-docs': patch
'@aceshooting/lyra-live': minor
---

- A delayed DOCX paste respects edits and selection changes made while it waits for the editor.
- Tool approval callbacks and event listeners receive separate copies of the arguments so their edits cannot change what runs.
